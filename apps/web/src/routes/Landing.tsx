import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowRight, BadgeCheck, FlaskConical, Mail, Users } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { BrandMark, Logo } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { useMe } from "@/hooks/queries";
import { cn } from "@/lib/cn";
import { useSession } from "@/stores/session";

const EASE = [0.23, 1, 0.32, 1] as const;

/* ------------------------------------------------------------------ */
/* Dimensional product visual                                         */
/* ------------------------------------------------------------------ */

/** `rise` and `duration` shrink along the pipeline so the planes land as one wave, not a metronome. */
function Plane({ children, className, depth, delay, rise = 60, duration = 0.7, label }: { children: ReactNode; className?: string; depth: number; delay: number; rise?: number; duration?: number; label: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn("absolute rounded-[14px] border border-white/70 bg-white/95 p-4 shadow-[0_1px_2px_rgb(41_52_73/0.06),0_18px_40px_-12px_rgb(41_52_73/0.22)]", className)}
      style={{ transformStyle: "preserve-3d" }}
      initial={reduce ? false : { opacity: 0, transform: `translateZ(${depth - rise}px)` }}
      animate={{ opacity: 1, transform: `translateZ(${depth}px)` }}
      transition={{ duration, delay, ease: EASE }}
      aria-label={label}
    >
      {children}
    </motion.div>
  );
}

function PlaneTitle({ children, step }: { children: ReactNode; step: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <span className="text-[12px] font-semibold text-ink">{children}</span>
      <span className="text-[11px] text-ink-3">{step}</span>
    </div>
  );
}

function ProductVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const rotate = useTransform(scrollYProgress, [0, 1], reduce ? [52, 52] : [56, 46]);
  const geo = [
    { c: "United States", v: 62 },
    { c: "United Kingdom", v: 11 },
    { c: "Canada", v: 8 },
    { c: "Australia", v: 6 },
  ];
  const sponsors = [
    { b: "Sponsor A", s: "184", w: 100 },
    { b: "Sponsor B", s: "156", w: 85 },
    { b: "Sponsor C", s: "112", w: 61 },
  ];
  return (
    <div ref={ref} className="relative mx-auto h-[360px] w-full max-w-[640px] sm:h-[470px] md:h-[500px]" role="img" aria-label="Illustration: audience intelligence feeds sponsor discovery, which feeds projected conversions and commercial outcomes. Figures are illustrative.">
      {/* A fixed design canvas, scaled as a whole on small screens so the planes keep their proportions. */}
      <div className="absolute top-[46%] left-1/2 h-[480px] w-[600px] -translate-x-1/2 -translate-y-1/2 scale-[0.62] [perspective:1400px] min-[420px]:scale-[0.7] sm:scale-[0.92] md:scale-100">
        <motion.div className="absolute inset-0 [transform-style:preserve-3d]" style={{ rotateX: rotate, rotateZ: -32 }}>
        {/* base grid */}
        <div className="absolute inset-[-8%] rounded-[28px] bg-[linear-gradient(#dfe3f1_1px,transparent_1px),linear-gradient(90deg,#dfe3f1_1px,transparent_1px)] bg-[size:28px_28px] opacity-60 [mask-image:radial-gradient(closest-side,black,transparent)]" />
        <Plane depth={0} delay={0.12} label="Audience" className="top-[2%] left-[4%] w-[46%]">
          <PlaneTitle step="1 · Audience">Who watches</PlaneTitle>
          <div className="flex flex-col gap-2">
            {geo.map((g) => (
              <div key={g.c} className="grid grid-cols-[1fr_auto] items-center gap-2">
                <div className="h-2 overflow-hidden rounded-full bg-sky-soft">
                  <div className="h-full rounded-full bg-sky" style={{ width: `${g.v}%` }} />
                </div>
                <span className="tnum text-[11px] text-ink-2">{g.v}%</span>
              </div>
            ))}
          </div>
        </Plane>
        <Plane depth={46} delay={0.25} rise={50} duration={0.65} label="Sponsor discovery" className="top-[12%] right-[2%] w-[48%]">
          <PlaneTitle step="2 · Discover">Sponsors that fit</PlaneTitle>
          <div className="flex flex-col gap-2">
            {sponsors.map((s) => (
              <div key={s.b} className="flex items-center gap-2">
                <span className="w-16 truncate text-[11px] font-medium text-ink">{s.b}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-lavender-soft">
                  <div className="h-full rounded-full bg-lavender" style={{ width: `${s.w}%` }} />
                </div>
                <span className="tnum w-7 text-right text-[11px] text-ink-2">{s.s}</span>
              </div>
            ))}
          </div>
        </Plane>
        <Plane depth={92} delay={0.35} rise={40} duration={0.6} label="Projected conversions" className="bottom-[16%] left-[10%] w-[46%]">
          <PlaneTitle step="3 · Predict">Projected funnel</PlaneTitle>
          <div className="flex items-end gap-2">
            {[
              { h: 100, c: "bg-sky" },
              { h: 70, c: "bg-lavender" },
              { h: 44, c: "bg-[#9E98E6]" },
              { h: 26, c: "bg-primary" },
            ].map((b, i) => (
              <div key={i} className={cn("w-full rounded-[6px]", b.c)} style={{ height: `${b.h * 0.7}px` }} />
            ))}
          </div>
          <div className="mt-2 grid grid-cols-4 text-[10px] text-ink-3">
            <span>Hits</span>
            <span>Clicks</span>
            <span>Sales</span>
            <span>Approved</span>
          </div>
        </Plane>
        <Plane depth={138} delay={0.42} rise={40} duration={0.6} label="Commercial outcome" className="right-[6%] bottom-[4%] w-[40%]">
          <PlaneTitle step="4 · Earn">Outcome</PlaneTitle>
          <div className="tnum text-[26px] leading-none font-semibold tracking-[-0.02em] text-ink">$1,840</div>
          <div className="mt-1.5 text-[11px] text-ink-2">Expected net · illustrative</div>
          <div className="mt-3 flex gap-1.5">
            <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-medium text-positive">Benchmark</span>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-medium text-primary">Scenario</span>
          </div>
        </Plane>
        </motion.div>
      </div>
      <p className="absolute right-0 bottom-0 left-0 text-center text-micro text-ink-3">Illustrative figures from the fictional demo workspace.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Supporting sections                                                */
/* ------------------------------------------------------------------ */

function Section({ index, title, body, children, flip = false }: { index: number; title: string; body: ReactNode; children: ReactNode; flip?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5, ease: EASE }}
      className={cn("grid items-center gap-10 border-t border-line py-16 md:grid-cols-2 md:gap-16 md:py-20", flip && "md:[&>*:first-child]:order-2")}
      aria-labelledby={`s${index}`}
    >
      <div className="max-w-[46ch]">
        <h2 id={`s${index}`} className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-ink md:text-[32px] md:leading-[40px]">
          {title}
        </h2>
        <div className="mt-4 text-lead text-ink-2">{body}</div>
      </div>
      <div>{children}</div>
    </motion.section>
  );
}

function Fragment({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-card border border-line bg-surface p-5 shadow-card", className)}>{children}</div>;
}

export default function Landing() {
  const me = useMe();
  const mode = useSession((s) => s.mode);
  const signedIn = !!me.data?.user && mode === "live";
  const reduce = useReducedMotion();

  return (
    <div className="min-h-dvh overflow-x-clip bg-canvas">
      <header className="sticky top-0 z-30 border-b border-transparent bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 md:px-8">
          <Link to="/" aria-label="KYN home">
            <Logo />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Site">
            <Link to="/methodology" className="hidden rounded-input px-3 py-2 text-body font-medium text-ink-2 hover:text-ink sm:block">
              Methodology
            </Link>
            <Link to="/demo" className="hidden rounded-input px-3 py-2 text-body font-medium text-ink-2 hover:text-ink sm:block">
              Demo
            </Link>
            {signedIn ? (
              <ButtonLink to="/app" size="sm">
                Open workspace
              </ButtonLink>
            ) : (
              <>
                <Link to="/login" className="rounded-input px-3 py-2 text-body font-medium text-ink-2 hover:text-ink">
                  Sign in
                </Link>
                <ButtonLink to="/signup" size="sm">
                  Get started
                </ButtonLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5 md:px-8">
        <section className="grid items-center gap-8 pt-10 pb-16 md:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-6 lg:pb-24">
          <div>
            <motion.h1
              initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.6, ease: EASE }}
              className="max-w-[14ch] text-[40px] leading-[44px] font-semibold tracking-[-0.035em] text-ink sm:text-[52px] sm:leading-[56px] lg:text-[60px] lg:leading-[62px]"
            >
              Find sponsors your audience will actually buy from.
            </motion.h1>
            <motion.p initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.09, ease: EASE }} className="mt-5 max-w-[54ch] text-[17px] leading-[27px] text-ink-2">
              KYN analyzes your content, audience and industry conversion benchmarks to discover potential sponsors, predict partnership earnings and help you secure better brand deals.
            </motion.p>
            <motion.div initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15, ease: EASE }} className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to={signedIn ? "/app/discover" : "/signup"} size="lg">
                Discover my sponsors <ArrowRight />
              </ButtonLink>
              <ButtonLink to="/demo" size="lg" variant="secondary">
                Explore the demo
              </ButtonLink>
            </motion.div>
            <p className="mt-6 max-w-[56ch] text-small text-ink-2">Free to use. Every forecast shows its evidence and assumptions. KYN never sends email for you, and it doesn't guess personal contact details.</p>
          </div>
          <ProductVisual />
        </section>

        <Section
          index={1}
          title="Understand your audience as customers."
          body={<p>Connect YouTube, upload an analytics CSV or enter your numbers. KYN classifies your videos by niche, topic and buying intent, so sponsors are matched to what your viewers actually come for.</p>}
        >
          <Fragment>
            <div className="mb-4 flex items-center gap-2 text-small font-semibold">
              <Users className="size-4 text-primary" /> Content mix
            </div>
            {[
              { t: "Training programs", v: 38, c: "bg-lavender" },
              { t: "Nutrition and meal prep", v: 27, c: "bg-mint" },
              { t: "Supplements", v: 19, c: "bg-coral-soft" },
              { t: "Lifestyle", v: 16, c: "bg-sky" },
            ].map((r) => (
              <div key={r.t} className="mb-3 last:mb-0">
                <div className="mb-1 flex justify-between text-small">
                  <span>{r.t}</span>
                  <span className="tnum text-ink-2">{r.v}%</span>
                </div>
                <div className="h-2 rounded-full bg-sunken">
                  <div className={cn("h-full rounded-full", r.c)} style={{ width: `${r.v * 2.2}%` }} />
                </div>
              </div>
            ))}
          </Fragment>
        </Section>

        <Section
          flip
          index={2}
          title="Discover sponsors with commercial potential."
          body={<p>Search a catalog of verified sponsor programs, each with its official application page, published terms, source links and the date it was checked. Programs that only ran past sponsorships are labeled as historical, not open.</p>}
        >
          <Fragment className="p-0">
            {[
              { b: "Verified open program", n: "Published affiliate terms", t: "positive" as const },
              { b: "Historical sponsor", n: "Past creator sponsorships", t: "sky" as const },
              { b: "Prospective sponsor", n: "Fits your audience; no public program", t: "neutral" as const },
            ].map((r) => (
              <div key={r.b} className="flex h-14 items-center justify-between gap-3 border-b border-line-soft px-5 last:border-0">
                <span className="text-small text-ink">{r.n}</span>
                <Badge tone={r.t}>{r.b}</Badge>
              </div>
            ))}
          </Fragment>
        </Section>

        <Section
          index={3}
          title="Predict sales and sponsorship earnings."
          body={
            <p>
              KYN estimates hits, clicks, conversions and approved sales for each sponsor, then earnings from the program's terms. Each step is labeled with its evidence, whether that's your own results, merchant terms, a public benchmark or an assumption you set. When there isn't enough data, KYN says so instead of guessing.
            </p>
          }
        >
          <Fragment>
            <div className="grid grid-cols-[1fr_auto] gap-y-3 text-small">
              {[
                ["Expected hits", "24,600", "Your recent videos"],
                ["Outbound clicks", "1.8%", "Your campaigns"],
                ["Purchase rate", "4.2%", "Public benchmark"],
                ["Approval rate", "92%", "Merchant terms"],
              ].map(([k, v, e]) => (
                <div key={k} className="contents">
                  <span className="text-ink-2">
                    {k} <span className="text-micro text-ink-3">· {e}</span>
                  </span>
                  <span className="tnum text-right font-semibold">{v}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 border-t border-line-soft pt-3 text-micro text-ink-3">Illustrative values. Real forecasts depend on your data.</p>
          </Fragment>
        </Section>

        <Section
          flip
          index={4}
          title="Manage outreach and secure partnerships."
          body={<p>Draft personalized pitches from your real numbers, open them in your own email app, and track every conversation on a pipeline board. Follow-ups are scheduled for you and stop when the brand replies. Nothing is sent until you send it.</p>}
        >
          <Fragment>
            <div className="flex items-center gap-2 text-small font-semibold">
              <Mail className="size-4 text-primary" /> Partnership inquiry
            </div>
            <div className="mt-3 space-y-2 text-small text-ink-2">
              <div className="h-2.5 w-11/12 rounded-full bg-sunken" />
              <div className="h-2.5 w-4/5 rounded-full bg-sunken" />
              <div className="h-2.5 w-3/5 rounded-full bg-sunken" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone="primary">Draft</Badge>
              <Badge tone="neutral">Follow-up in 5 business days</Badge>
            </div>
          </Fragment>
        </Section>

        <Section
          index={5}
          title="Learn from actual campaign results."
          body={<p>Record hits, clicks and approved conversions when a campaign ends. KYN compares them with the original forecast and updates your future forecasts from your own results. Your original forecasts are kept unchanged for an honest record.</p>}
        >
          <Fragment>
            <div className="grid grid-cols-3 gap-4">
              {[
                ["Approved sales", "81"],
                ["Commission", "$2,025"],
                ["Next forecasts", "Updated"],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-micro text-ink-2">{k}</div>
                  <div className="tnum mt-1 text-title font-semibold">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 text-micro text-ink-3">
              <FlaskConical className="size-3.5" /> Fictional demo campaign
            </div>
          </Fragment>
        </Section>

        <section className="my-8 flex flex-col items-start justify-between gap-6 rounded-[16px] bg-[#efeefb] px-6 py-10 md:flex-row md:items-center md:px-10">
          <div className="flex items-center gap-4">
            <BrandMark className="size-10" />
            <div>
              <p className="text-title font-semibold text-ink">Know what your audience is worth.</p>
              <p className="mt-1 text-body text-ink-2">Start with your own numbers, or look around the fictional demo first.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink to={signedIn ? "/app/discover" : "/signup"}>Discover my sponsors</ButtonLink>
            <ButtonLink to="/demo" variant="secondary">
              Explore the demo
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-8 text-small text-ink-2 md:flex-row md:items-center md:justify-between md:px-8">
          <div className="flex items-center gap-3">
            <Logo compact />
            <span>Forecasts are estimates for hypothetical campaigns, not guarantees.</span>
          </div>
          <div className="flex gap-4">
            <Link to="/methodology" className="hover:text-ink">
              <BadgeCheck className="mr-1 inline size-4" />
              How forecasts work
            </Link>
            <Link to="/demo" className="hover:text-ink">
              Demo
            </Link>
            <Link to="/terms" className="hover:text-ink">
              Terms
            </Link>
            <Link to="/login" className="hover:text-ink">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
