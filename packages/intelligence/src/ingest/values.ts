/**
 * Cell-level parsers for imported spreadsheets, documents and pasted text. They never guess a
 * value that isn't there: an unreadable cell is null, and a currency read from a bare "$" is
 * reported as a guess so the review screen can say so.
 */

export type Cell = string | number | boolean | null | undefined;

const str = (v: Cell) => (v === null || v === undefined ? "" : String(v)).replace(/^'(?=[=+\-@])/, "").trim();

/** "12,400", "12.4k", "1.2M", "≈ 3 400" → integer ≥ 0. */
export function parseCount(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = str(v).toLowerCase().replace(/[≈~+]/g, "").replace(/\s/g, "");
  const m = s.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?([km])?$/);
  if (!m) return null;
  const n = Number(`${m[1]!.replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`);
  const mult = m[3] === "k" ? 1e3 : m[3] === "m" ? 1e6 : 1;
  return Number.isFinite(n) ? Math.round(n * mult) : null;
}

/** "3.2%" → 0.032. A bare number is a percentage when above 1 and a fraction otherwise. */
export function parsePercent(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? (v > 1 ? v / 100 : v) : null;
  const s = str(v).replace(/\s/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(%?)$/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] || n > 1 ? n / 100 : n;
}

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK"]);
export const minorFactor = (currency: string | null) => (currency && ZERO_DECIMAL.has(currency) ? 1 : 100);

const SYMBOLS: Array<[RegExp, string, boolean]> = [
  [/US\$/i, "USD", false],
  [/(?:CA|C)\$/i, "CAD", false],
  [/(?:AU|A)\$/i, "AUD", false],
  [/NZ\$/i, "NZD", false],
  [/£/, "GBP", false],
  [/€/, "EUR", false],
  [/₹/, "INR", false],
  [/¥/, "JPY", false],
  [/\$/, "USD", true],
];

export interface Money {
  minor: number;
  currency: string | null;
  /** True when the currency came from a bare "$" (which is also CAD, AUD, …). */
  currencyGuessed: boolean;
}

/** "$1,500", "1.5k USD", "€900", 1500 (with a currency hint) → minor units. */
export function parseMoney(v: Cell, hint: string | null = null): Money | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? { minor: Math.round(v * minorFactor(hint)), currency: hint, currencyGuessed: false } : null;
  let s = str(v);
  if (!s) return null;
  let currency = hint;
  let guessed = false;
  const code = s.match(/\b([A-Z]{3})\b/);
  if (code && /^(USD|GBP|EUR|CAD|AUD|NZD|INR|JPY|CHF|SEK|NOK|DKK|SGD|HKD|MXN|BRL|KRW|ZAR|PLN)$/.test(code[1]!)) {
    currency = code[1]!;
    s = s.replace(code[1]!, "");
  } else {
    for (const [re, cur, g] of SYMBOLS)
      if (re.test(s)) {
        currency = cur;
        guessed = g && !hint;
        if (hint && g) currency = hint;
        break;
      }
  }
  s = s.replace(/US\$|(?:CA|C|AU|A|NZ)\$|[$£€₹¥]/gi, "").replace(/\s/g, "").toLowerCase();
  const m = s.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(k)?$/);
  if (!m) return null;
  const n = Number(`${m[1]!.replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`) * (m[3] ? 1000 : 1);
  return Number.isFinite(n) ? { minor: Math.round(n * minorFactor(currency)), currency, currencyGuessed: guessed } : null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  const t = Date.UTC(y, m - 1, d);
  const date = new Date(t);
  return date.getUTCDate() === d ? date.toISOString() : null;
}

/** Date patterns that can appear inside running text. Order matters: the most specific first. */
const DATE_PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string | null]> = [
  [/\b(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ][\d:.]+Z?)?\b/i, (m) => iso(+m[1]!, +m[2]!, +m[3]!)],
  [new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i"), (m) => iso(+m[3]!, MONTHS[m[1]!.slice(0, 3).toLowerCase()]!, +m[2]!)],
  [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}\\.?,?\\s+(\\d{4})\\b`, "i"), (m) => iso(+m[3]!, MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, +m[1]!)],
  [new RegExp(`\\b${MONTH}\\.?\\s+(\\d{4})\\b`, "i"), (m) => iso(+m[2]!, MONTHS[m[1]!.slice(0, 3).toLowerCase()]!, 1)],
  // Slash dates read month-first (US) unless the first part can only be a day.
  [/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/, (m) => (+m[1]! > 12 ? iso(+m[3]!, +m[2]!, +m[1]!) : iso(+m[3]!, +m[1]!, +m[2]!))],
  [/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/, (m) => iso(+m[3]!, +m[2]!, +m[1]!)],
];

/** A date from a cell or a phrase. Spreadsheet serial numbers are read only when `serial` is set. */
export function parseDate(v: Cell, serial = false): string | null {
  if (typeof v === "number") {
    // Excel/Sheets day serials (1900 system): 32874 = 1990-01-01, 73051 = 2100-01-01.
    if (serial && v > 32874 && v < 73051) return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10) + "T00:00:00.000Z";
    return null;
  }
  const s = str(v);
  if (!s) return null;
  for (const [re, f] of DATE_PATTERNS) {
    const m = s.match(re);
    if (m) {
      const d = f(m);
      if (d) return d;
    }
  }
  return null;
}

const COUNTRIES: Record<string, string> = {
  "united states": "US", usa: "US", us: "US", "united states of america": "US", america: "US",
  "united kingdom": "GB", uk: "GB", "great britain": "GB", britain: "GB", england: "GB",
  canada: "CA", australia: "AU", "new zealand": "NZ", ireland: "IE", india: "IN", pakistan: "PK", bangladesh: "BD",
  germany: "DE", france: "FR", spain: "ES", italy: "IT", netherlands: "NL", belgium: "BE", switzerland: "CH", austria: "AT",
  sweden: "SE", norway: "NO", denmark: "DK", finland: "FI", poland: "PL", portugal: "PT", greece: "GR", "czech republic": "CZ", czechia: "CZ",
  romania: "RO", hungary: "HU", ukraine: "UA", russia: "RU", turkey: "TR", türkiye: "TR", israel: "IL",
  "united arab emirates": "AE", uae: "AE", "saudi arabia": "SA", egypt: "EG", "south africa": "ZA", nigeria: "NG", kenya: "KE", morocco: "MA",
  brazil: "BR", mexico: "MX", argentina: "AR", colombia: "CO", chile: "CL", peru: "PE",
  japan: "JP", "south korea": "KR", korea: "KR", china: "CN", taiwan: "TW", "hong kong": "HK", singapore: "SG", malaysia: "MY",
  indonesia: "ID", philippines: "PH", thailand: "TH", vietnam: "VN", "viet nam": "VN",
};

/** Country name or ISO code → ISO 3166-1 alpha-2, or null (summary rows, unknown names). */
export function countryCode(v: Cell): string | null {
  const s = str(v);
  if (!s || /^(total|other|unknown|all)$/i.test(s)) return null;
  if (/^[A-Z]{2}$/.test(s)) return s === "UK" ? "GB" : s;
  return COUNTRIES[s.toLowerCase().replace(/[^a-zà-ÿ ]/g, "").trim()] ?? null;
}

/** "1:02:03", "12:30", "PT1M30S", "95" → seconds. */
export function parseDuration(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = str(v);
  const hms = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (hms) return (+(hms[1] ?? 0)) * 3600 + +hms[2]! * 60 + +hms[3]!;
  const pt = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (pt) return (+(pt[1] ?? 0)) * 3600 + (+(pt[2] ?? 0)) * 60 + +(pt[3] ?? 0);
  return /^\d+$/.test(s) ? Number(s) : null;
}

export const cellText = str;
