/**
 * Permitted public metadata extraction from a pasted program URL (spec §27):
 * https only, public hostnames only (SSRF protection), manual redirect validation,
 * timeouts, response size limits and structured parsing. Never bypasses logins or bot walls.
 */

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

export class ExtractionError extends Error {}

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".home.arpa")) return true;
  if (!h.includes(".") && !h.includes(":")) return true; // single-label intranet names
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (/^\d+$/.test(h) || /^0x/i.test(h)) return true; // integer / hex IP encodings
  if (h.includes(":")) return h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:") || h === "::";
  return false;
}

export function validateExternalUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new ExtractionError("That doesn't look like a valid URL.");
  }
  if (u.protocol !== "https:") throw new ExtractionError("Only https:// links can be read.");
  if (u.username || u.password) throw new ExtractionError("Links with embedded credentials are not allowed.");
  if (u.port && u.port !== "443") throw new ExtractionError("Only the standard https port is allowed.");
  if (isPrivateHost(u.hostname)) throw new ExtractionError("That address is not a public website.");
  return u;
}

export interface ExtractedMetadata {
  url: string;
  finalUrl: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  brandGuess: string | null;
  commissionMentions: string[];
  cookieMentions: string[];
  emails: string[];
  note: string;
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meta(html: string, key: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']{1,500})["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']{1,500})["'][^>]*(?:name|property)=["']${key}["']`, "i");
  const m = html.match(re) ?? html.match(re2);
  return m ? decode(m[1]!) : null;
}

export function parseMetadata(html: string, url: string, finalUrl: string): ExtractedMetadata {
  const title = meta(html, "og:title") ?? (html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)![1]!) : null);
  const description = meta(html, "og:description") ?? meta(html, "description");
  const siteName = meta(html, "og:site_name");
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).slice(0, 200_000);
  const commissionMentions = [...new Set((text.match(/[^.]{0,80}\b\d{1,3}(?:\.\d+)?\s?%[^.]{0,40}commission[^.]{0,60}|[^.]{0,60}commission[^.]{0,60}\b\d{1,3}(?:\.\d+)?\s?%[^.]{0,40}|[^.]{0,60}\$\s?\d{1,4}(?:\.\d{2})?\s(?:per|for each)\s(?:sale|signup|sign-up|lead|install|referral)[^.]{0,40}/gi) ?? []).map((s) => s.trim()))].slice(0, 5);
  const cookieMentions = [...new Set((text.match(/[^.]{0,60}\b\d{1,3}[- ]day(?:s)?\s(?:cookie|attribution|referral window)[^.]{0,40}/gi) ?? []).map((s) => s.trim()))].slice(0, 3);
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");
  const emails = [...new Set(text.match(/\b(?:affiliates?|partners?|partnerships?|creators?|influencers?|sponsorships?|marketing)@[a-z0-9.-]+\.[a-z]{2,}\b/gi) ?? [])]
    .filter((e) => e.toLowerCase().endsWith(host.split(".").slice(-2).join(".")))
    .slice(0, 3);
  const brandGuess = siteName ?? (title ? title.split(/[|\-–—:]/)[0]!.trim() : null);
  return {
    url,
    finalUrl,
    title,
    description,
    siteName,
    brandGuess,
    commissionMentions,
    cookieMentions,
    emails,
    note: "Extracted text is a starting point. Confirm every term against the official page before relying on it.",
  };
}

export async function extractFromUrl(raw: string, fetchImpl: typeof fetch = fetch): Promise<ExtractedMetadata> {
  let url = validateExternalUrl(raw);
  const original = url.toString();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": "KYN-metadata/1.0 (+public program pages only)", accept: "text/html,application/xhtml+xml" },
      });
    } catch (e) {
      clearTimeout(timer);
      throw new ExtractionError((e as Error).name === "AbortError" ? "The page took too long to respond." : "The page could not be reached.");
    }
    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      const loc = res.headers.get("location");
      if (!loc) throw new ExtractionError("The page redirected without a destination.");
      url = validateExternalUrl(new URL(loc, url).toString());
      continue;
    }
    if (!res.ok || !/text\/html|application\/xhtml/i.test(res.headers.get("content-type") ?? "")) {
      clearTimeout(timer);
      void res.body?.cancel().catch(() => {});
    }
    if (res.status === 401 || res.status === 403 || res.status === 429)
      throw new ExtractionError("This site doesn't allow automated reading (it may need a login or block bots). Please enter the terms manually.");
    if (!res.ok) throw new ExtractionError(`The page returned HTTP ${res.status}. Please enter the terms manually.`);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml/i.test(type)) throw new ExtractionError("That link isn't a web page.");
    const reader = res.body?.getReader();
    if (!reader) throw new ExtractionError("Empty response.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    } finally {
      clearTimeout(timer);
    }
    const buf = new Uint8Array(Math.min(size, MAX_BYTES));
    let off = 0;
    for (const ch of chunks) {
      buf.set(ch.subarray(0, Math.min(ch.byteLength, buf.length - off)), off);
      off += ch.byteLength;
      if (off >= buf.length) break;
    }
    const html = new TextDecoder().decode(buf);
    if (/captcha|cf-chl|are you a robot|access denied/i.test(html.slice(0, 5000)))
      throw new ExtractionError("This site shows a bot check, which KYN won't bypass. Please enter the terms manually.");
    return parseMetadata(html, original, url.toString());
  }
  throw new ExtractionError("Too many redirects.");
}
