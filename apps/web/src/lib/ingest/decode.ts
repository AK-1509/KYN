/**
 * Reads the files a creator already has into plain tables and text, in the browser. Nothing is
 * uploaded: the interpreter (@kyn/intelligence interpretData) runs on the result, and only the
 * records the creator confirms are sent to the API.
 *
 * Supported: CSV/TSV, Excel .xlsx (every sheet), Word .docx (paragraphs and tables), YouTube
 * Studio's export .zip (its CSVs), plain text and Markdown, and pasted text or cells.
 * Not supported: PDF and legacy .xls/.doc; the caller is told to export or paste instead.
 */
import Papa from "papaparse";
import { strFromU8, unzipSync } from "fflate";
import type { RawTable, RawText } from "@kyn/intelligence";

export interface Decoded {
  tables: RawTable[];
  texts: RawText[];
  warnings: string[];
}

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_TEXT = 200_000;

type Cell = string | number | boolean | null;

const empty = (): Decoded => ({ tables: [], texts: [], warnings: [] });
const merge = (a: Decoded, b: Decoded): Decoded => ({ tables: [...a.tables, ...b.tables], texts: [...a.texts, ...b.texts], warnings: [...a.warnings, ...b.warnings] });
const extOf = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
const filled = (row: Cell[]) => row.filter((c) => c !== null && c !== "").length;

/**
 * Picks the header row (exports often start with a title or "Report generated …" lines) and
 * returns the rows under it, without blank rows.
 */
export function toTable(source: string, grid: Cell[][]): RawTable | null {
  const rows = grid.filter((r) => filled(r) > 0);
  if (rows.length < 2) return null;
  const head = rows.slice(0, 20);
  const widest = Math.max(...head.map(filled));
  if (widest < 2) return null;
  const h = head.findIndex((r) => filled(r) >= Math.max(2, Math.ceil(widest * 0.6)) && r.every((c) => typeof c !== "number"));
  if (h < 0) return null;
  const headers = rows[h]!.map((c) => String(c ?? "").trim());
  const body = rows.slice(h + 1, h + 1 + MAX_ROWS);
  return body.length ? { source, headers, rows: body } : null;
}

/* --------------------------------- CSV --------------------------------- */

export function decodeDelimited(source: string, text: string): Decoded {
  const out = empty();
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  const t = toTable(source, parsed.data);
  if (t) out.tables.push(t);
  else out.warnings.push(`${source}: no header row with at least two columns was found.`);
  if (parsed.data.length > MAX_ROWS + 20) out.warnings.push(`${source}: only the first ${MAX_ROWS} rows were read.`);
  return out;
}

/** Pasted or .txt content: cells copied from a spreadsheet arrive tab-separated; anything else is prose. */
export function decodePlain(source: string, text: string): Decoded {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const tabbed = lines.filter((l) => l.includes("\t")).length;
  if (lines.length >= 2 && tabbed >= Math.max(2, lines.length * 0.8)) return decodeDelimited(source, text);
  const out = empty();
  if (text.trim()) out.texts.push({ source, text: text.slice(0, MAX_TEXT) });
  if (text.length > MAX_TEXT) out.warnings.push(`${source}: only the first ${MAX_TEXT.toLocaleString()} characters were read.`);
  return out;
}

/* --------------------------------- XML --------------------------------- */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m)));
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
/** All text runs (<t>, <w:t>) in an XML fragment. */
const runs = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g"))].map((m) => unescapeXml(m[1]!)).join("");

/* --------------------------------- XLSX -------------------------------- */

const colIndex = (ref: string) => {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

export function decodeXlsx(source: string, files: Record<string, Uint8Array>): Decoded {
  const out = empty();
  const read = (p: string) => (files[p] ? strFromU8(files[p]!) : null);
  const shared = [...(read("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]!, "t"));
  const workbook = read("xl/workbook.xml") ?? "";
  const rels = read("xl/_rels/workbook.xml.rels") ?? "";
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")] as const));
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: unescapeXml(attr(m[0], "name") ?? "Sheet"), path: target.get(attr(m[0], "r:id")) ?? null, hidden: attr(m[0], "state") === "hidden" }));
  for (const s of sheets) {
    if (!s.path || s.hidden) continue;
    const path = s.path.startsWith("/") ? s.path.slice(1) : `xl/${s.path.replace(/^\.\//, "")}`;
    const xml = read(path);
    if (!xml) continue;
    const grid: Cell[][] = [];
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (grid.length > MAX_ROWS + 20) break;
      const cells: Cell[] = [];
      for (const c of row[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const head = `<c${c[1]}>`;
        const inner = c[2] ?? "";
        const ref = attr(head, "r");
        const i = ref ? colIndex(ref) : cells.length;
        const type = attr(head, "t");
        const v = inner.match(/<v>([^<]*)<\/v>/)?.[1];
        let value: Cell = null;
        if (type === "s" && v != null) value = shared[Number(v)] ?? null;
        else if (type === "inlineStr") value = runs(inner, "t");
        else if (type === "str" || type === "e") value = v != null ? unescapeXml(v) : null;
        else if (type === "b") value = v === "1";
        else if (v != null && v !== "") value = Number.isFinite(Number(v)) ? Number(v) : unescapeXml(v);
        if (i < 200) cells[i] = value;
      }
      grid.push(Array.from(cells, (x) => x ?? null));
    }
    const t = toTable(sheets.length > 1 ? `${source} — ${s.name}` : source, grid);
    if (t) out.tables.push(t);
  }
  if (!out.tables.length) out.warnings.push(`${source}: no sheet with a header row and data was found.`);
  return out;
}

/* --------------------------------- DOCX -------------------------------- */

export function decodeDocx(source: string, files: Record<string, Uint8Array>): Decoded {
  const out = empty();
  const xml = files["word/document.xml"] ? strFromU8(files["word/document.xml"]!) : "";
  if (!xml) {
    out.warnings.push(`${source}: not a Word document.`);
    return out;
  }
  // Tables become tables (deal recaps are often laid out in one); the rest is text.
  let n = 0;
  const prose = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (tbl) => {
    const grid = [...tbl.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((tr) => [...tr[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((tc) => runs(tc[0], "w:t").trim() || null));
    // Two-column tables are usually "label | value" layouts: those are read as prose only.
    const t = Math.max(0, ...grid.map((r) => r.length)) > 2 ? toTable(`${source} — table ${++n}`, grid) : null;
    if (t) out.tables.push(t);
    // Keep the table's text too, so a two-column "Views | 41,200" layout reads as prose.
    return grid.map((r) => `<w:p><w:t>${r.filter(Boolean).join(": ")}</w:t></w:p>`).join("");
  });
  const paragraphs = [...prose.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((p) => runs(p[0].replace(/<w:tab\/>/g, "<w:t>\t</w:t>").replace(/<w:br\/>/g, "<w:t>\n</w:t>"), "w:t"));
  const text = paragraphs.join("\n").trim();
  if (text) out.texts.push({ source, text: text.slice(0, MAX_TEXT) });
  return out;
}

/* --------------------------------- files -------------------------------- */

function unzip(bytes: Uint8Array): Record<string, Uint8Array> | null {
  try {
    return unzipSync(bytes, { filter: (f) => !f.name.startsWith("__MACOSX/") && f.originalSize < 50 * 1024 * 1024 });
  } catch {
    return null;
  }
}

const utf8 = (bytes: Uint8Array) => new TextDecoder("utf-8").decode(bytes);

export function decodeBytes(name: string, bytes: Uint8Array, depth = 0): Decoded {
  const ext = extOf(name);
  if (bytes.byteLength > MAX_FILE_BYTES) return { ...empty(), warnings: [`${name}: larger than ${MAX_FILE_BYTES / 1024 / 1024} MB; split it or export a shorter date range.`] };
  switch (ext) {
    case "csv":
    case "tsv":
      return decodeDelimited(name, utf8(bytes));
    case "txt":
    case "md":
    case "markdown":
    case "eml":
      return decodePlain(name, utf8(bytes));
    case "xlsx":
    case "xlsm": {
      const files = unzip(bytes);
      return files ? decodeXlsx(name, files) : { ...empty(), warnings: [`${name}: could not be opened as an Excel workbook.`] };
    }
    case "docx": {
      const files = unzip(bytes);
      return files ? decodeDocx(name, files) : { ...empty(), warnings: [`${name}: could not be opened as a Word document.`] };
    }
    case "zip": {
      const files = depth === 0 ? unzip(bytes) : null;
      if (!files) return { ...empty(), warnings: [`${name}: could not be opened as a zip archive.`] };
      let out = empty();
      for (const [path, data] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
        const base = path.split("/").pop() ?? path;
        // Studio exports put a per-day series in "Chart data" and a single row in "Totals".
        if (!base || /^(chart data|totals)\.csv$/i.test(base) || !/\.(csv|tsv|xlsx|docx|txt|md)$/i.test(base)) continue;
        out = merge(out, decodeBytes(`${name.replace(/\.zip$/i, "")}/${path}`, data, depth + 1));
      }
      if (!out.tables.length && !out.texts.length) out.warnings.push(`${name}: no CSV, Excel, Word or text file inside.`);
      return out;
    }
    case "pdf":
      return { ...empty(), warnings: [`${name}: PDFs can't be read here. Open it, copy the text or table, and paste it into the box.`] };
    case "xls":
    case "doc":
    case "numbers":
    case "pages":
      return { ...empty(), warnings: [`${name}: save it as .xlsx, .docx or CSV first (File → Save as / Export).`] };
    default:
      return { ...empty(), warnings: [`${name}: unsupported file type. Use CSV, Excel, Word, a Studio .zip export or plain text.`] };
  }
}

export async function decodeFiles(files: File[]): Promise<Decoded> {
  let out = empty();
  for (const f of files) out = merge(out, decodeBytes(f.name, new Uint8Array(await f.arrayBuffer())));
  return out;
}
