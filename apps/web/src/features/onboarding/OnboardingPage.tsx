import { useQueryClient } from "@tanstack/react-query";
import { CONTENT_NICHES, mapHeaders, NICHE_KEYS, parseNumericCell, sanitizeCell, VIDEO_CSV_ALIASES, type ContentNiche } from "@kyn/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/lib/motion";
import Papa from "papaparse";
import { ArrowLeft, ArrowRight, BarChart3, Check, FileSpreadsheet, FlaskConical, PencilLine, Sprout, Upload, Youtube } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Logo } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, Field, Input, NativeSelect, Notice, Textarea } from "@/components/ui/primitives";
import { errorMessage, useCreators, useMe } from "@/hooks/queries";
import { FullPageLoading } from "@/layouts/AppShell";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { num } from "@/lib/format";
import { useSession } from "@/stores/session";
import { DealReview, FoundSummary, ImportInputs } from "@/features/import/ImportParts";
import { postHistory, useDataImport, videoPayload } from "@/features/import/useDataImport";

type Source = "manual" | "csv";
type Path = "existing" | "new";
interface VideoRow {
  title: string;
  views: number | null;
  publishedAt: string | null;
  likes: number | null;
  comments: number | null;
}

const STEPS_NEW = ["Start", "Source", "Channel", "Audience", "Content", "Review"] as const;
const STEPS_EXISTING = ["Start", "Your data", "Review"] as const;
type StepName = (typeof STEPS_NEW)[number] | (typeof STEPS_EXISTING)[number];
const GEO = [
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "IN", label: "India" },
  { code: "DE", label: "Germany" },
];

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

function parseDate(v: unknown): string | null {
  const s = sanitizeCell(String(v ?? "")).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function OptionCard({ selected, onSelect, icon, title, body, badge, disabled }: { selected: boolean; onSelect: () => void; icon: ReactNode; title: string; body: string; badge?: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "press flex w-full items-start gap-4 rounded-card border bg-surface p-4 text-left transition-[border-color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-60",
        selected ? "border-primary shadow-[var(--shadow-focus)]" : "border-line hover-fine:hover:border-[#c9cfdc]",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-input [&_svg]:size-5", selected ? "bg-primary text-white" : "bg-primary-soft text-primary")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-lead font-semibold text-ink">
          {title} {badge}
        </span>
        <span className="mt-0.5 block text-small text-ink-2">{body}</span>
      </span>
      <span className={cn("mt-1 grid size-5 shrink-0 place-items-center rounded-full border", selected ? "border-primary bg-primary text-white" : "border-line")}>{selected ? <Check className="size-3" /> : null}</span>
    </button>
  );
}

export default function OnboardingPage() {
  const me = useMe();
  const creators = useCreators();
  const mode = useSession((s) => s.mode);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const fileRef = useRef<HTMLInputElement>(null);
  // Set once a profile is created, so the "already onboarded" redirect doesn't race our own navigation.
  const submitted = useRef(false);

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [path, setPath] = useState<Path | null>(null);
  const [nichePrefilled, setNichePrefilled] = useState(false);
  const imp = useDataImport();
  const steps: readonly StepName[] = path === "existing" ? STEPS_EXISTING : STEPS_NEW;
  const stepName = steps[step]!;
  const [source, setSource] = useState<Source>("manual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState({ creatorName: "", channelName: "", platform: "youtube", channelUrl: "", subscribers: "", medianViews: "", uploadsPerMonth: "", primaryNiche: "fitness" as ContentNiche, secondaryNiches: [] as ContentNiche[] });
  const [geo, setGeo] = useState<Record<string, string>>({});
  const [titles, setTitles] = useState("");
  const [csv, setCsv] = useState<{ filename: string; rows: VideoRow[]; rejected: string[]; mapping: Record<string, string | null> } | null>(null);

  const geoTotal = useMemo(() => Object.values(geo).reduce((a, v) => a + (Number(v) || 0), 0), [geo]);
  const manualVideos: VideoRow[] = useMemo(
    () =>
      titles
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 100)
        .map((title) => ({ title: title.slice(0, 300), views: null, publishedAt: null, likes: null, comments: null })),
    [titles],
  );
  const videos = source === "csv" ? (csv?.rows ?? []) : manualVideos;
  const csvMedian = csv ? median(csv.rows.map((r) => r.views).filter((v): v is number => v != null)) : null;

  if (me.isLoading || creators.isLoading) return <FullPageLoading />;
  if (!me.data?.user) return <Navigate to="/signup" replace />;
  if (mode === "demo") return <Navigate to="/app" replace />;
  if (creators.data?.creators.length && !params.get("new") && !submitted.current) return <Navigate to="/app" replace />;

  const onFile = (file: File) => {
    setError(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const headers = res.meta.fields ?? [];
        const mapping = mapHeaders(headers, VIDEO_CSV_ALIASES);
        if (!mapping.title) {
          setError(`We couldn't find a video title column. Columns found: ${headers.slice(0, 8).join(", ") || "none"}. Rename the title column to "Video title" or "Title".`);
          return;
        }
        const rows: VideoRow[] = [];
        const rejected: string[] = [];
        res.data.slice(0, 1000).forEach((r, i) => {
          const title = sanitizeCell(String(r[mapping.title!] ?? "")).trim();
          if (!title || /^total$/i.test(title)) {
            if (title) rejected.push(`Row ${i + 2}: summary row skipped`);
            else rejected.push(`Row ${i + 2}: missing title`);
            return;
          }
          const views = mapping.views ? parseNumericCell(r[mapping.views]) : null;
          rows.push({
            title: title.slice(0, 300),
            views: views != null && views >= 0 ? Math.round(views) : null,
            publishedAt: mapping.publishedAt ? parseDate(r[mapping.publishedAt]) : null,
            likes: mapping.likes ? (parseNumericCell(r[mapping.likes]) ?? null) : null,
            comments: mapping.comments ? (parseNumericCell(r[mapping.comments]) ?? null) : null,
          });
        });
        setCsv({ filename: file.name, rows, rejected, mapping });
        const m = median(rows.map((x) => x.views).filter((v): v is number => v != null));
        if (m != null && !profile.medianViews) setProfile((p) => ({ ...p, medianViews: String(m) }));
      },
      error: () => setError("That file couldn't be read as CSV."),
    });
  };

  const profileReady = !!(profile.creatorName.trim() && profile.channelName.trim() && Number(profile.medianViews) >= 0 && profile.medianViews !== "");
  const canNext = {
    Start: path !== null,
    Source: true,
    Channel: profileReady,
    Audience: geoTotal <= 100,
    Content: source === "manual" || !!csv?.rows.length,
    "Your data": !imp.reading,
    Review: path === "existing" ? profileReady : true,
  }[stepName];

  /** Moving from "Your data" to Review fills in what the files told us, without overwriting typed values. */
  const prefillFromImport = () => {
    const p = imp.result?.profile;
    if (!p) return;
    setProfile((cur) => ({
      ...cur,
      medianViews: cur.medianViews || (p.medianViews != null ? String(p.medianViews) : ""),
      uploadsPerMonth: cur.uploadsPerMonth || (p.uploadsPerMonth != null ? String(p.uploadsPerMonth) : ""),
      primaryNiche: !nichePrefilled && p.primaryNiche && p.primaryNiche in CONTENT_NICHES ? (p.primaryNiche as ContentNiche) : cur.primaryNiche,
    }));
    setNichePrefilled(true);
  };

  const submitExisting = async () => {
    setBusy(true);
    setError(null);
    const r = imp.result;
    try {
      const res = await api.post<{ creator: { id: string } }>("/creators", {
        creatorName: profile.creatorName.trim(),
        channelName: profile.channelName.trim(),
        platform: profile.platform,
        channelUrl: profile.channelUrl.trim() || null,
        medianViews: Math.round(Number(profile.medianViews)),
        uploadsPerMonth: profile.uploadsPerMonth ? Math.min(200, Number(profile.uploadsPerMonth)) : null,
        primaryNiche: profile.primaryNiche,
        secondaryNiches: [],
        geography: r?.geography ?? {},
        ageDistribution: r?.age ?? {},
        genderDistribution: r?.gender ?? {},
        videos: (r?.videos ?? []).slice(0, 500).map(videoPayload),
      });
      const creatorId = res.creator.id;
      submitted.current = true;
      setCreatorId(creatorId);
      const filenames = imp.files.map((f) => f.name);
      if (r && r.videos.length > 500) await api.post("/audience/import", { kind: "videos", creatorId, filename: filenames.join(", ").slice(0, 200), replace: true, rows: r.videos.slice(0, 1000).map(videoPayload) });
      const history = imp.included.length ? await postHistory(creatorId, imp.included, filenames) : null;
      await qc.invalidateQueries();
      toast.success(history?.created.length ? `Profile ready with ${num(history.created.length)} past sponsorship${history.created.length === 1 ? "" : "s"}` : "Your creator profile is ready");
      if (history?.skipped.length) toast.warning(`${num(history.skipped.length)} row${history.skipped.length === 1 ? " was" : "s were"} skipped: ${history.skipped.slice(0, 3).map((x) => `${x.brand} (${x.reason})`).join("; ")}`);
      navigate(history?.created.length ? "/app/campaigns" : "/app/discover", { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    const geography: Record<string, number> = {};
    for (const [k, v] of Object.entries(geo)) if (Number(v) > 0) geography[k] = Number(v) / 100;
    if (geoTotal > 0 && geoTotal < 100) geography.OTHER = (100 - geoTotal) / 100;
    try {
      const res = await api.post<{ creator: { id: string } }>("/creators", {
        creatorName: profile.creatorName.trim(),
        channelName: profile.channelName.trim(),
        platform: profile.platform,
        channelUrl: profile.channelUrl.trim() || null,
        subscribers: profile.subscribers ? Math.round(Number(profile.subscribers)) : null,
        medianViews: Math.round(Number(profile.medianViews)),
        uploadsPerMonth: profile.uploadsPerMonth ? Number(profile.uploadsPerMonth) : null,
        primaryNiche: profile.primaryNiche,
        secondaryNiches: profile.secondaryNiches.filter((n) => n !== profile.primaryNiche),
        geography,
        videos: videos.slice(0, 500),
      });
      submitted.current = true;
      setCreatorId(res.creator.id);
      await qc.invalidateQueries();
      toast.success("Your creator profile is ready");
      navigate("/app/discover", { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const go = (d: number) => {
    if (d > 0 && stepName === "Your data") prefillFromImport();
    setError(null);
    setDir(d < 0 ? -1 : 1);
    setStep((s) => Math.min(steps.length - 1, Math.max(0, s + d)));
  };

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="flex h-16 items-center justify-between border-b border-line px-5 md:px-8">
        <Link to="/" aria-label="KYN home">
          <Logo />
        </Link>
        <span className="text-small text-ink-2">Set up your creator profile</span>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-8 md:py-12">
        <ol className="mb-8 flex items-center gap-2" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col gap-1.5">
              <div className="h-1 overflow-hidden rounded-full bg-line-soft">
                <motion.div className="h-full rounded-full bg-primary" initial={false} animate={{ scaleX: i <= step ? 1 : 0 }} style={{ transformOrigin: "left" }} transition={{ duration: reduce ? 0 : 0.25, ease: [0.23, 1, 0.32, 1] }} />
              </div>
              <span className={cn("hidden text-micro sm:block", i === step ? "font-semibold text-ink" : "text-ink-3")} aria-current={i === step ? "step" : undefined}>
                {s}
              </span>
            </li>
          ))}
        </ol>

        {/* Sequence, not crossfade: the two forms differ in height. Direction follows the action (Next
            enters from the right, Back from the left); `custom` gives the exiting step the new direction. */}
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            variants={stepVariants}
            initial={reduce ? false : "enter"}
            animate="center"
            exit={reduce ? "fade" : "exit"}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            {stepName === "Start" ? (
              <section>
                <h1 className="text-display font-semibold">Where are you starting from?</h1>
                <p className="mt-1.5 text-body text-ink-2">This decides how KYN learns about your channel. You can switch later.</p>
                <div className="mt-6 flex flex-col gap-3">
                  <OptionCard
                    selected={path === "existing"}
                    onSelect={() => setPath("existing")}
                    icon={<BarChart3 />}
                    title="I have an existing account"
                    body="You have a channel with analytics and maybe past sponsorships. Drop in your Studio exports, deal spreadsheets, affiliate reports or recap emails and KYN reads the numbers for you. No long forms."
                  />
                  <OptionCard selected={path === "new"} onSelect={() => setPath("new")} icon={<Sprout />} title="I am new to sponsorship" body="Set up your channel in a few short steps and see which sponsors fit, with forecasts built from industry benchmarks until you have results of your own." />
                </div>
                <Notice tone="primary" icon={<FlaskConical />} className="mt-6">
                  Just looking? <Link to="/demo" className="font-semibold underline">Explore the demo workspace</Link> with a fictional creator first.
                </Notice>
              </section>
            ) : null}

            {stepName === "Your data" ? (
              <section>
                <h1 className="text-display font-semibold">Bring your data</h1>
                <p className="mt-1.5 text-body text-ink-2">Add whatever you have, in any mix. KYN recognises each file by its columns, and past sponsorships become campaigns that teach your forecasts your real click-through and conversion rates.</p>
                <Card className="mt-6 space-y-5 p-5">
                  <ImportInputs imp={imp} />
                  {imp.result ? <FoundSummary result={imp.result} /> : null}
                  <DealReview imp={imp} />
                </Card>
                <p className="mt-3 text-small text-ink-2">Nothing to hand? Continue anyway and add files later from Campaigns → Import from files.</p>
              </section>
            ) : null}

            {stepName === "Review" && path === "existing" ? (
              <section>
                <h1 className="text-display font-semibold">Check the essentials</h1>
                <p className="mt-1.5 text-body text-ink-2">Filled in from your files where possible. Only your name and channel name are needed.</p>
                <Card className="mt-6 grid gap-4 p-5 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="xn">
                    <Input id="xn" value={profile.creatorName} onChange={(e) => setProfile({ ...profile, creatorName: e.target.value })} autoComplete="name" />
                  </Field>
                  <Field label="Channel name" htmlFor="xc">
                    <Input id="xc" value={profile.channelName} onChange={(e) => setProfile({ ...profile, channelName: e.target.value })} />
                  </Field>
                  <Field label="Typical views per video" htmlFor="xv" hint={imp.result?.profile.medianViews != null ? `Median of ${num(imp.result.profile.videosWithViews)} videos in your files` : "No views found in your files; enter the median of recent videos."}>
                    <Input id="xv" inputMode="numeric" value={profile.medianViews} onChange={(e) => setProfile({ ...profile, medianViews: e.target.value.replace(/[^\d]/g, "") })} />
                  </Field>
                  <Field label="Primary niche" htmlFor="xp" hint={imp.result?.profile.primaryNiche ? "Suggested from your video titles" : undefined}>
                    <NativeSelect id="xp" value={profile.primaryNiche} onChange={(e) => setProfile({ ...profile, primaryNiche: e.target.value as ContentNiche })}>
                      {NICHE_KEYS.map((k) => (
                        <option key={k} value={k}>
                          {CONTENT_NICHES[k].label}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                </Card>
                <Card className="mt-4 divide-y divide-line-soft">
                  {[
                    ["Videos", imp.result?.videos.length ? `${num(Math.min(1000, imp.result.videos.length))} from your files` : "None yet"],
                    ["Uploads per month", profile.uploadsPerMonth || "Unknown"],
                    ["Audience", imp.result?.geography ? `${num(Object.keys(imp.result.geography).length)} countries${imp.result.age ? ", age" : ""}${imp.result.gender ? ", gender" : ""}` : "Unknown"],
                    ["Past sponsorships", imp.included.length ? `${num(imp.included.length)} selected` : "None"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-4 px-5 py-3 text-body">
                      <span className="text-ink-2">{k}</span>
                      <span className="text-right font-medium">{v}</span>
                    </div>
                  ))}
                </Card>
                {error ? (
                  <Notice tone="negative" className="mt-4">
                    {error}
                  </Notice>
                ) : null}
              </section>
            ) : null}

            {stepName === "Source" ? (
              <section>
                <h1 className="text-display font-semibold">How would you like to start?</h1>
                <p className="mt-1.5 text-body text-ink-2">You can add or replace data later from Audience Intelligence.</p>
                <div className="mt-6 flex flex-col gap-3">
                  <OptionCard selected={source === "manual"} onSelect={() => setSource("manual")} icon={<PencilLine />} title="Enter my numbers" body="Subscribers, typical views, niche and a few recent video titles. Takes about two minutes." />
                  <OptionCard selected={source === "csv"} onSelect={() => setSource("csv")} icon={<FileSpreadsheet />} title="Upload an analytics CSV" body="Export your content table from YouTube Studio (Analytics → Advanced mode → Export) or any CSV with titles, views and publish dates." />
                  <OptionCard
                    selected={false}
                    onSelect={() => undefined}
                    disabled
                    icon={<Youtube />}
                    title="Connect YouTube"
                    badge={<Badge>{me.data.youtubeEnabled ? "After setup" : "Not configured"}</Badge>}
                    body={me.data.youtubeEnabled ? "Create your profile first, then connect YouTube from Settings → Connections to import videos automatically." : "YouTube sign-in isn't configured on this deployment. CSV upload gives the same results."}
                  />
                </div>
              </section>
            ) : null}

            {stepName === "Channel" ? (
              <section>
                <h1 className="text-display font-semibold">Your channel</h1>
                <p className="mt-1.5 text-body text-ink-2">KYN uses typical views to estimate how many people see a sponsorship.</p>
                <Card className="mt-6 grid gap-4 p-5 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="cn">
                    <Input id="cn" value={profile.creatorName} onChange={(e) => setProfile({ ...profile, creatorName: e.target.value })} autoComplete="name" />
                  </Field>
                  <Field label="Channel name" htmlFor="ch">
                    <Input id="ch" value={profile.channelName} onChange={(e) => setProfile({ ...profile, channelName: e.target.value })} />
                  </Field>
                  <Field label="Platform" htmlFor="pf">
                    <NativeSelect id="pf" value={profile.platform} onChange={(e) => setProfile({ ...profile, platform: e.target.value })}>
                      <option value="youtube">YouTube</option>
                      <option value="tiktok">TikTok</option>
                      <option value="instagram">Instagram</option>
                      <option value="twitch">Twitch</option>
                      <option value="podcast">Podcast</option>
                      <option value="other">Other</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Channel URL" htmlFor="cu" hint="Optional">
                    <Input id="cu" type="url" placeholder="https://www.youtube.com/@yourchannel" value={profile.channelUrl} onChange={(e) => setProfile({ ...profile, channelUrl: e.target.value })} />
                  </Field>
                  <Field label="Subscribers or followers" htmlFor="sub" hint="Optional. Not used in forecasts; shown in pitches only if you confirm it.">
                    <Input id="sub" inputMode="numeric" value={profile.subscribers} onChange={(e) => setProfile({ ...profile, subscribers: e.target.value.replace(/[^\d]/g, "") })} />
                  </Field>
                  <Field label="Typical views per video" htmlFor="mv" hint={csvMedian != null ? `Median of your CSV: ${num(csvMedian)}` : "The median of your recent videos, 30 days after publishing."}>
                    <Input id="mv" inputMode="numeric" value={profile.medianViews} onChange={(e) => setProfile({ ...profile, medianViews: e.target.value.replace(/[^\d]/g, "") })} />
                  </Field>
                  <Field label="Uploads per month" htmlFor="up" hint="Optional">
                    <Input id="up" inputMode="decimal" value={profile.uploadsPerMonth} onChange={(e) => setProfile({ ...profile, uploadsPerMonth: e.target.value.replace(/[^\d.]/g, "") })} />
                  </Field>
                  <Field label="Primary niche" htmlFor="pn">
                    <NativeSelect id="pn" value={profile.primaryNiche} onChange={(e) => setProfile({ ...profile, primaryNiche: e.target.value as ContentNiche })}>
                      {NICHE_KEYS.map((k) => (
                        <option key={k} value={k}>
                          {CONTENT_NICHES[k].label}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <div className="sm:col-span-2">
                    <div className="mb-2 text-small font-medium">Secondary niches</div>
                    <div className="flex flex-wrap gap-2">
                      {NICHE_KEYS.filter((k) => k !== profile.primaryNiche).map((k) => {
                        const on = profile.secondaryNiches.includes(k);
                        return (
                          <button
                            key={k}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setProfile({ ...profile, secondaryNiches: on ? profile.secondaryNiches.filter((x) => x !== k) : [...profile.secondaryNiches, k].slice(0, 6) })}
                            className={cn("press h-8 rounded-full border px-3 text-small transition-colors", on ? "border-primary bg-primary-soft font-medium text-primary" : "border-line bg-surface text-ink-2 hover-fine:hover:border-[#c9cfdc]")}
                          >
                            {CONTENT_NICHES[k].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Card>
              </section>
            ) : null}

            {stepName === "Audience" ? (
              <section>
                <h1 className="text-display font-semibold">Where your viewers are</h1>
                <p className="mt-1.5 text-body text-ink-2">Optional. Share of views by country, from YouTube Studio → Audience. KYN uses it to exclude viewers outside a sponsor's markets.</p>
                <Card className="mt-6 p-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {GEO.map((g) => (
                      <Field key={g.code} label={g.label} htmlFor={`g-${g.code}`}>
                        <div className="relative">
                          <Input id={`g-${g.code}`} inputMode="decimal" className="pr-8" value={geo[g.code] ?? ""} onChange={(e) => setGeo({ ...geo, [g.code]: e.target.value.replace(/[^\d.]/g, "") })} />
                          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-small text-ink-3">%</span>
                        </div>
                      </Field>
                    ))}
                  </div>
                  <p className={cn("tnum mt-4 text-small", geoTotal > 100 ? "text-negative" : "text-ink-2")}>
                    {geoTotal > 100 ? `These add up to ${num(geoTotal, 1)}%, which is over 100%.` : geoTotal > 0 ? `${num(geoTotal, 1)}% entered. The remaining ${num(100 - geoTotal, 1)}% counts as other countries.` : "Leave blank if you don't know. KYN will note that geography is unknown."}
                  </p>
                </Card>
              </section>
            ) : null}

            {stepName === "Content" ? (
              <section>
                <h1 className="text-display font-semibold">{source === "csv" ? "Upload your videos" : "Recent videos"}</h1>
                <p className="mt-1.5 text-body text-ink-2">{source === "csv" ? "KYN reads titles, views and publish dates, classifies each video and estimates views for a sponsored upload." : "Optional. One title per line. KYN classifies titles to understand your topics."}</p>
                {source === "csv" ? (
                  <Card className="mt-6 p-5">
                    <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files[0];
                        if (f) onFile(f);
                      }}
                      className="press flex w-full flex-col items-center gap-2 rounded-card border border-dashed border-[#c9cfdc] bg-[#fbfbfe] px-6 py-10 text-center transition-colors hover-fine:hover:border-primary"
                    >
                      <Upload className="size-6 text-primary" />
                      <span className="text-body font-medium">{csv ? `Replace ${csv.filename}` : "Choose a CSV file or drop it here"}</span>
                      <span className="text-micro text-ink-2">Processed in your browser. Up to 1,000 rows.</span>
                    </button>
                    {csv ? (
                      <div className="mt-5">
                        <div className="mb-2 flex flex-wrap items-center gap-2 text-small">
                          <Badge tone="positive">{num(csv.rows.length)} videos ready</Badge>
                          {csv.rejected.length ? <Badge tone="caution">{num(csv.rejected.length)} rows skipped</Badge> : null}
                          <span className="text-ink-2">
                            Columns: title ← “{csv.mapping.title}”{csv.mapping.views ? `, views ← “${csv.mapping.views}”` : ", no views column"}
                            {csv.mapping.publishedAt ? `, date ← “${csv.mapping.publishedAt}”` : ""}
                          </span>
                        </div>
                        <div className="overflow-x-auto rounded-input border border-line">
                          <table className="w-full min-w-[480px] text-small">
                            <thead>
                              <tr className="bg-[#fafbfd] text-left text-micro text-ink-2">
                                <th className="px-3 py-2 font-medium">Title</th>
                                <th className="px-3 py-2 text-right font-medium">Views</th>
                                <th className="px-3 py-2 font-medium">Published</th>
                              </tr>
                            </thead>
                            <tbody>
                              {csv.rows.slice(0, 6).map((r, i) => (
                                <tr key={i} className="border-t border-line-soft">
                                  <td className="max-w-[280px] truncate px-3 py-2">{r.title}</td>
                                  <td className="tnum px-3 py-2 text-right">{num(r.views)}</td>
                                  <td className="px-3 py-2 text-ink-2">{r.publishedAt ? r.publishedAt.slice(0, 10) : "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {csv.rejected.length ? (
                          <details className="mt-2 text-micro text-ink-2">
                            <summary className="cursor-pointer">Why rows were skipped</summary>
                            <ul className="mt-1 list-disc pl-5">
                              {csv.rejected.slice(0, 10).map((r) => (
                                <li key={r}>{r}</li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </div>
                    ) : null}
                  </Card>
                ) : (
                  <Card className="mt-6 p-5">
                    <Field label="Video titles" htmlFor="vt" hint={`${manualVideos.length} title${manualVideos.length === 1 ? "" : "s"}`}>
                      <Textarea id="vt" rows={7} value={titles} onChange={(e) => setTitles(e.target.value)} placeholder={"My Current Workout Split\nWhat I Eat in a Day\nBuilding Muscle on a Budget"} />
                    </Field>
                  </Card>
                )}
              </section>
            ) : null}

            {stepName === "Review" && path === "new" ? (
              <section>
                <h1 className="text-display font-semibold">Review</h1>
                <p className="mt-1.5 text-body text-ink-2">Your data stays private to your account. You can export or delete it at any time.</p>
                <Card className="mt-6 divide-y divide-line-soft">
                  {[
                    ["Creator", `${profile.creatorName} · ${profile.channelName}`],
                    ["Platform", profile.platform],
                    ["Typical views", num(Number(profile.medianViews))],
                    ["Subscribers", profile.subscribers ? num(Number(profile.subscribers)) : "Not provided"],
                    ["Niches", [profile.primaryNiche, ...profile.secondaryNiches].map((n) => CONTENT_NICHES[n].label).join(", ")],
                    ["Geography", geoTotal > 0 ? Object.entries(geo).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${v}%`).join(" · ") : "Unknown"],
                    ["Videos", `${num(videos.length)} ${source === "csv" ? "from CSV" : "titles"}`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-4 px-5 py-3 text-body">
                      <span className="text-ink-2">{k}</span>
                      <span className="text-right font-medium">{v}</span>
                    </div>
                  ))}
                </Card>
                {error ? (
                  <Notice tone="negative" className="mt-4">
                    {error}
                  </Notice>
                ) : null}
              </section>
            ) : null}
          </motion.div>
        </AnimatePresence>

        {error && stepName !== "Review" ? (
          <Notice tone="negative" className="mt-4">
            {error}
          </Notice>
        ) : null}

        <div className="mt-8 flex items-center justify-between">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => go(-1)}>
              <ArrowLeft /> Back
            </Button>
          ) : creators.data?.creators.length ? (
            <ButtonLink to="/app" variant="ghost">
              Cancel
            </ButtonLink>
          ) : (
            <span />
          )}
          {step < steps.length - 1 ? (
            <Button onClick={() => go(1)} disabled={!canNext}>
              Continue <ArrowRight />
            </Button>
          ) : path === "existing" ? (
            <Button onClick={submitExisting} loading={busy} disabled={!canNext}>
              {imp.included.length ? `Create profile and import ${num(imp.included.length)} sponsorship${imp.included.length === 1 ? "" : "s"}` : "Create profile"}
            </Button>
          ) : (
            <Button onClick={submit} loading={busy}>
              Create profile and find sponsors
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

const stepVariants = {
  enter: (d: number) => ({ opacity: 0, x: 12 * d }),
  center: { opacity: 1, x: 0 },
  exit: (d: number) => ({ opacity: 0, x: -8 * d, transition: { duration: 0.12, ease: EASE_OUT } }),
  fade: { opacity: 0, transition: { duration: 0.12 } },
};
