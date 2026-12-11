import { useQueryClient } from "@tanstack/react-query";
import { CONTENT_NICHES, mapHeaders, NICHE_KEYS, parseChannelInput, parseNumericCell, sanitizeCell, summarizeVideos, VIDEO_CSV_ALIASES, type ChannelPreview, type ContentNiche, type VideoInput } from "@kyn/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/lib/motion";
import Papa from "papaparse";
import { ArrowLeft, ArrowRight, FileSpreadsheet, FlaskConical, Link2, PencilLine, Sprout, Upload, Youtube } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { BetaBadge, Logo } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, Field, Input, NativeSelect, Notice, Textarea } from "@/components/ui/primitives";
import { errorMessage, useCreators, useMe } from "@/hooks/queries";
import { FullPageLoading } from "@/layouts/AppShell";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { num } from "@/lib/format";
import { useSession } from "@/stores/session";
import { CountryShares, countrySharesTotal, toGeography, type CountryShare } from "./CountryShares";

/**
 * Onboarding starts from a channel link: KYN looks the channel up, the creator confirms what it
 * found, optionally adds audience countries, and lands in the app. Typing numbers in and uploading
 * a CSV remain for creators who aren't on YouTube or prefer not to link.
 */
type Path = "youtube" | "manual" | "csv" | "new";
const STEPS: Record<Path, readonly string[]> = {
  youtube: ["Channel", "Confirm", "Audience"],
  manual: ["Channel", "Details", "Audience", "Videos"],
  csv: ["Channel", "Upload", "Details", "Audience"],
  new: ["Channel", "Details", "Audience", "Videos"],
};
/** Fewer comparable videos than this and the engine can't estimate views from history. */
const MIN_HISTORY = 5;
type Screen = "link" | "confirm" | "details" | "audience" | "videos" | "upload";
const SCREENS: Record<Path, readonly Screen[]> = {
  youtube: ["link", "confirm", "audience"],
  manual: ["link", "details", "audience", "videos"],
  csv: ["link", "upload", "details", "audience"],
  new: ["link", "details", "audience", "videos"],
};

function parseDate(v: unknown): string | null {
  const s = sanitizeCell(String(v ?? "")).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Niches the creator's own titles point to, using the same classifier the API stores. */
async function suggestNiches(videos: VideoInput[]): Promise<{ primary: ContentNiche | null; secondary: ContentNiche[] }> {
  if (!videos.length) return { primary: null, secondary: [] };
  const { classifyChannel } = await import("@kyn/intelligence");
  const dist = classifyChannel(videos.map((v) => ({ title: v.title, description: v.description }))).nicheDistribution.filter(
    (d): d is { niche: ContentNiche; share: number; count: number } => d.niche != null && (NICHE_KEYS as string[]).includes(d.niche),
  );
  return { primary: dist[0]?.niche ?? null, secondary: dist.slice(1).filter((d) => d.share >= 0.15).slice(0, 3).map((d) => d.niche) };
}

function NicheChips({ primary, secondary, onChange }: { primary: ContentNiche | ""; secondary: ContentNiche[]; onChange: (s: ContentNiche[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {NICHE_KEYS.filter((k) => k !== primary).map((k) => {
        const on = secondary.includes(k);
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? secondary.filter((x) => x !== k) : [...secondary, k].slice(0, 6))}
            className={cn("press h-8 rounded-full border px-3 text-small transition-colors", on ? "border-primary bg-primary-soft font-medium text-primary" : "border-line bg-surface text-ink-2 hover-fine:hover:border-[#c9cfdc]")}
          >
            {CONTENT_NICHES[k].label}
          </button>
        );
      })}
    </div>
  );
}

export default function OnboardingPage() {
  const me = useMe();
  const creators = useCreators();
  const mode = useSession((s) => s.mode);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const fileRef = useRef<HTMLInputElement>(null);

  const [path, setPath] = useState<Path>("youtube");
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<ChannelPreview | null>(null);
  const [profile, setProfile] = useState({ creatorName: "", channelName: "", platform: "youtube", channelUrl: "", subscribers: "", medianViews: "", uploadsPerMonth: "", primaryNiche: "" as ContentNiche | "", secondaryNiches: [] as ContentNiche[] });
  // "new" (Beta): typical views is the creator's own expectation, labelled as an assumption in forecasts.
  const [stage, setStage] = useState<"established" | "new">("established");
  const [geo, setGeo] = useState<CountryShare[]>([]);
  const [geoFromYouTube, setGeoFromYouTube] = useState(false);
  const [titles, setTitles] = useState("");
  const [csv, setCsv] = useState<{ filename: string; rows: VideoInput[]; rejected: string[]; mapping: Record<string, string | null> } | null>(null);

  const accountName = me.data?.user?.name ?? "";
  useEffect(() => {
    if (accountName) setProfile((p) => (p.creatorName ? p : { ...p, creatorName: accountName }));
  }, [accountName]);

  const summary = useMemo(() => (preview ? summarizeVideos(preview.videos, new Date()) : null), [preview]);
  const manualVideos: VideoInput[] = useMemo(
    () =>
      titles
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 100)
        .map((title) => ({ title: title.slice(0, 300), description: "", views: null, publishedAt: null })),
    [titles],
  );
  const csvMedian = useMemo(() => (csv ? summarizeVideos(csv.rows, new Date()).medianViews : null), [csv]);

  const go = (d: number) => {
    setDir(d < 0 ? -1 : 1);
    setError(null);
    setStep((s) => Math.min(STEPS[path].length - 1, Math.max(0, s + d)));
  };
  const choose = (p: Path) => {
    setPath(p);
    setStage(p === "new" ? "new" : "established");
    setDir(1);
    setError(null);
    setStep(1);
  };

  const applyPreview = async (p: ChannelPreview) => {
    const s = summarizeVideos(p.videos, new Date());
    const niches = await suggestNiches(p.videos);
    setPreview(p);
    setProfile((prev) => ({
      ...prev,
      channelName: p.channel.title,
      platform: "youtube",
      channelUrl: p.channel.url,
      subscribers: p.channel.subscribers != null ? String(p.channel.subscribers) : "",
      medianViews: s.medianViews != null ? String(s.medianViews) : "",
      uploadsPerMonth: s.uploadsPerMonth != null ? String(s.uploadsPerMonth) : "",
      primaryNiche: niches.primary ?? "",
      secondaryNiches: niches.secondary,
    }));
    if (p.geography && Object.keys(p.geography).length) {
      setGeo(Object.entries(p.geography).filter(([k]) => k !== "OTHER").map(([code, v]) => ({ code, pct: String(Math.round(v * 1000) / 10) })));
      setGeoFromYouTube(true);
    } else {
      // The channel's own country setting is a sensible first row, but its share is the creator's to enter.
      setGeo(p.channel.country ? [{ code: p.channel.country, pct: "" }] : []);
      setGeoFromYouTube(false);
    }
    choose("youtube");
    // Too little history to estimate views from: suggest the new-creator path (the creator can switch back).
    if (p.videos.filter((v) => v.views != null).length < MIN_HISTORY) setStage("new");
  };

  const lookup = async (body: { url: string } | { mine: true }) => {
    setLooking(true);
    setError(null);
    try {
      const res = await api.post<{ preview: ChannelPreview }>("/integrations/youtube/lookup", body);
      await applyPreview(res.preview);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLooking(false);
    }
  };

  // Back from Google sign-in: fill everything in from the connected channel.
  const ytParam = params.get("youtube");
  const handledParam = useRef(false);
  useEffect(() => {
    if (!ytParam || handledParam.current || !me.data?.user) return;
    handledParam.current = true;
    setParams((p) => {
      p.delete("youtube");
      return p;
    }, { replace: true });
    if (ytParam === "connected") void lookup({ mine: true });
    else setError(ytParam === "denied" ? "YouTube access wasn't granted. You can paste your channel link instead." : "YouTube sign-in didn't finish. Paste your channel link instead, or try again.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytParam, me.data?.user]);

  if (me.isLoading || creators.isLoading) return <FullPageLoading />;
  if (!me.data?.user) return <Navigate to="/signup" replace />;
  if (mode === "demo") return <Navigate to="/app" replace />;
  // Not while submitting: the refetch after creating the profile would race the jump to Discover.
  if (creators.data?.creators.length && !params.get("new") && !busy) return <Navigate to="/app" replace />;

  const linkRef = link.trim() ? parseChannelInput(link) : null;
  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    if (!linkRef) return setError("Paste a YouTube channel link, like youtube.com/@yourchannel.");
    void lookup({ url: link.trim() });
  };
  const connectGoogle = async () => {
    setLooking(true);
    try {
      const { url } = await api.get<{ url: string }>("/integrations/youtube/connect");
      window.location.assign(url);
    } catch (e) {
      setError(errorMessage(e));
      setLooking(false);
    }
  };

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
        const rows: VideoInput[] = [];
        const rejected: string[] = [];
        res.data.slice(0, 1000).forEach((r, i) => {
          const title = sanitizeCell(String(r[mapping.title!] ?? "")).trim();
          if (!title || /^total$/i.test(title)) {
            rejected.push(title ? `Row ${i + 2}: summary row skipped` : `Row ${i + 2}: missing title`);
            return;
          }
          const views = mapping.views ? parseNumericCell(r[mapping.views]) : null;
          rows.push({
            title: title.slice(0, 300),
            description: "",
            views: views != null && views >= 0 ? Math.round(views) : null,
            publishedAt: mapping.publishedAt ? parseDate(r[mapping.publishedAt]) : null,
            likes: mapping.likes ? (parseNumericCell(r[mapping.likes]) ?? null) : null,
            comments: mapping.comments ? (parseNumericCell(r[mapping.comments]) ?? null) : null,
          });
        });
        setCsv({ filename: file.name, rows, rejected, mapping });
        const s = summarizeVideos(rows, new Date());
        void suggestNiches(rows).then((n) => setProfile((p) => ({ ...p, primaryNiche: p.primaryNiche || n.primary || "", secondaryNiches: p.secondaryNiches.length ? p.secondaryNiches : n.secondary })));
        if (s.medianViews != null) setProfile((p) => ({ ...p, medianViews: p.medianViews || String(s.medianViews), uploadsPerMonth: p.uploadsPerMonth || (s.uploadsPerMonth != null ? String(s.uploadsPerMonth) : "") }));
      },
      error: () => setError("That file couldn't be read as CSV."),
    });
  };

  const screen = SCREENS[path][step]!;
  const geoTotal = countrySharesTotal(geo);
  const hasViews = profile.medianViews !== "" && Number(profile.medianViews) >= (stage === "new" ? 1 : 0);
  const ok: Record<Screen, boolean> = {
    link: true,
    confirm: !!profile.creatorName.trim() && !!profile.primaryNiche && hasViews,
    details: !!profile.creatorName.trim() && !!profile.channelName.trim() && !!profile.primaryNiche && hasViews,
    audience: geoTotal <= 100,
    videos: true,
    upload: !!csv?.rows.length,
  };
  const last = step === STEPS[path].length - 1;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const videos = path === "youtube" ? (preview?.videos ?? []) : path === "csv" ? (csv?.rows ?? []) : manualVideos;
    try {
      const res = await api.post<{ creator: { id: string } }>("/creators", {
        creatorName: profile.creatorName.trim(),
        channelName: profile.channelName.trim(),
        platform: profile.platform,
        channelUrl: profile.channelUrl.trim() || null,
        subscribers: profile.subscribers ? Math.round(Number(profile.subscribers)) : null,
        medianViews: Math.round(Number(profile.medianViews)),
        uploadsPerMonth: profile.uploadsPerMonth ? Math.min(200, Number(profile.uploadsPerMonth)) : null,
        primaryNiche: profile.primaryNiche,
        secondaryNiches: profile.secondaryNiches.filter((n) => n !== profile.primaryNiche),
        avatarUrl: path === "youtube" ? (preview?.channel.avatarUrl ?? null) : null,
        geography: toGeography(geo),
        geographySource: geoFromYouTube ? "youtube" : "manual",
        videos: videos.slice(0, 500),
        videoSource: path === "youtube" ? (preview?.source === "youtube_oauth" ? "youtube" : "youtube_link") : path === "csv" ? "csv_import" : "manual",
        stage,
      });
      setCreatorId(res.creator.id);
      await qc.invalidateQueries();
      toast.success("Your creator profile is ready");
      // busy stays true: the navigation commits in a transition, and clearing busy first would let
      // the "already has a profile" redirect below send the new creator to /app instead.
      navigate("/app/discover", { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const nicheSelect = (
    <NativeSelect id="pn" value={profile.primaryNiche} onChange={(e) => setProfile({ ...profile, primaryNiche: e.target.value as ContentNiche, secondaryNiches: profile.secondaryNiches.filter((n) => n !== e.target.value) })}>
      {profile.primaryNiche ? null : <option value="">Choose a niche</option>}
      {NICHE_KEYS.map((k) => (
        <option key={k} value={k}>
          {CONTENT_NICHES[k].label}
        </option>
      ))}
    </NativeSelect>
  );

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="flex h-16 items-center justify-between border-b border-line px-5 md:px-8">
        <Link to="/" aria-label="KYN home">
          <Logo />
        </Link>
        <span className="text-small text-ink-2">Set up your creator profile</span>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 md:py-12">
        <ol className="mb-8 flex items-center gap-2" aria-label="Progress">
          {STEPS[path].map((s, i) => (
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

        {/* Sequence, not crossfade: the screens differ in height. Direction follows the action (Next
            enters from the right, Back from the left); `custom` gives the exiting step the new direction. */}
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={`${path}-${step}`} custom={dir} variants={stepVariants} initial={reduce ? false : "enter"} animate="center" exit={reduce ? "fade" : "exit"} transition={{ duration: 0.2, ease: EASE_OUT }}>
            {screen === "link" ? (
              <section>
                <h1 className="text-display font-semibold">Link your channel</h1>
                <p className="mt-1.5 text-body text-ink-2">Paste your YouTube channel link. KYN reads your recent videos and their views, so there's nothing to fill in.</p>
                <Card className="mt-6 p-5">
                  <form onSubmit={submitLink} noValidate>
                    <Field label="YouTube channel link" htmlFor="yt-link" error={link.trim() && !linkRef ? "That doesn't look like a YouTube channel link." : undefined} hint="Your channel page, a handle like @yourchannel, or any of your video links.">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                          <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                          <Input id="yt-link" className="pl-9" type="url" inputMode="url" autoComplete="url" placeholder="youtube.com/@yourchannel" value={link} onChange={(e) => setLink(e.target.value)} autoFocus aria-invalid={!!link.trim() && !linkRef} />
                        </div>
                        <Button type="submit" loading={looking} disabled={!linkRef}>
                          Find my channel <ArrowRight />
                        </Button>
                      </div>
                    </Field>
                  </form>
                  {me.data.youtubeEnabled ? (
                    <>
                      <div className="my-5 flex items-center gap-3 text-micro text-ink-3">
                        <span className="h-px flex-1 bg-line-soft" /> or <span className="h-px flex-1 bg-line-soft" />
                      </div>
                      <Button variant="secondary" className="w-full" onClick={connectGoogle} disabled={looking}>
                        <Youtube /> Connect with Google
                      </Button>
                      <p className="mt-2 text-center text-micro text-ink-2">Read-only access. Also brings in which countries your viewers are in.</p>
                    </>
                  ) : null}
                </Card>
                <div className="mt-6 flex flex-col gap-2 text-small text-ink-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
                  <span>Not on YouTube?</span>
                  <button type="button" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline" onClick={() => choose("manual")}>
                    <PencilLine className="size-4" /> Enter your numbers instead
                  </button>
                  <button type="button" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline" onClick={() => choose("csv")}>
                    <FileSpreadsheet className="size-4" /> Upload an analytics CSV
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => choose("new")}
                  className="press mt-4 flex w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-left transition-colors hover-fine:hover:border-primary"
                >
                  <Sprout className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-body font-semibold text-ink">
                      Just starting out? <BetaBadge />
                    </span>
                    <span className="block text-small text-ink-2">Fewer than {MIN_HISTORY} videos so far? Set up with the views you expect instead.</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                </button>
                <Notice tone="primary" icon={<FlaskConical />} className="mt-6">
                  Just looking? <Link to="/demo" className="font-semibold underline">Explore the demo workspace</Link> with a fictional creator first.
                </Notice>
              </section>
            ) : null}

            {screen === "confirm" && preview ? (
              <section>
                <h1 className="text-display font-semibold">Is this your channel?</h1>
                <p className="mt-1.5 text-body text-ink-2">Here's what KYN found. Change anything that looks off.</p>
                <Card className="mt-6 overflow-hidden">
                  <div className="flex items-center gap-4 p-5">
                    {preview.channel.avatarUrl ? (
                      <img src={preview.channel.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-14 shrink-0 rounded-full border border-line object-cover" />
                    ) : (
                      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-soft text-lead font-semibold text-primary">{preview.channel.title.slice(0, 1).toUpperCase()}</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-lead font-semibold text-ink">{preview.channel.title}</div>
                      <a href={preview.channel.url} target="_blank" rel="noreferrer" className="truncate text-small text-ink-2 underline-offset-4 hover:underline">
                        {preview.channel.handle ?? preview.channel.url.replace(/^https:\/\/www\./, "")}
                      </a>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => go(-1)}>
                      Not you?
                    </Button>
                  </div>
                  <dl className="grid grid-cols-2 border-t border-line-soft sm:grid-cols-4">
                    {[
                      ["Subscribers", preview.channel.subscribers != null ? num(preview.channel.subscribers) : "Not public"],
                      ["Typical views", summary?.medianViews != null ? num(summary.medianViews) : "—"],
                      ["Uploads a month", summary?.uploadsPerMonth != null ? num(summary.uploadsPerMonth, 1) : "—"],
                      ["Videos read", num(preview.videos.length)],
                    ].map(([k, v]) => (
                      <div key={k} className="border-line-soft px-5 py-3 [&:not(:first-child)]:sm:border-l">
                        <dt className="text-micro text-ink-2">{k}</dt>
                        <dd className="tnum mt-0.5 text-lead font-semibold text-ink">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {summary?.medianViews != null ? (
                    <p className="border-t border-line-soft px-5 py-3 text-micro text-ink-2">
                      Typical views is the median of {num(summary.basis.count)} {summary.basis.matureOnly ? "videos at least 30 days old" : "recent videos, including some under 30 days old"}. Forecasts use each video, not just this number.
                    </p>
                  ) : null}
                </Card>

                {stage === "new" ? (
                  <Notice tone="primary" icon={<Sprout />} className="mt-4">
                    <span className="flex flex-col gap-1">
                      <span className="flex items-center gap-2 font-semibold text-ink">
                        New channel <BetaBadge />
                      </span>
                      <span>
                        KYN found {num(preview.videos.filter((v) => v.views != null).length)} video(s) with views, fewer than the {MIN_HISTORY} it needs to estimate from your history. Forecasts will use the views you expect, labelled as your assumption, and switch to your real views once you have {MIN_HISTORY} videos.
                      </span>
                      <button type="button" className="self-start font-medium text-primary underline-offset-4 hover:underline" onClick={() => setStage("established")}>
                        Use my existing numbers instead
                      </button>
                    </span>
                  </Notice>
                ) : null}
                <Card className="mt-4 grid gap-4 p-5 sm:grid-cols-2">
                  {stage === "new" ? (
                    <Field label="Views you expect per video" htmlFor="mv" hint="Your own estimate for a video 30 days after publishing. If your first videos did worse, KYN uses their median instead." className="sm:col-span-2">
                      <Input id="mv" inputMode="numeric" value={profile.medianViews} onChange={(e) => setProfile({ ...profile, medianViews: e.target.value.replace(/[^\d]/g, "") })} />
                    </Field>
                  ) : summary?.medianViews == null ? (
                    <Field label="Typical views per video" htmlFor="mv" hint="YouTube didn't report views for your videos. Enter the median of your recent videos, 30 days after publishing." className="sm:col-span-2">
                      <Input id="mv" inputMode="numeric" value={profile.medianViews} onChange={(e) => setProfile({ ...profile, medianViews: e.target.value.replace(/[^\d]/g, "") })} />
                    </Field>
                  ) : null}
                  <Field label="Your channel is mostly about" htmlFor="pn" hint={profile.primaryNiche ? "Detected from your video titles." : "KYN couldn't tell from your titles. Pick the closest."}>
                    {nicheSelect}
                  </Field>
                  <Field label="Your name" htmlFor="cn" hint="Used to sign your pitches.">
                    <Input id="cn" value={profile.creatorName} onChange={(e) => setProfile({ ...profile, creatorName: e.target.value })} autoComplete="name" />
                  </Field>
                  <div className="sm:col-span-2">
                    <div className="mb-2 text-small font-medium">Also covers</div>
                    <NicheChips primary={profile.primaryNiche} secondary={profile.secondaryNiches} onChange={(s) => setProfile({ ...profile, secondaryNiches: s })} />
                  </div>
                </Card>
                {preview.notes.length ? (
                  <ul className="mt-3 flex flex-col gap-1 text-micro text-ink-2">
                    {preview.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {screen === "details" ? (
              <section>
                <h1 className="flex items-center gap-3 text-display font-semibold">
                  {path === "csv" ? "Check your channel details" : path === "new" ? "Your new channel" : "Your channel"}
                  {path === "new" ? <BetaBadge /> : null}
                </h1>
                <p className="mt-1.5 text-body text-ink-2">
                  {path === "new"
                    ? "No history needed. Tell KYN what you expect, and every forecast built on it is labelled as your assumption until your own videos take over."
                    : "KYN uses typical views to estimate how many people see a sponsorship."}
                </p>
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
                  <Field
                    label={path === "new" ? "Views you expect per video" : "Typical views per video"}
                    htmlFor="mv"
                    hint={path === "new" ? "Your own estimate for a video 30 days after publishing." : csvMedian != null ? `Median of your CSV: ${num(csvMedian)}` : "The median of your recent videos, 30 days after publishing."}
                  >
                    <Input id="mv" inputMode="numeric" value={profile.medianViews} onChange={(e) => setProfile({ ...profile, medianViews: e.target.value.replace(/[^\d]/g, "") })} />
                  </Field>
                  <Field label="Primary niche" htmlFor="pn">
                    {nicheSelect}
                  </Field>
                  <Field label="Subscribers or followers" htmlFor="sub" hint="Optional. Shown in pitches only if you confirm it.">
                    <Input id="sub" inputMode="numeric" value={profile.subscribers} onChange={(e) => setProfile({ ...profile, subscribers: e.target.value.replace(/[^\d]/g, "") })} />
                  </Field>
                  <div className="sm:col-span-2">
                    <div className="mb-2 text-small font-medium">Also covers</div>
                    <NicheChips primary={profile.primaryNiche} secondary={profile.secondaryNiches} onChange={(s) => setProfile({ ...profile, secondaryNiches: s })} />
                  </div>
                </Card>
              </section>
            ) : null}

            {screen === "audience" ? (
              <section>
                <h1 className="text-display font-semibold">Where your viewers are</h1>
                <p className="mt-1.5 text-body text-ink-2">
                  {geoFromYouTube
                    ? "From YouTube Analytics, last 90 days. KYN uses this to leave out viewers outside a sponsor's markets."
                    : "Optional. Share of views by country, from YouTube Studio → Analytics → Audience. KYN uses it to leave out viewers outside a sponsor's markets."}
                </p>
                <Card className="mt-6 p-5">
                  <CountryShares
                    rows={geo}
                    onChange={(rows) => {
                      setGeo(rows);
                      setGeoFromYouTube(false);
                    }}
                  />
                </Card>
              </section>
            ) : null}

            {screen === "upload" ? (
              <section>
                <h1 className="text-display font-semibold">Upload your videos</h1>
                <p className="mt-1.5 text-body text-ink-2">Export your content table from YouTube Studio (Analytics → Advanced mode → Export), or any CSV with titles, views and publish dates.</p>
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
              </section>
            ) : null}

            {screen === "videos" ? (
              <section>
                <h1 className="text-display font-semibold">Recent videos</h1>
                <p className="mt-1.5 text-body text-ink-2">Optional. One title per line. KYN classifies titles to understand your topics.</p>
                <Card className="mt-6 p-5">
                  <Field label="Video titles" htmlFor="vt" hint={`${manualVideos.length} title${manualVideos.length === 1 ? "" : "s"}`}>
                    <Textarea id="vt" rows={7} value={titles} onChange={(e) => setTitles(e.target.value)} placeholder={"My Current Workout Split\nWhat I Eat in a Day\nBuilding Muscle on a Budget"} />
                  </Field>
                </Card>
              </section>
            ) : null}
          </motion.div>
        </AnimatePresence>

        {error ? (
          <Notice tone="negative" className="mt-4">
            {error}
          </Notice>
        ) : null}

        {screen !== "link" || creators.data?.creators.length ? (
          <div className="mt-8 flex items-center justify-between">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => go(-1)}>
                <ArrowLeft /> Back
              </Button>
            ) : (
              <ButtonLink to="/app" variant="ghost">
                Cancel
              </ButtonLink>
            )}
            {screen === "link" ? null : last ? (
              <Button onClick={submit} loading={busy} disabled={!ok[screen]}>
                Create my profile <ArrowRight />
              </Button>
            ) : (
              <Button onClick={() => go(1)} disabled={!ok[screen]}>
                Continue <ArrowRight />
              </Button>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}

const stepVariants = {
  enter: (d: number) => ({ opacity: 0, x: 12 * d }),
  center: { opacity: 1, x: 0 },
  exit: (d: number) => ({ opacity: 0, x: -8 * d, transition: { duration: 0.12, ease: EASE_OUT } }),
  fade: { opacity: 0, transition: { duration: 0.12 } },
};
