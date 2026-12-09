import { useMutation } from "@tanstack/react-query";
import { COMMERCIAL_INTENT_LABELS, COMMERCIAL_INTENTS, CONTENT_FORMATS, CONTENT_NICHES, NICHE_KEYS } from "@kyn/shared";
import { FileUp, Pencil, Plus, RefreshCw, Search, Trash2, Video } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Dialog, EmptyState, ErrorState, Field, Input, NativeSelect, Notice, Skeleton, Switch, Textarea, Tooltip } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort, formatCompact, num } from "@/lib/format";
import { FORMAT_LABELS, INTENT_SHORT, SOURCE_LABELS, matchedTerms, nicheLabel, topicLabel, type ContentItem } from "./data";

const PAGE = 25;
type Sort = "newest" | "views" | "title";

export function ContentLibrary({ creatorId, items, isLoading, error, onRetry, onImport }: { creatorId: string; items: ContentItem[]; isLoading: boolean; error: unknown; onRetry: () => void; onImport: () => void }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [limit, setLimit] = useState(PAGE);
  const [correcting, setCorrecting] = useState<ContentItem | null>(null);
  const [deleting, setDeleting] = useState<ContentItem | null>(null);
  const [adding, setAdding] = useState(false);
  const invalidate = useInvalidate();

  const reclassify = useMutation({
    mutationFn: () => api.post<{ updated: number }>(`/content/${creatorId}/reclassify`),
    onSuccess: (r) => {
      toast.success(r.updated ? `Reclassified ${num(r.updated)} video${r.updated === 1 ? "" : "s"}` : "Nothing to reclassify", { description: "Videos you corrected were left as you set them." });
      void invalidate("content");
      void invalidate("audience");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const rows = useMemo(() => {
    const f = q.trim().toLowerCase();
    const filtered = f ? items.filter((i) => i.title.toLowerCase().includes(f) || topicLabel(i.classification?.topic).toLowerCase().includes(f)) : items;
    return [...filtered].sort((a, b) => (sort === "views" ? (b.views ?? -1) - (a.views ?? -1) : sort === "title" ? a.title.localeCompare(b.title) : (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "")));
  }, [items, q, sort]);
  useEffect(() => setLimit(PAGE), [q, sort]);
  const shown = rows.slice(0, limit);

  return (
    <Card>
      <CardHeader
        title="Content library"
        description="Each video is classified by niche, topic, format and viewer intent from its title and description. Correct anything that's wrong; corrections are kept when you reclassify."
        actions={
          items.length ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Button variant="ghost" size="sm" onClick={() => reclassify.mutate()} loading={reclassify.isPending}>
                {!reclassify.isPending ? <RefreshCw aria-hidden /> : null}
                Reclassify all
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Add video
              </Button>
            </div>
          ) : null
        }
      />
      {error ? (
        <div className="px-5 pb-5">
          <ErrorState error={error} onRetry={onRetry} />
        </div>
      ) : isLoading ? (
        <div className="flex flex-col gap-2 px-5 pb-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Video />}
          title="No videos yet"
          description="Import your YouTube Studio content export or add videos one by one. KYN uses them to understand your niches and to pick examples for outreach drafts."
          action={
            <>
              <Button onClick={onImport}>
                <FileUp aria-hidden /> Import CSV
              </Button>
              <Button variant="secondary" onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Add a video
              </Button>
            </>
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 px-5 pb-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles or topics" aria-label="Search videos" className="h-8 pl-9 text-small" />
            </div>
            <div className="flex items-center gap-2 sm:ml-auto">
              <label htmlFor="content-sort" className="text-micro text-ink-2">
                Sort
              </label>
              <select id="content-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-8 rounded-md border border-line bg-surface px-2 text-small text-ink">
                <option value="newest">Newest</option>
                <option value="views">Most views</option>
                <option value="title">Title A–Z</option>
              </select>
              <div className="flex gap-2 sm:hidden">
                <Button variant="secondary" size="sm" onClick={() => setAdding(true)} aria-label="Add video">
                  <Plus aria-hidden />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => reclassify.mutate()} loading={reclassify.isPending} aria-label="Reclassify all">
                  {!reclassify.isPending ? <RefreshCw aria-hidden /> : null}
                </Button>
              </div>
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto border-t border-line-soft md:block">
            <table className="w-full min-w-[980px] border-collapse text-small">
              <thead className="bg-[#fbfbfe] text-micro text-ink-2">
                <tr className="border-b border-line">
                  <th scope="col" className="h-10 pr-3 pl-5 text-left font-medium">
                    Video
                  </th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">
                    Views
                  </th>
                  <th scope="col" className="h-10 px-3 text-left font-medium">
                    Published
                  </th>
                  <th scope="col" className="h-10 px-3 text-left font-medium">
                    Niche · topic
                  </th>
                  <th scope="col" className="h-10 px-3 text-left font-medium">
                    Format
                  </th>
                  <th scope="col" className="h-10 px-3 text-left font-medium">
                    Viewer intent
                  </th>
                  <th scope="col" className="h-10 px-3 text-left font-medium">
                    Matched words
                  </th>
                  <th scope="col" className="h-10 pr-5 pl-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => {
                  const k = v.classification;
                  const terms = matchedTerms(k);
                  return (
                    <tr key={v.id} className="h-14 border-b border-line-soft last:border-0 hover-fine:hover:bg-[#fbfbfe]">
                      <td className="max-w-[320px] py-2.5 pr-3 pl-5">
                        <p className="truncate font-medium text-ink" title={v.title}>
                          {v.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-micro text-ink-3">
                          <span>{SOURCE_LABELS[v.source] ?? v.source}</span>
                          {v.isSponsored ? <Badge tone="coral">Sponsored</Badge> : null}
                          {k?.isCorrected ? <Badge tone="primary">Corrected</Badge> : null}
                        </div>
                      </td>
                      <td className="tnum px-3 text-right text-ink">{v.views == null ? <span className="text-ink-3">—</span> : num(v.views)}</td>
                      <td className="tnum px-3 whitespace-nowrap text-ink-2">{dateShort(v.publishedAt)}</td>
                      <td className="max-w-[220px] px-3">
                        {k ? (
                          <>
                            <p className="truncate text-ink">{nicheLabel(k.primaryNiche)}</p>
                            <p className="truncate text-micro text-ink-2">{topicLabel(k.topic)}</p>
                          </>
                        ) : (
                          <span className="text-ink-3">Not classified</span>
                        )}
                      </td>
                      <td className="px-3 text-ink">{k ? FORMAT_LABELS[k.format] ?? k.format : "—"}</td>
                      <td className="px-3 text-ink">{k ? <Tooltip content={COMMERCIAL_INTENT_LABELS[k.commercialIntent as keyof typeof COMMERCIAL_INTENT_LABELS] ?? k.commercialIntent}><span tabIndex={0}>{INTENT_SHORT[k.commercialIntent] ?? k.commercialIntent}</span></Tooltip> : "—"}</td>
                      <td className="max-w-[200px] px-3">
                        {terms.length ? (
                          <Tooltip content={k?.explanation ?? ""}>
                            <span tabIndex={0} className="flex flex-wrap gap-1">
                              {terms.map((t) => (
                                <span key={t} className="rounded bg-sunken px-1.5 py-0.5 text-micro text-ink-2">
                                  {t}
                                </span>
                              ))}
                            </span>
                          </Tooltip>
                        ) : (
                          <span className="text-micro text-ink-3">{k?.isCorrected ? "Set by you" : "No matches"}</span>
                        )}
                      </td>
                      <td className="pr-5 pl-3 text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon-sm" aria-label={`Correct classification for ${v.title}`} onClick={() => setCorrecting(v)} disabled={!k}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${v.title}`} onClick={() => setDeleting(v)}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="flex flex-col divide-y divide-line-soft border-t border-line-soft md:hidden">
            {shown.map((v) => {
              const k = v.classification;
              return (
                <li key={v.id} className="px-5 py-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-small font-medium text-ink">{v.title}</p>
                      <p className="tnum mt-0.5 text-micro text-ink-2">
                        {v.views == null ? "Views unknown" : `${formatCompact(v.views)} views`} · {dateShort(v.publishedAt)}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label={`Correct classification for ${v.title}`} onClick={() => setCorrecting(v)} disabled={!k}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${v.title}`} onClick={() => setDeleting(v)}>
                      <Trash2 />
                    </Button>
                  </div>
                  {k ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge>{nicheLabel(k.primaryNiche)}</Badge>
                      <Badge>{topicLabel(k.topic)}</Badge>
                      <Badge>{FORMAT_LABELS[k.format] ?? k.format}</Badge>
                      <Badge>{INTENT_SHORT[k.commercialIntent] ?? k.commercialIntent}</Badge>
                      {v.isSponsored ? <Badge tone="coral">Sponsored</Badge> : null}
                      {k.isCorrected ? <Badge tone="primary">Corrected</Badge> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-2 border-t border-line-soft px-5 py-3 text-micro text-ink-2">
            <span className="tnum">
              Showing {num(shown.length)} of {num(rows.length)}
              {rows.length !== items.length ? ` (filtered from ${num(items.length)})` : ""}
            </span>
            {rows.length > limit ? (
              <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE * 2)}>
                Show more
              </Button>
            ) : null}
          </div>
        </>
      )}
      <CorrectDialog item={correcting} onClose={() => setCorrecting(null)} />
      <DeleteDialog item={deleting} onClose={() => setDeleting(null)} />
      <AddVideoDialog open={adding} onOpenChange={setAdding} creatorId={creatorId} />
    </Card>
  );
}

function CorrectDialog({ item, onClose }: { item: ContentItem | null; onClose: () => void }) {
  const k = item?.classification;
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState("");
  const [intent, setIntent] = useState("");
  const invalidate = useInvalidate();
  useEffect(() => {
    if (k) {
      setTopic(k.topic ?? "");
      setFormat(k.format);
      setIntent(k.commercialIntent);
    }
  }, [k]);
  const save = useMutation({
    mutationFn: () => api.post("/content/correct", { contentId: item!.id, topic: topic || undefined, format, commercialIntent: intent }),
    onSuccess: () => {
      toast.success("Classification corrected", { description: "Your correction is kept when you reclassify." });
      void invalidate("content");
      void invalidate("audience");
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title="Correct classification"
      description={item?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            Save correction
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Topic" htmlFor="cc-topic" hint="The niche follows from the topic you pick.">
          <NativeSelect id="cc-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {!topic ? <option value="">No topic</option> : null}
            {NICHE_KEYS.map((n) => (
              <optgroup key={n} label={CONTENT_NICHES[n].label}>
                {CONTENT_NICHES[n].topics.map((t) => (
                  <option key={t} value={t}>
                    {topicLabel(t)}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Format" htmlFor="cc-format">
            <NativeSelect id="cc-format" value={format} onChange={(e) => setFormat(e.target.value)}>
              {CONTENT_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABELS[f] ?? f}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Viewer intent" htmlFor="cc-intent">
            <NativeSelect id="cc-intent" value={intent} onChange={(e) => setIntent(e.target.value)}>
              {COMMERCIAL_INTENTS.map((i) => (
                <option key={i} value={i}>
                  {COMMERCIAL_INTENT_LABELS[i]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {k?.explanation ? (
          <Notice tone="neutral">
            <span className="font-medium text-ink">Why it was classified this way:</span> {k.explanation}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}

function DeleteDialog({ item, onClose }: { item: ContentItem | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const del = useMutation({
    mutationFn: () => api.del(`/content/${item!.id}`),
    onSuccess: () => {
      toast.success("Video removed from your library");
      void invalidate("content");
      void invalidate("audience");
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title="Delete this video?"
      description={item?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => del.mutate()} loading={del.isPending}>
            Delete video
          </Button>
        </>
      }
    >
      <p className="text-small text-ink-2">It's removed from KYN only, not from {item?.source === "youtube" ? "YouTube" : "anywhere else"}. Its classification goes with it. Your median views aren't changed; update them in your profile if needed.</p>
    </Dialog>
  );
}

function AddVideoDialog({ open, onOpenChange, creatorId }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string }) {
  const [title, setTitle] = useState("");
  const [views, setViews] = useState("");
  const [published, setPublished] = useState("");
  const [duration, setDuration] = useState("");
  const [description, setDescription] = useState("");
  const [sponsored, setSponsored] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const invalidate = useInvalidate();
  useEffect(() => {
    if (open) {
      setTitle("");
      setViews("");
      setPublished("");
      setDuration("");
      setDescription("");
      setSponsored(false);
      setErr({});
    }
  }, [open]);
  const parseDur = (s: string) => {
    if (!s.trim()) return null;
    const parts = s.split(":").map(Number);
    if (parts.some((p) => !Number.isFinite(p) || p < 0)) return NaN;
    return parts.reduce((a, p) => a * 60 + p, 0);
  };
  const add = useMutation({
    mutationFn: (video: Record<string, unknown>) => api.post("/content", { creatorId, videos: [video] }),
    onSuccess: () => {
      toast.success("Video added and classified");
      void invalidate("content");
      void invalidate("audience");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = () => {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = "Enter the video title.";
    const v = views.trim() ? Number(views.replace(/,/g, "")) : null;
    if (v != null && (!Number.isInteger(v) || v < 0)) e.views = "Enter a whole number.";
    const d = parseDur(duration);
    if (d != null && !Number.isFinite(d)) e.duration = "Use minutes:seconds, for example 12:30.";
    setErr(e);
    if (Object.keys(e).length) return;
    add.mutate({ title: title.trim().slice(0, 300), views: v, publishedAt: published || null, durationSeconds: d == null ? null : Math.round(d), description: description.trim(), isSponsored: sponsored });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a video"
      description="The title and description are what KYN classifies, so paste the description if you can."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={add.isPending}>
            Add video
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Title" htmlFor="av-title" error={err.title}>
          <Input id="av-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} aria-invalid={!!err.title} autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Views" htmlFor="av-views" error={err.views}>
            <Input id="av-views" inputMode="numeric" className="tnum" value={views} onChange={(e) => setViews(e.target.value.replace(/[^0-9,]/g, ""))} aria-invalid={!!err.views} />
          </Field>
          <Field label="Published" htmlFor="av-date">
            <Input id="av-date" type="date" className="tnum" value={published} onChange={(e) => setPublished(e.target.value)} />
          </Field>
          <Field label="Length" htmlFor="av-dur" error={err.duration} hint={err.duration ? undefined : "mm:ss"}>
            <Input id="av-dur" className="tnum" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^0-9:]/g, ""))} placeholder="12:30" aria-invalid={!!err.duration} />
          </Field>
        </div>
        <Field label="Description" htmlFor="av-desc">
          <Textarea id="av-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={5000} />
        </Field>
        <label className={cn("flex items-center gap-3")}>
          <Switch checked={sponsored} onCheckedChange={setSponsored} ariaLabel="This video includes a sponsorship" />
          <span className="text-small text-ink">This video includes a sponsorship</span>
        </label>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
