/**
 * Content Intelligence Agent (spec §7): explainable, dependency-free classification using a
 * curated hierarchical taxonomy, keyword/phrase extraction and TF-IDF weighting over the
 * creator's own corpus. Semantic-embedding re-ranking is not implemented; `cosine` below is kept
 * for it. Classification never sets conversion rates.
 */
import type { CommercialIntent, ContentFormat } from "@kyn/shared";
import { FORMAT_LEXICON, INTENT_LEXICON, MARKET_CUES, OFFER_CUES, PLACEMENT_CUES, TOPIC_LEXICON, TOPIC_TO_NICHE, VERTICAL_LEXICON, type Lexicon } from "./lexicon";

export interface ClassifyItem {
  id?: string;
  title: string;
  description?: string;
  transcript?: string;
  durationSeconds?: number | null;
}

export interface Evidence {
  term: string;
  field: "title" | "description" | "transcript";
  weight: number;
}

export interface Scored<T extends string = string> {
  label: T;
  score: number;
  evidence: Evidence[];
}

export interface Classification {
  id?: string;
  primaryNiche: string | null;
  secondaryNiche: string | null;
  topic: string | null;
  topics: Scored[];
  productVerticals: Scored[];
  format: ContentFormat;
  formatEvidence: Evidence[];
  commercialIntent: CommercialIntent;
  intentEvidence: Evidence[];
  placements: string[];
  offerTypes: string[];
  markets: string[];
  explanation: string;
  confidenceNote: string;
}

const STOP = new Set("a an and are as at be but by for from has have i in is it its me my of on or our so that the this to was we were with you your".split(" "));
const FIELD_WEIGHT = { title: 2, description: 1, transcript: 0.6 } as const;

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9#'\-+% ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Inverse document frequency over a corpus of documents (token sets). */
export function idf(corpus: string[][]): Map<string, number> {
  const df = new Map<string, number>();
  for (const doc of corpus) for (const t of new Set(doc)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = corpus.length;
  const out = new Map<string, number>();
  for (const [t, d] of df) out.set(t, Math.log((1 + n) / (1 + d)) + 1);
  return out;
}

/** Top TF-IDF keywords of a document relative to the corpus. */
export function keywords(doc: string[], idfMap: Map<string, number>, k = 6): Array<{ term: string; weight: number }> {
  const tf = new Map<string, number>();
  for (const t of doc) if (!STOP.has(t) && t.length > 2 && !/^\d+$/.test(t)) tf.set(t, (tf.get(t) ?? 0) + 1);
  return [...tf.entries()]
    .map(([term, c]) => ({ term, weight: (c / doc.length) * (idfMap.get(term) ?? 1) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, k);
}

const PHRASE_RE = new Map<string, RegExp>();
const PHRASE_RUNS = new Map<string, string[]>();
const RUN = /[a-z0-9]+/g;

type Fields = Record<"title" | "description" | "transcript", string>;
const FIELD_TOKENS = new WeakMap<Fields, Record<keyof Fields, Set<string>>>();

/** The maximal [a-z0-9] runs of each field, computed once per item. */
function fieldTokens(fields: Fields): Record<keyof Fields, Set<string>> {
  let t = FIELD_TOKENS.get(fields);
  if (!t) {
    t = { title: new Set(fields.title.match(RUN)), description: new Set(fields.description.match(RUN)), transcript: new Set(fields.transcript.match(RUN)) };
    FIELD_TOKENS.set(fields, t);
  }
  return t;
}

/**
 * Whole-word occurrences of `phrase` in `hay`. `tokens` (the [a-z0-9] runs of `hay`) is an exact
 * pre-check: the match needs a non-[a-z0-9] character (or the edge) on both sides, so every
 * [a-z0-9] run of the phrase must be a complete run of the text. Texts that pass are counted with
 * the original regex, so no count changes.
 */
function phraseCount(hay: string, phrase: string, tokens?: Set<string>): number {
  if (tokens) {
    let runs = PHRASE_RUNS.get(phrase);
    if (!runs) PHRASE_RUNS.set(phrase, (runs = phrase.match(RUN) ?? []));
    for (const r of runs) if (!tokens.has(r)) return 0;
  }
  // A whole-word match needs the substring, so this test never changes a count either.
  if (!hay.includes(phrase)) return 0;
  let re = PHRASE_RE.get(phrase);
  if (!re) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    re = new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "g");
    PHRASE_RE.set(phrase, re);
  }
  // String#match with a global regex resets lastIndex first, so sharing the compiled regex is safe.
  return (hay.match(re) ?? []).length;
}

interface CompiledLexicon {
  entries: Array<[label: string, terms: Array<[term: string, weight: number]>]>;
  /** First [a-z0-9] run of each term → [label index, term index]. */
  byRun: Map<string, Array<[number, number]>>;
  /** Terms with no [a-z0-9] run: always checked. */
  unindexed: Array<[number, number]>;
}
const COMPILED = new WeakMap<Lexicon, CompiledLexicon>();

function compile(lex: Lexicon): CompiledLexicon {
  let c = COMPILED.get(lex);
  if (c) return c;
  c = { entries: Object.entries(lex), byRun: new Map(), unindexed: [] };
  c.entries.forEach(([, terms], li) =>
    terms.forEach(([term], ti) => {
      const first = term.match(RUN)?.[0];
      if (!first) return void c!.unindexed.push([li, ti]);
      const list = c!.byRun.get(first);
      if (list) list.push([li, ti]);
      else c!.byRun.set(first, [[li, ti]]);
    }),
  );
  COMPILED.set(lex, c);
  return c;
}

function scoreLexicon(fields: Fields, lex: Lexicon, idfMap?: Map<string, number>): Scored[] {
  const out: Scored[] = [];
  const tokens = fieldTokens(fields);
  const { entries, byRun, unindexed } = compile(lex);
  // Only terms whose first run appears in some field can match (see phraseCount). Collect them,
  // then score in the lexicon's own order, so sums, evidence and ties are exactly as before.
  const cand = new Map<number, Set<number>>();
  const mark = ([li, ti]: [number, number]) => {
    const set = cand.get(li);
    if (set) set.add(ti);
    else cand.set(li, new Set([ti]));
  };
  unindexed.forEach(mark);
  for (const f of ["title", "description", "transcript"] as const) for (const tok of tokens[f]) byRun.get(tok)?.forEach(mark);
  for (const li of [...cand.keys()].sort((a, b) => a - b)) {
    const [label, terms] = entries[li]!;
    let score = 0;
    const evidence: Evidence[] = [];
    for (const ti of [...cand.get(li)!].sort((a, b) => a - b)) {
      const [term, w] = terms[ti]!;
      for (const f of ["title", "description", "transcript"] as const) {
        const text = fields[f];
        if (!text) continue;
        const c = phraseCount(text, term, tokens[f]);
        if (c === 0) continue;
        // Single-token terms are down-weighted when ubiquitous across this creator's corpus.
        const tokenIdf = !term.includes(" ") && idfMap ? Math.min(1.5, idfMap.get(term) ?? 1) : 1;
        const contrib = w * FIELD_WEIGHT[f] * Math.min(3, c) * tokenIdf * (f === "transcript" ? 1 / Math.max(1, Math.log2(1 + text.length / 2000)) : 1);
        score += contrib;
        evidence.push({ term, field: f, weight: Math.round(contrib * 100) / 100 });
      }
    }
    if (score > 0) out.push({ label, score: Math.round(score * 100) / 100, evidence: evidence.sort((a, b) => b.weight - a.weight).slice(0, 6) });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function classifyOne(item: ClassifyItem, idfMap?: Map<string, number>): Classification {
  const fields = {
    title: item.title.toLowerCase(),
    description: (item.description ?? "").toLowerCase(),
    transcript: (item.transcript ?? "").toLowerCase(),
  };
  const all = `${item.title}\n${item.description ?? ""}\n${item.transcript ?? ""}`;

  const topics = scoreLexicon(fields, TOPIC_LEXICON, idfMap);
  const nicheScores = new Map<string, number>();
  for (const t of topics) {
    const n = TOPIC_TO_NICHE[t.label];
    if (n) nicheScores.set(n, (nicheScores.get(n) ?? 0) + t.score);
  }
  const niches = [...nicheScores.entries()].sort((a, b) => b[1] - a[1]);
  const primaryNiche = niches[0]?.[0] ?? null;
  const secondaryNiche = niches[1] && niches[1][1] >= 0.35 * (niches[0]?.[1] ?? 0) ? niches[1][0] : null;
  const topicInPrimary = topics.find((t) => TOPIC_TO_NICHE[t.label] === primaryNiche) ?? null;

  const formats = scoreLexicon(fields, FORMAT_LEXICON, idfMap);
  let format: ContentFormat = (formats[0]?.label as ContentFormat) ?? "educational";
  let formatEvidence = formats[0]?.evidence ?? [];
  if (item.durationSeconds != null && item.durationSeconds > 0 && item.durationSeconds <= 60) {
    format = "short";
    formatEvidence = [{ term: `duration ${item.durationSeconds}s`, field: "title", weight: 5 }];
  }

  const intents = scoreLexicon(fields, INTENT_LEXICON, idfMap);
  let commercialIntent: CommercialIntent = (intents[0]?.label as CommercialIntent) ?? "informational";
  if (!intents.length && format === "entertainment") commercialIntent = "entertainment";

  const placements = PLACEMENT_CUES.filter(([re]) => re.test(all)).map(([, p]) => p);
  const offerTypes = OFFER_CUES.filter(([re]) => re.test(all)).map(([, p]) => p);
  const markets = [...new Set(MARKET_CUES.filter(([re]) => re.test(all)).map(([, m]) => m))];
  const productVerticals = scoreLexicon(fields, VERTICAL_LEXICON, idfMap).slice(0, 4);

  const top = topicInPrimary ?? topics[0] ?? null;
  const explanationParts: string[] = [];
  if (top) explanationParts.push(`Topic "${top.label.replace(/_/g, " ")}" from ${top.evidence.slice(0, 3).map((e) => `"${e.term}" (${e.field})`).join(", ")}`);
  if (formatEvidence.length) explanationParts.push(`format "${format}" from ${formatEvidence.slice(0, 2).map((e) => `"${e.term}"`).join(", ")}`);
  if (intents[0]) explanationParts.push(`intent "${commercialIntent.replace(/_/g, " ")}" from ${intents[0].evidence.slice(0, 2).map((e) => `"${e.term}"`).join(", ")}`);
  const totalTop = topics[0]?.score ?? 0;
  const margin = topics[1] ? totalTop - topics[1].score : totalTop;

  return {
    id: item.id,
    primaryNiche,
    secondaryNiche,
    topic: top?.label ?? null,
    topics: topics.slice(0, 5),
    productVerticals,
    format,
    formatEvidence,
    commercialIntent,
    intentEvidence: intents[0]?.evidence ?? [],
    placements,
    offerTypes,
    markets,
    explanation: explanationParts.length ? explanationParts.join("; ") + "." : "No taxonomy terms matched — please set the category manually.",
    confidenceNote:
      totalTop === 0
        ? "No matching evidence"
        : margin < 1.5
          ? "Ambiguous — several categories matched similarly"
          : totalTop < 4
            ? "Weak evidence — based on few terms"
            : "Clear evidence",
  };
}

export interface ChannelProfile {
  items: Classification[];
  nicheDistribution: Array<{ niche: string; share: number; count: number }>;
  topicDistribution: Array<{ topic: string; share: number; count: number }>;
  formatDistribution: Array<{ format: string; share: number; count: number }>;
  verticalAffinity: Array<{ vertical: string; score: number; videos: number }>;
  keywords: Array<{ term: string; weight: number }>;
}

/** Classify a whole channel; TF-IDF is computed over the creator's own corpus. */
export function classifyChannel(items: ClassifyItem[]): ChannelProfile {
  const docs = items.map((i) => tokenize(`${i.title} ${i.description ?? ""}`));
  const idfMap = idf(docs);
  const classified = items.map((i) => classifyOne(i, idfMap));
  const dist = <K extends string>(vals: Array<K | null>) => {
    const m = new Map<K, number>();
    for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    const n = vals.filter(Boolean).length || 1;
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ k, share: c / n, count: c }));
  };
  const vAff = new Map<string, { score: number; videos: number }>();
  for (const c of classified)
    for (const v of c.productVerticals) {
      const cur = vAff.get(v.label) ?? { score: 0, videos: 0 };
      cur.score += v.score;
      cur.videos += 1;
      vAff.set(v.label, cur);
    }
  const allTokens = docs.flat();
  return {
    items: classified,
    nicheDistribution: dist(classified.map((c) => c.primaryNiche)).map((d) => ({ niche: d.k, share: d.share, count: d.count })),
    topicDistribution: dist(classified.map((c) => c.topic)).map((d) => ({ topic: d.k, share: d.share, count: d.count })),
    formatDistribution: dist(classified.map((c) => c.format)).map((d) => ({ format: d.k, share: d.share, count: d.count })),
    verticalAffinity: [...vAff.entries()].map(([vertical, v]) => ({ vertical, ...v })).sort((a, b) => b.score - a.score),
    keywords: keywords(allTokens, idfMap, 12),
  };
}

/** Cosine similarity for optional embedding re-ranking. */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * Version of the classifier's output. The web app classifies imports in the browser with this same
 * code and sends the version; the API classifies again itself whenever the versions differ.
 */
export const CLASSIFIER_VERSION = "kyn-lexicon-tfidf-1.0";

/** A classification as stored in `content_classifications` (and sent by the web app with an import). */
export interface StoredClassification {
  primaryNiche: string | null;
  secondaryNiche: string | null;
  topic: string | null;
  format: ContentFormat;
  commercialIntent: CommercialIntent;
  productVerticals: Array<{ label: string; score: number }>;
  placements: string[];
  offerTypes: string[];
  markets: string[];
  explanation: string;
  evidence: { topics: Scored[]; format: Evidence[]; intent: Evidence[] };
  confidenceNote: string;
}

export function toStoredClassification(k: Classification): StoredClassification {
  return {
    primaryNiche: k.primaryNiche,
    secondaryNiche: k.secondaryNiche,
    topic: k.topic,
    format: k.format,
    commercialIntent: k.commercialIntent,
    productVerticals: k.productVerticals.map((p) => ({ label: p.label, score: p.score })),
    placements: k.placements,
    offerTypes: k.offerTypes,
    markets: k.markets,
    explanation: k.explanation,
    evidence: { topics: k.topics, format: k.formatEvidence, intent: k.intentEvidence },
    confidenceNote: k.confidenceNote,
  };
}

/** Every label the classifier can emit, for validating classifications that arrive from a browser. */
export const CLASSIFICATION_LABELS = {
  topics: Object.keys(TOPIC_LEXICON),
  niches: [...new Set(Object.values(TOPIC_TO_NICHE))],
  verticals: Object.keys(VERTICAL_LEXICON),
  formats: [...new Set([...Object.keys(FORMAT_LEXICON), "educational", "short"])] as ContentFormat[],
  intents: [...new Set([...Object.keys(INTENT_LEXICON), "informational", "entertainment"])] as CommercialIntent[],
  placements: [...new Set(PLACEMENT_CUES.map(([, p]) => p))],
  offerTypes: [...new Set(OFFER_CUES.map(([, p]) => p))],
  markets: [...new Set(MARKET_CUES.map(([, m]) => m))],
};
