import { DATA_SHARING_VERSION, TERMS_VERSION } from "@kyn/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Logo } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";
import { NEVER_SHARED_ITEMS, SHARED_ITEMS } from "@/features/consent/scope";

function H2({ children, id }: { children: ReactNode; id: string }) {
  return (
    <h2 id={id} className="mt-10 scroll-mt-24 text-title font-semibold text-ink">
      {children}
    </h2>
  );
}


export default function Terms() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between px-5 md:px-8">
          <Link to="/" aria-label="KYN home">
            <Logo />
          </Link>
          <ButtonLink to="/signup" size="sm" variant="secondary">
            Create an account
          </ButtonLink>
        </div>
      </header>
      <main className="mx-auto max-w-[760px] px-5 py-12 md:px-8">
        <article className="max-w-[68ch] text-body leading-[1.7] text-ink-2 [&_li]:mt-1 [&_p]:mt-3 [&_strong]:text-ink [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          <h1 className="text-display font-semibold text-ink">Terms of Service</h1>
          <p className="text-small text-ink-3">Version {TERMS_VERSION}</p>
          <p className="text-lead">These terms cover your use of KYN. By creating an account you agree to them. They are written to be read, so please do.</p>

          <H2 id="service">1. What KYN is</H2>
          <p>
            KYN helps YouTube creators find sponsors, estimate what a sponsored video could produce, and keep track of outreach and campaign results. Forecasts are <strong>estimates for hypothetical campaigns, not guarantees</strong>. Every number shows where it came from; see{" "}
            <Link to="/methodology" className="text-primary underline-offset-4 hover:underline">
              how forecasts work
            </Link>
            . You decide whether to act on them.
          </p>

          <H2 id="account">2. Your account</H2>
          <ul>
            <li>Give accurate details and keep your password to yourself. You're responsible for what happens under your account.</li>
            <li>One account per person. You must be old enough to agree to these terms where you live.</li>
            <li>You can export everything and delete your account at any time from Settings. Deleting removes your workspace from KYN's database.</li>
          </ul>

          <H2 id="your-data">3. Your data</H2>
          <p>
            You keep ownership of everything you put into KYN. KYN stores it to run your forecasts, hitlist, outreach and campaign tracking, and doesn't sell it. Unless you opt in to sharing (section 4), your data is used only for your own workspace.
          </p>

          <H2 id="sharing">4. Optional data sharing</H2>
          <p>
            After you create your creator profile, KYN asks whether it may use some of your analytics to improve estimates, for you and for other creators, especially new creators who don't yet have history of their own. <strong>It's off unless you say yes</strong>, and you can change your answer at any time in
            Settings. Saying no changes nothing about how KYN works for you.
          </p>
          <p>If you opt in, KYN may include this in a pooled research dataset:</p>
          <ul>
            {SHARED_ITEMS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>It never includes:</p>
          <ul>
            {NEVER_SHARED_ITEMS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>
            Pooled records are pseudonymised (your account is replaced by a one-way code), dates are cut to the month, and the dataset is never sold or published in a form that identifies you. If you opt out later, your data is left out of every dataset built after that. A copy already built before you opted out
            can't be traced back to you to remove it. Consent applies to version {DATA_SHARING_VERSION} of this section; if what's shared or how it's used changes, KYN asks again.
          </p>

          <H2 id="youtube">5. YouTube</H2>
          <p>
            When you paste a channel link, KYN reads that channel's public page and video feed. If you choose to connect your YouTube account, KYN uses YouTube API Services with read-only access, and you also agree to the{" "}
            <a href="https://www.youtube.com/t/terms" className="text-primary underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
              YouTube Terms of Service
            </a>
            . Google's handling of that data is covered by the{" "}
            <a href="https://policies.google.com/privacy" className="text-primary underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
              Google Privacy Policy
            </a>
            . You can disconnect in Settings or revoke access from your Google account's security page at any time.
          </p>

          <H2 id="outreach">6. Outreach</H2>
          <p>
            KYN never sends email on your behalf. Drafts open in your own mail client, and you review and send every message yourself. Contact routes are the sponsors' published partnership pathways. You're responsible for the messages you send and for following each sponsor's program terms.
          </p>

          <H2 id="use">7. Acceptable use</H2>
          <ul>
            <li>Don't use KYN to break the law, mislead sponsors, or send unsolicited bulk email.</li>
            <li>Don't try to access other people's workspaces, overload the service, or scrape it.</li>
            <li>Don't upload data you don't have the right to use.</li>
          </ul>
          <p>KYN may suspend accounts that break these rules.</p>

          <H2 id="warranty">8. No guarantees</H2>
          <p>
            KYN is provided as is. Benchmarks, program terms and sponsor details come from public sources and can be wrong or out of date; check the official program page before you apply. To the extent the law allows, KYN isn't liable for decisions you make based on its estimates or for lost earnings.
          </p>

          <H2 id="changes">9. Changes to these terms</H2>
          <p>If these terms change materially, KYN will show you the new version and ask you to accept it before you carry on. The version you accepted is recorded with your account and included in your data export.</p>

          <div className="mt-12 flex flex-wrap gap-3">
            <ButtonLink to="/signup">Create an account</ButtonLink>
            <ButtonLink to="/methodology" variant="secondary">
              How forecasts work
            </ButtonLink>
          </div>
        </article>
      </main>
    </div>
  );
}
