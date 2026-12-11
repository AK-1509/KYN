import { useMutation } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, Notice } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { num } from "@/lib/format";
import { DealReview, FoundSummary, ImportInputs } from "./ImportParts";
import { postHistory, useDataImport, videoPayload, type HistoryResponse } from "./useDataImport";

/**
 * Import from files on an existing profile: past sponsorships become completed campaigns;
 * audience data and the video list are updated only if the creator ticks them.
 */
export function ImportHistoryDialog({ open, onOpenChange, creatorId }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Import from your files" description="Spreadsheets, Studio exports, affiliate reports or recap emails. KYN reads the numbers; you choose what to keep." className="max-w-3xl">
      {open ? <Body creatorId={creatorId} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function Body({ creatorId, onDone }: { creatorId: string; onDone: () => void }) {
  const imp = useDataImport();
  const invalidate = useInvalidate();
  const [audience, setAudience] = useState(true);
  const [videos, setVideos] = useState(false);
  const [done, setDone] = useState<HistoryResponse | null>(null);
  const r = imp.result;
  const hasAudience = !!(r?.geography || r?.age || r?.gender);

  const save = useMutation({
    mutationFn: async () => {
      if (!r) throw new Error("Add a file or paste something first");
      const filenames = imp.files.map((f) => f.name);
      if (audience && hasAudience) await api.post("/audience/import", { kind: "audience", creatorId, filename: filenames.join(", ").slice(0, 200), ...(r.geography ? { geography: r.geography } : {}), ...(r.age ? { ageDistribution: r.age } : {}), ...(r.gender ? { genderDistribution: r.gender } : {}) });
      if (videos && r.videos.length) await api.post("/audience/import", { kind: "videos", creatorId, filename: filenames.join(", ").slice(0, 200), replace: true, rows: r.videos.slice(0, 1000).map(videoPayload) });
      return imp.included.length ? postHistory(creatorId, imp.included, filenames) : null;
    },
    onSuccess: (res) => {
      void invalidate();
      if (res) setDone(res);
      else {
        toast.success("Imported");
        onDone();
      }
    },
  });

  if (done)
    return (
      <div className="space-y-3 pb-2">
        <Notice tone="positive">
          Added {num(done.created.length)} past sponsorship{done.created.length === 1 ? "" : "s"}
          {done.sponsorsCreated ? `, including ${num(done.sponsorsCreated)} new private sponsor${done.sponsorsCreated === 1 ? "" : "s"}` : ""}. {done.mature ? "Their results now inform your forecasts." : ""}
        </Notice>
        {done.skipped.length ? (
          <Notice tone="caution">
            Skipped {num(done.skipped.length)}:
            <ul className="mt-1 list-disc pl-4">
              {done.skipped.slice(0, 8).map((s, i) => (
                <li key={i}>
                  {s.brand}: {s.reason}
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <div className="flex justify-end">
          <Button onClick={onDone}>Done</Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-5 pb-2">
      <ImportInputs imp={imp} compact />
      {r ? <FoundSummary result={r} /> : null}
      <DealReview imp={imp} />
      {r && (hasAudience || r.videos.length) ? (
        <div className="space-y-2 text-small">
          {hasAudience ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={audience} onChange={(e) => setAudience(e.target.checked)} /> Update my audience (country, age and gender) from these files
            </label>
          ) : null}
          {r.videos.length ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={videos} onChange={(e) => setVideos(e.target.checked)} /> Replace my video list with the {num(Math.min(1000, r.videos.length))} videos found
            </label>
          ) : null}
        </div>
      ) : null}
      {save.error ? <Notice tone="negative">{errorMessage(save.error)}</Notice> : null}
      <div className="flex justify-end gap-2 border-t border-line-soft pt-4">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!r || (!imp.included.length && !(audience && hasAudience) && !(videos && r.videos.length))}>
          <FileUp aria-hidden />
          {imp.included.length ? `Import ${num(imp.included.length)} sponsorship${imp.included.length === 1 ? "" : "s"}` : "Import"}
        </Button>
      </div>
    </div>
  );
}
