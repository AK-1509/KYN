import { FileUp, Globe2, Pencil, PieChart, UsersRound } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Term } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Dialog, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useActiveCreator } from "@/hooks/queries";
import { dateShort, formatCompact, num } from "@/lib/format";
import type { Creator } from "@/lib/types";
import { CsvImportDialog, type ImportKind } from "./CsvImportDialog";
import { ContentLibrary } from "./ContentLibrary";
import { countryName, nicheLabel, SOURCE_LABELS, topicLabel, useAudience, useContent, type AudienceSnapshot } from "./data";
import { DistributionBars, topWithOther, type BarDatum } from "./DistributionBars";
import { ProfileForm } from "./ProfileForm";
import { YouTubePanel } from "./YouTubeCard";

const AGE_ORDER = ["13-17", "18-24", "25-34", "35-44", "45-54", "55-64", "65-"];
const GENDER_LABELS: Record<string, string> = { female: "Female", male: "Male", user_specified: "Self-described", other: "Other" };

export default function AudiencePage() {
  const { creator } = useActiveCreator();
  const audience = useAudience(creator?.id);
  const content = useContent(creator?.id);
  const [editOpen, setEditOpen] = useState(false);
  const [importKind, setImportKind] = useState<ImportKind | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const openImport = (k: ImportKind) => {
    setImportKind(k);
    setImportOpen(true);
  };

  const items = useMemo(() => content.data?.content ?? [], [content.data]);
  const topics = useMemo<BarDatum[]>(() => {
    const counts = new Map<string, number>();
    for (const v of items) {
      const t = v.classification?.topic;
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    const total = items.length || 1;
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([t, c]) => ({ key: t, label: topicLabel(t), value: c / total, detail: `${c} video${c === 1 ? "" : "s"}` }));
  }, [items]);

  const profile = audience.data?.creator ?? creator;
  const snap = audience.data?.audience ?? null;
  const yt = audience.data?.connections.find((c) => c.provider === "youtube") ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audience"
        description="Who watches you and what you make. KYN uses this to match sponsors to your viewers and to estimate how many of them a sponsorship reaches."
        actions={
          <Button variant="secondary" onClick={() => openImport("videos")} disabled={!creator}>
            <FileUp aria-hidden /> Import CSV
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Channel profile"
            description={profile ? `${profile.channelName} · ${profile.platform === "youtube" ? "YouTube" : profile.platform}` : undefined}
            actions={
              <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)} disabled={!profile}>
                <Pencil aria-hidden /> Edit
              </Button>
            }
          />
          {profile ? <ProfileSummary creator={profile} /> : <Skeleton className="mx-5 mb-5 h-24" />}
        </Card>
        <Card>
          <CardHeader title="Data sources" description="Connect YouTube, or import exports from YouTube Studio." />
          <div className="flex flex-col gap-4 px-5 pb-5">
            {creator ? <YouTubePanel creatorId={creator.id} connection={yt} compact /> : <Skeleton className="h-16" />}
            <div className="flex flex-wrap gap-2 border-t border-line-soft pt-4">
              <Button variant="secondary" size="sm" onClick={() => openImport("videos")} disabled={!creator}>
                Import videos
              </Button>
              <Button variant="secondary" size="sm" onClick={() => openImport("audience")} disabled={!creator}>
                Import demographics
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Audience demographics" description={<SnapshotSource snap={snap} loading={audience.isLoading} />} actions={snap ? <Button variant="ghost" size="sm" onClick={() => openImport("audience")}><FileUp aria-hidden /> Update</Button> : null} />
        {audience.error ? (
          <div className="px-5 pb-5">
            <ErrorState error={audience.error} onRetry={() => audience.refetch()} />
          </div>
        ) : audience.isLoading ? (
          <div className="grid gap-6 px-5 pb-5 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : (
          <div className="grid gap-x-8 gap-y-6 px-5 pb-5 md:grid-cols-3">
            <Breakdown title="Top countries" icon={<Globe2 />} data={snap ? topWithOther(snap.geography, 7, countryName) : []} onImport={() => openImport("audience")} />
            <Breakdown title="Age" icon={<UsersRound />} data={snap ? ageData(snap.ageDistribution) : []} onImport={() => openImport("audience")} />
            <Breakdown title="Gender" icon={<PieChart />} data={snap ? topWithOther(snap.genderDistribution, 4, (k) => GENDER_LABELS[k] ?? k) : []} onImport={() => openImport("audience")} />
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Content mix" description="What your videos are about, from the classifications below. Shares are of all videos in your library." />
        {audience.isLoading || content.isLoading ? (
          <div className="grid gap-6 px-5 pb-5 md:grid-cols-2">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : items.length === 0 ? (
          <p className="px-5 pb-5 text-small text-ink-2">Add or import videos to see your niche and topic mix.</p>
        ) : (
          <div className="grid gap-x-8 gap-y-6 px-5 pb-5 md:grid-cols-2">
            <div>
              <h3 className="mb-3 text-small font-semibold text-ink">Niches</h3>
              <DistributionBars
                label="Videos by niche"
                max={1}
                data={(audience.data?.nicheDistribution ?? []).slice(0, 6).map((n) => ({ key: n.niche, label: nicheLabel(n.niche), value: n.share, detail: `${n.count} video${n.count === 1 ? "" : "s"}` }))}
              />
            </div>
            <div>
              <h3 className="mb-3 text-small font-semibold text-ink">Top topics</h3>
              {topics.length ? <DistributionBars label="Videos by topic" max={1} data={topics} /> : <p className="text-small text-ink-2">No topics matched yet. Correct a few videos below to set them.</p>}
            </div>
          </div>
        )}
      </Card>

      {creator ? <ContentLibrary creatorId={creator.id} items={items} isLoading={content.isLoading} error={content.error} onRetry={() => content.refetch()} onImport={() => openImport("videos")} /> : null}

      {profile ? (
        <Dialog open={editOpen} onOpenChange={setEditOpen} title="Edit channel profile" className="max-w-2xl">
          <ProfileForm creator={profile} onSaved={() => setEditOpen(false)} onCancel={() => setEditOpen(false)} />
        </Dialog>
      ) : null}
      {creator ? <CsvImportDialog open={importOpen} onOpenChange={setImportOpen} creatorId={creator.id} initialKind={importKind ?? "videos"} /> : null}
    </div>
  );
}

function ProfileSummary({ creator }: { creator: Creator }) {
  const niches = [creator.primaryNiche, ...(creator.secondaryNiches ?? []).filter((n) => n !== creator.primaryNiche)];
  return (
    <div className="px-5 pb-5">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Metric label="Subscribers" value={creator.subscribers == null ? "—" : formatCompact(creator.subscribers)} title={creator.subscribers == null ? undefined : num(creator.subscribers)} />
        <Metric label={<Term help="The middle value of views per video. It sets the expected views in every forecast.">Median views</Term>} value={formatCompact(creator.medianViews)} title={num(creator.medianViews)} />
        <Metric label="Uploads / month" value={creator.uploadsPerMonth == null ? "—" : num(creator.uploadsPerMonth, creator.uploadsPerMonth % 1 ? 1 : 0)} />
        <Metric label={<Term help="Your own assumption for the share of viewers who click a sponsor link. Forecasts using it are labeled Scenario.">Scenario CTR</Term>} value={creator.scenarioCtr == null ? "Not set" : `${+(creator.scenarioCtr * 100).toFixed(2)}%`} />
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-micro text-ink-2">Niches</span>
        {niches.map((n, i) => (
          <Badge key={n} tone={i === 0 ? "primary" : "neutral"}>
            {nicheLabel(n)}
            {i === 0 ? " · primary" : ""}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function Metric({ label, value, title }: { label: ReactNode; value: string; title?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-micro text-ink-2">{label}</dt>
      <dd className="tnum mt-0.5 truncate text-[22px] leading-8 font-semibold text-ink" title={title}>
        {value}
      </dd>
    </div>
  );
}

function SnapshotSource({ snap, loading }: { snap: AudienceSnapshot | null; loading: boolean }) {
  if (loading) return <>Loading…</>;
  if (!snap) return <>No demographics yet. Import your YouTube Studio Geography, Age and Gender reports.</>;
  return (
    <>
      Share of views. Source: {SOURCE_LABELS[snap.source] ?? snap.source}, {dateShort(snap.capturedAt)}.
    </>
  );
}

function ageData(dist: Record<string, number>): BarDatum[] {
  const entries = Object.entries(dist).filter(([, v]) => v > 0);
  const order = (k: string) => {
    const i = AGE_ORDER.findIndex((a) => k.startsWith(a.replace(/-$/, "")));
    return i === -1 ? 99 : i;
  };
  return entries.sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0])).map(([k, v]) => ({ key: k, label: /^\d/.test(k) ? `${k}${k.endsWith("-") ? "+" : ""}`.replace(/-\+$/, "+") : k, value: v }));
}

function Breakdown({ title, icon, data, onImport }: { title: string; icon: ReactNode; data: BarDatum[]; onImport: () => void }) {
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2 text-small font-semibold text-ink [&_svg]:size-4 [&_svg]:text-ink-3">
        {icon}
        {title}
      </h3>
      {data.length ? (
        <DistributionBars label={`${title} share of views`} data={data} max={Math.max(...data.map((d) => d.value))} />
      ) : (
        <div className="rounded-input border border-dashed border-line px-4 py-6 text-center">
          <p className="text-small text-ink-2">No {title.toLowerCase()} data</p>
          <Button variant="link" size="sm" className="mt-1" onClick={onImport}>
            Import a CSV
          </Button>
        </div>
      )}
    </section>
  );
}
