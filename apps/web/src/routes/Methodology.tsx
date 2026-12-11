import { EVIDENCE_LABELS } from "@kyn/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { EvidenceBadge, Logo } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";

const EVIDENCE_DETAIL: Record<string, string> = {
  creator_observed: "Your own attributed, mature campaign results. Strongest evidence for your audience, and used to personalise every other estimate.",
  merchant_observed: "Published by the merchant: program terms, commission rates, flat payouts, listed product prices.",
  comparable_benchmark: "A public benchmark measured on a comparable channel and product type, with its definition, sample and licence recorded.",
  broad_proxy: "A broader dataset that only loosely matches creator sponsorships (for example on-site purchase rates of a large store). Rough guidance only.",
  user_assumption: "A value you entered, or a fictional value in the demo workspace. Never presented as observed evidence.",
  unavailable: "No defensible evidence. KYN reports that the forecast needs more data instead of guessing.",
};

function H2({ children, id }: { children: ReactNode; id: string }) {
  return (
    <h2 id={id} className="mt-12 scroll-mt-24 text-title font-semibold text-ink">
      {children}
    </h2>
  );
}

export default function Methodology() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between px-5 md:px-8">
          <Link to="/" aria-label="KYN home">
            <Logo />
          </Link>
          <ButtonLink to="/demo" size="sm" variant="secondary">
            Explore the demo
          </ButtonLink>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1100px] gap-10 px-5 py-12 md:grid-cols-[200px_1fr] md:px-8">
        <nav aria-label="On this page" className="hidden md:block">
          <ul className="sticky top-24 flex flex-col gap-2 text-small text-ink-2">
            {[
              ["funnel", "The funnel"],
              ["evidence", "Evidence labels"],
              ["personal", "Personalisation"],
              ["status", "Forecast status"],
              ["uncertainty", "Uncertainty"],
              ["data", "Data sources"],
              ["limits", "Limitations"],
            ].map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article className="max-w-[68ch] text-body leading-[1.7] text-ink-2 [&_p]:mt-3 [&_strong]:text-ink">
          <h1 className="text-display font-semibold text-ink">How KYN forecasts work</h1>
          <p className="text-lead">
            KYN estimates what one sponsored video could produce for a specific sponsor: how many people see it, click, buy, and are approved for payment, and what that would pay you. Every step shows where its number came from. These are estimates for a hypothetical campaign, not guarantees, and KYN does
            not claim validated predictive accuracy.
          </p>

          <H2 id="funnel">The funnel</H2>
          <p>
            <strong>Hits</strong> come from the median views of your comparable videos that are old enough to have matured, conditioned on topic when there are enough of them. <strong>Qualified exposures</strong> keep only the share of your audience inside the sponsor's markets. Then{" "}
            <strong>click-through</strong>, <strong>conversion</strong> (purchase, lead, trial or install), an optional <strong>second stage</strong> (trial to paid, install to qualified) and <strong>approval</strong> (after refunds and fraud review) apply in turn.
          </p>
          <p>
            <strong>Earnings</strong> = guaranteed fee + approved conversions × payout − your campaign costs. Payout comes from your entered terms, the program's published flat payout, or commission × average order value. Recurring commissions use a finite horizon with a stated retention rate. Different currencies are never
            mixed: without matching currencies, earnings are unavailable.
          </p>
          <p>Sponsors that pay for different events (sales, subscriptions, leads, installs) are ranked separately. A thousand installs and a thousand sales are not the same thing.</p>

          <H2 id="evidence">Evidence labels</H2>
          <p>Each step uses the strongest evidence available, in this order: your results with the same merchant, your results with comparable products, merchant data, comparable benchmarks, broad proxies, your assumptions.</p>
          <dl className="mt-5 grid gap-x-5 gap-y-2 sm:grid-cols-[max-content_1fr] sm:gap-y-4">
            {EVIDENCE_LABELS.map((e) => (
              <div key={e} className="contents">
                <dt>
                  <EvidenceBadge evidence={e} />
                </dt>
                <dd className="mb-3 text-small sm:mb-0">{EVIDENCE_DETAIL[e]}</dd>
              </div>
            ))}
          </dl>

          <H2 id="personal">Personalisation from your campaigns</H2>
          <p>
            When you record a mature campaign, KYN treats the benchmark as a prior and updates it with your observed counts using a Beta-Binomial model: posterior rate = (m × prior + successes) / (m + trials), with a default prior strength m = 200. A small campaign nudges the estimate; a large one dominates it. Your
            original forecasts are stored unchanged so you can always compare forecast with actual results.
          </p>
          <p>
            Your campaign results personalise only your own forecasts. If you opt in to{" "}
            <Link to="/terms#sharing" className="text-primary underline-offset-4 hover:underline">
              data sharing
            </Link>
            , the numbers you supply yourself (never data read from YouTube) may also go into a pseudonymised research dataset used to improve estimates, especially for new creators. Nothing is pooled without your consent.
          </p>

          <H2 id="status">Forecast status</H2>
          <p>
            <strong>Forecast</strong> means every step rests on observed or published evidence. <strong>Scenario</strong> means at least one step uses an assumption, such as your stated click-through rate. <strong>Needs more data</strong> means a step has no defensible value; KYN lists what's missing rather than
            filling it in.
          </p>

          <H2 id="uncertainty">Uncertainty</H2>
          <p>
            Conservative and optimistic cases use the empirical spread of the underlying evidence where it exists (interquartile ranges of your videos, Beta intervals from your campaigns). Where no spread is known, KYN shows a hypothetical ±50% range and labels it as hypothetical. A seeded Monte Carlo simulation
            shows the distribution of outcomes, and the probability of breaking even only when every step could be simulated.
          </p>

          <H2 id="data">Data sources</H2>
          <p>
            No openly licensed dataset links creator sponsorships to purchases, so KYN doesn't train a supervised prediction model. Benchmarks come from published reports (for example YouTube integration conversion rates, landing page conversion medians, app store install rates, free-to-paid conversion) and
            aggregate statistics computed from the REES46 multi-category store behaviour log, used only as a broad proxy with attribution. Each benchmark records its definition, sample, date, licence and source link.
          </p>
          <p>The sponsor catalog lists official program pages and publicly published business contacts only. KYN never guesses personal email addresses or bypasses site access controls.</p>

          <H2 id="limits">Limitations</H2>
          <ul className="mt-3 list-disc pl-5">
            <li>Without your own campaign results, click-through for your audience is an assumption you set, so most first forecasts are scenarios.</li>
            <li>New channels (Beta): with fewer than five videos to compare, views come from the number you expect, labelled as your assumption, or from your first videos if they did worse.</li>
            <li>Benchmarks describe other traffic. Your audience may convert very differently.</li>
            <li>Program terms change. Each record shows the date it was last verified; check the official page before you apply.</li>
            <li>Leave-one-out backtesting of your own forecasts is shown only after three or more mature campaigns.</li>
          </ul>
          <div className="mt-12 flex flex-wrap gap-3">
            <ButtonLink to="/signup">Discover my sponsors</ButtonLink>
            <ButtonLink to="/demo" variant="secondary">
              Explore the demo
            </ButtonLink>
          </div>
        </article>
      </main>
    </div>
  );
}
