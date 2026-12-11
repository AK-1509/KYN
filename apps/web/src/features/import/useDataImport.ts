import { useQuery } from "@tanstack/react-query";
import { interpretData, type ImportedDeal, type InterpretResult, type SponsorBrand, type VideoRecord } from "@kyn/intelligence";
import { PLACEMENTS, type HistoryDeal, type VideoInput } from "@kyn/shared";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { useKey } from "@/hooks/queries";
import { api } from "@/lib/api";
import { decodeFiles, decodePlain, type Decoded } from "@/lib/ingest/decode";

export interface LoadedFile {
  name: string;
  size: number;
  decoded: Decoded;
}

export function useBrands() {
  const key = useKey("sponsors", "brands");
  return useQuery({ queryKey: key, queryFn: () => api.get<{ brands: SponsorBrand[] }>("/sponsors/brands"), staleTime: 5 * 60_000 });
}

/** A deal is pre-selected when it carries results or a fee; a sponsor seen only in a description is not. */
const preselected = (d: ImportedDeal) => d.hasResults || d.feeMinor != null;

/**
 * Files and pasted text → interpreted records, all in the browser. Re-interprets whenever the
 * inputs change; nothing is sent until the caller submits the confirmed records.
 */
export function useDataImport() {
  const brands = useBrands();
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [pasted, setPasted] = useState("");
  const [reading, setReading] = useState(false);
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const deferredPaste = useDeferredValue(pasted);

  const addFiles = useCallback(async (list: File[]) => {
    setReading(true);
    try {
      const loaded: LoadedFile[] = [];
      for (const f of list) loaded.push({ name: f.name, size: f.size, decoded: await decodeFiles([f]) });
      setFiles((prev) => [...prev.filter((p) => !loaded.some((l) => l.name === p.name)), ...loaded]);
    } finally {
      setReading(false);
    }
  }, []);
  const removeFile = useCallback((name: string) => setFiles((prev) => prev.filter((f) => f.name !== name)), []);

  const result: InterpretResult | null = useMemo(() => {
    const paste = deferredPaste.trim() ? decodePlain("Pasted text", deferredPaste) : null;
    const parts = [...files.map((f) => f.decoded), ...(paste ? [paste] : [])];
    if (!parts.length) return null;
    const r = interpretData({ tables: parts.flatMap((p) => p.tables), texts: parts.flatMap((p) => p.texts), brands: brands.data?.brands ?? [], asOf: new Date().toISOString() });
    return { ...r, warnings: [...parts.flatMap((p) => p.warnings), ...r.warnings] };
  }, [files, deferredPaste, brands.data]);

  const deals = result?.deals ?? [];
  const isIncluded = useCallback((d: ImportedDeal) => preselected(d) !== toggled.has(d.key), [toggled]);
  const toggle = useCallback((key: string) => setToggled((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  }), []);
  const included = deals.filter(isIncluded);

  return { files, addFiles, removeFile, pasted, setPasted, reading, brandsLoading: brands.isLoading, result, deals, included, isIncluded, toggle, hasInput: files.length > 0 || pasted.trim().length > 0 };
}
export type DataImport = ReturnType<typeof useDataImport>;

const isWebUrl = (u: string | null) => !!u && /^https?:\/\/[^\s]+$/i.test(u) && u.length <= 500;
const int = (v: number | null) => (v == null ? null : Math.max(0, Math.round(v)));

export function dealPayload(d: ImportedDeal): HistoryDeal {
  return {
    brand: d.brand.slice(0, 120),
    sponsorId: d.catalogBrandId,
    vertical: d.vertical,
    date: d.date,
    videoTitle: d.videoTitle?.slice(0, 300) ?? null,
    videoUrl: isWebUrl(d.videoUrl) ? d.videoUrl : null,
    placement: (PLACEMENTS as readonly string[]).includes(d.placement ?? "") ? (d.placement as HistoryDeal["placement"]) : null,
    family: d.family,
    feeMinor: int(d.feeMinor),
    currency: d.currency && /^[A-Z]{3}$/.test(d.currency) ? d.currency : null,
    commissionPct: d.commissionPct != null && d.commissionPct <= 100 ? d.commissionPct : null,
    views: int(d.views),
    clicks: int(d.clicks),
    sales: int(d.sales),
    leads: int(d.leads),
    trials: int(d.trials),
    installs: int(d.installs),
    approved: int(d.approved),
    refunds: int(d.refunds),
    revenueMinor: int(d.revenueMinor),
    commissionsMinor: int(d.commissionsMinor),
    attribution: d.attribution,
    maturity: d.maturity,
    notes: [`Imported from ${d.sources.join(", ")}`, ...d.notes].join("; ").slice(0, 1000),
  };
}

export function videoPayload(v: VideoRecord): VideoInput {
  return {
    title: v.title.slice(0, 300),
    description: (v.description ?? "").slice(0, 5000),
    views: int(v.views),
    likes: int(v.likes),
    comments: int(v.comments),
    publishedAt: v.publishedAt,
    durationSeconds: int(v.durationSeconds),
    ...(v.externalId ? { externalId: v.externalId.slice(0, 64) } : {}),
  };
}

export interface HistoryResponse {
  created: Array<{ campaignId: string; brand: string; sponsorId: string; newSponsor: boolean }>;
  skipped: Array<{ brand: string; reason: string }>;
  sponsorsCreated: number;
  mature: number;
}

/** Sends confirmed deals in chunks the endpoint accepts. */
export async function postHistory(creatorId: string, deals: ImportedDeal[], filenames: string[]): Promise<HistoryResponse> {
  const out: HistoryResponse = { created: [], skipped: [], sponsorsCreated: 0, mature: 0 };
  for (let i = 0; i < deals.length; i += 200) {
    const r = await api.post<HistoryResponse>("/campaigns/history", { creatorId, filenames: filenames.slice(0, 50), deals: deals.slice(i, i + 200).map(dealPayload) });
    out.created.push(...r.created);
    out.skipped.push(...r.skipped);
    out.sponsorsCreated += r.sponsorsCreated;
    out.mature += r.mature;
  }
  return out;
}
