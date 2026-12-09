import { CONVERSION_FAMILY_LABELS } from "@kyn/shared";
import { Collapsible as C } from "radix-ui";
import { CalendarPlus, Check, ChevronDown, ExternalLink, Pencil, RefreshCw, Scale, ShieldCheck, SkipForward } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { EvidenceBadge, ExpectedValue, ForecastStatusBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Dialog, Field, Input, NativeSelect, Notice, Textarea, Tooltip } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort, money, num } from "@/lib/format";
import { contactTypeLabel, dateTime, localToday, taskKindLabel, useOppMutation, usePatchTask, type OpportunityDetail } from "./data";
import { ContactLine, MoneyInput, fromMinor, prettyUrl, securedTermsText, toMinor } from "./parts";

function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("p-4", className)}>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-small font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-baseline gap-3 py-1.5 text-small">
      <dt className="text-ink-2">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

export function DetailsPanel({ detail }: { detail: OpportunityDetail }) {
  return (
    <div className="flex flex-col gap-4">
      <ContactSection detail={detail} />
      <TermsSection detail={detail} />
      <ForecastSection detail={detail} />
      <TasksSection detail={detail} />
      <NotesSection detail={detail} />
      <ComplianceSection guidance={detail.complianceGuidance} />
    </div>
  );
}

/* ----------------------------- Contact ----------------------------- */

function ContactSection({ detail }: { detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const [open, setOpen] = useState(false);
  const use = useOppMutation((v: { contactEmail?: string; contactUrl?: string }) => api.patch(`/outreach/opportunities/${opp.id}`, v), { success: "Contact updated" });
  const others = detail.contacts.filter((c) => c.value !== opp.contactEmail && c.value !== opp.contactUrl);
  return (
    <Section
      title="Contact"
      action={
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Pencil aria-hidden /> Edit
        </Button>
      }
    >
      {opp.contactName ? <p className="mb-1 text-small font-medium text-ink">{opp.contactName}</p> : null}
      <ContactLine opp={opp} />
      {opp.contactEmail && opp.contactUrl ? (
        <a href={opp.contactUrl} target="_blank" rel="noreferrer noopener" className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-micro text-primary hover-fine:hover:underline">
          {prettyUrl(opp.contactUrl)} <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
      ) : null}
      {others.length ? (
        <div className="mt-3 border-t border-line-soft pt-3">
          <p className="mb-1.5 text-micro font-medium text-ink-2">Other published pathways</p>
          <ul className="flex flex-col gap-2">
            {others.slice(0, 4).map((c) => {
              const isEmail = c.value.includes("@") && !c.value.startsWith("http");
              return (
                <li key={c.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-small text-ink">{isEmail ? c.value : prettyUrl(c.value)}</p>
                    <p className="truncate text-micro text-ink-3">
                      {contactTypeLabel(c.type)}
                      {c.verifiedAt ? ` · checked ${dateShort(c.verifiedAt)}` : ""}
                    </p>
                  </div>
                  <Button variant="link" size="sm" className="shrink-0 text-micro" onClick={() => use.mutate(isEmail ? { contactEmail: c.value } : { contactUrl: c.value })} disabled={use.isPending}>
                    Use this
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <ContactDialog open={open} onOpenChange={setOpen} detail={detail} />
    </Section>
  );
}

function ContactDialog({ open, onOpenChange, detail }: { open: boolean; onOpenChange: (o: boolean) => void; detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<{ email?: string; url?: string }>({});
  useEffect(() => {
    if (open) {
      setName(opp.contactName ?? "");
      setEmail(opp.contactEmail ?? "");
      setUrl(opp.contactUrl ?? "");
      setErr({});
    }
  }, [open, opp.contactName, opp.contactEmail, opp.contactUrl]);
  const save = useOppMutation(
    () => {
      const body: Record<string, string | null> = { contactName: name.trim() || null };
      if (email.trim() !== (opp.contactEmail ?? "")) body.contactEmail = email.trim() || null;
      if (url.trim() !== (opp.contactUrl ?? "")) body.contactUrl = url.trim() || null;
      return api.patch(`/outreach/opportunities/${opp.id}`, body);
    },
    { success: "Contact saved", onSuccess: () => onOpenChange(false) },
  );
  const submit = () => {
    const e: typeof err = {};
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = "Enter a valid email address.";
    if (url.trim()) {
      try {
        new URL(url.trim());
      } catch {
        e.url = "Enter a full URL, starting with https://";
      }
    }
    setErr(e);
    if (!e.email && !e.url) save.mutate(undefined);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit contact"
      description="Use a published business contact or the brand's official application page."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save contact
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
        <Field label="Contact name" htmlFor="c-name">
          <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Partnerships team" />
        </Field>
        <Field label="Email" htmlFor="c-email" error={err.email}>
          <Input id="c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err.email} maxLength={200} />
        </Field>
        <Field label="Application or contact page" htmlFor="c-url" error={err.url}>
          <Input id="c-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!err.url} maxLength={500} placeholder="https://" />
        </Field>
        <Notice tone="neutral">Changing the email or page records it as a creator-provided contact, checked today.</Notice>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/* ------------------------------ Terms ------------------------------ */

function TermsSection({ detail }: { detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const [open, setOpen] = useState(false);
  const currency = opp.agreedCurrency ?? detail.forecast?.currency ?? "USD";
  const secured = securedTermsText(opp, currency);
  const empty = !opp.proposedTerms && !opp.agreedTerms && !secured;
  return (
    <Section
      title="Terms"
      action={
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Pencil aria-hidden /> Edit
        </Button>
      }
    >
      {empty ? (
        <p className="text-small text-ink-2">No terms recorded. Add what was proposed and, once agreed, the fee, commission or payout. Agreed terms carry into the campaign.</p>
      ) : (
        <dl className="-my-1.5">
          {opp.proposedTerms ? (
            <Row label="Proposed">
              <span className="whitespace-pre-wrap">{opp.proposedTerms}</span>
            </Row>
          ) : null}
          <Row label="Guaranteed fee">
            <span className="tnum">{opp.agreedGuaranteedFeeMinor != null ? money(opp.agreedGuaranteedFeeMinor, currency) : <span className="text-ink-3">—</span>}</span>
          </Row>
          <Row label="Commission">
            <span className="tnum">{opp.agreedCommissionPct != null ? `${num(opp.agreedCommissionPct, opp.agreedCommissionPct % 1 ? 1 : 0)}%` : <span className="text-ink-3">—</span>}</span>
          </Row>
          <Row label="Per conversion">
            <span className="tnum">{opp.agreedPayoutMinor != null ? money(opp.agreedPayoutMinor, currency) : <span className="text-ink-3">—</span>}</span>
          </Row>
          {opp.agreedTerms ? (
            <Row label="Agreed terms">
              <span className="whitespace-pre-wrap">{opp.agreedTerms}</span>
            </Row>
          ) : null}
        </dl>
      )}
      {secured ? <p className="mt-3 rounded-input bg-positive-soft px-3 py-2 text-micro text-positive">Secured terms are what you agreed, recorded separately from any forecast.</p> : null}
      <TermsDialog open={open} onOpenChange={setOpen} detail={detail} currency={currency} />
    </Section>
  );
}

function TermsDialog({ open, onOpenChange, detail, currency }: { open: boolean; onOpenChange: (o: boolean) => void; detail: OpportunityDetail; currency: string }) {
  const opp = detail.opportunity;
  const [proposed, setProposed] = useState("");
  const [agreed, setAgreed] = useState("");
  const [fee, setFee] = useState("");
  const [pctV, setPct] = useState("");
  const [payout, setPayout] = useState("");
  const [cur, setCur] = useState(currency);
  useEffect(() => {
    if (open) {
      setProposed(opp.proposedTerms ?? "");
      setAgreed(opp.agreedTerms ?? "");
      setFee(fromMinor(opp.agreedGuaranteedFeeMinor));
      setPct(opp.agreedCommissionPct == null ? "" : String(opp.agreedCommissionPct));
      setPayout(fromMinor(opp.agreedPayoutMinor));
      setCur(currency);
    }
  }, [open, opp, currency]);
  const pctNum = pctV.trim() ? Number(pctV) : null;
  const pctErr = pctNum != null && (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) ? "Enter a percentage from 0 to 100." : undefined;
  const save = useOppMutation(
    () =>
      api.patch(`/outreach/opportunities/${opp.id}`, {
        proposedTerms: proposed.trim() || null,
        agreedTerms: agreed.trim() || null,
        agreedGuaranteedFeeMinor: toMinor(fee),
        agreedCommissionPct: pctNum,
        agreedPayoutMinor: toMinor(payout),
        agreedCurrency: cur,
      }),
    { success: "Terms saved", onSuccess: () => onOpenChange(false) },
  );
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Terms"
      description="Record what was offered and what you agreed. Agreed numbers are used when you convert this into a campaign."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!!pctErr}>
            Save terms
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Proposed terms" htmlFor="t-proposed" hint="What either side has put on the table so far.">
          <Textarea id="t-proposed" value={proposed} onChange={(e) => setProposed(e.target.value)} rows={3} className="min-h-0" maxLength={4000} />
        </Field>
        <Field label="Currency" htmlFor="t-cur" hint="Amounts are kept in this currency and never converted.">
          <NativeSelect id="t-cur" value={cur} onChange={(e) => setCur(e.target.value)} className="sm:max-w-40">
            {[...new Set([cur, "USD", "EUR", "GBP", "CAD", "AUD"])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Agreed fee" htmlFor="t-fee">
            <MoneyInput id="t-fee" value={fee} onValueChange={setFee} currency={cur} placeholder="0" />
          </Field>
          <Field label="Commission %" htmlFor="t-pct" error={pctErr}>
            <Input id="t-pct" inputMode="decimal" value={pctV} onChange={(e) => setPct(e.target.value.replace(/[^0-9.]/g, ""))} aria-invalid={!!pctErr} className="tnum" placeholder="—" />
          </Field>
          <Field label="Per conversion" htmlFor="t-payout">
            <MoneyInput id="t-payout" value={payout} onValueChange={setPayout} currency={cur} placeholder="—" />
          </Field>
        </div>
        <Field label="Agreed terms (details)" htmlFor="t-agreed" hint="Deliverables, dates, usage rights, exclusivity.">
          <Textarea id="t-agreed" value={agreed} onChange={(e) => setAgreed(e.target.value)} rows={3} className="min-h-0" maxLength={4000} />
        </Field>
      </div>
    </Dialog>
  );
}

/* ----------------------------- Forecast ---------------------------- */

function ForecastSection({ detail }: { detail: OpportunityDetail }) {
  const f = detail.forecast;
  const opp = detail.opportunity;
  const refresh = useOppMutation(() => api.post<{ forecastId: string }>(`/outreach/${opp.id}/forecast`), { success: f ? "Forecast refreshed with your latest data" : "Forecast attached" });
  const result = f?.result;
  const fam = f ? CONVERSION_FAMILY_LABELS[f.family] : null;
  return (
    <Section
      title="Forecast"
      action={
        <Tooltip content={f ? "Recalculate with your current profile, content and campaign results. The old snapshot is kept." : "Calculate a forecast for this sponsor and attach it."}>
          <Button variant="ghost" size="sm" onClick={() => refresh.mutate(undefined)} loading={refresh.isPending}>
            {!refresh.isPending ? <RefreshCw aria-hidden /> : null}
            {f ? "Refresh" : "Attach"}
          </Button>
        </Tooltip>
      }
    >
      {!f || !result ? (
        <p className="text-small text-ink-2">No forecast attached. Attach one to see expected conversions and earnings for a single integration, and to offer it as a labeled estimate in drafts.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <ForecastStatusBadge status={f.status} />
            <EvidenceBadge evidence={result.weakestEvidence} short />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-micro text-ink-2">Expected {fam?.plural ?? "conversions"}</dt>
              <dd className="mt-0.5 text-title font-semibold text-ink">
                <ExpectedValue forecast={result} />
              </dd>
            </div>
            <div>
              <dt className="text-micro text-ink-2">Net earnings (est.)</dt>
              <dd className="mt-0.5 text-title font-semibold text-ink">
                <ExpectedValue forecast={result} field="earnings" />
              </dd>
            </div>
          </dl>
          <p className="tnum mt-3 text-micro text-ink-3">
            A labeled estimate for one integration, not a promise. Snapshot from {dateShort(f.createdAt)}.
          </p>
          <ButtonLink to={`/app/analyze/${opp.sponsorId}`} variant="link" size="sm" className="mt-2 text-small">
            <Scale aria-hidden /> See how it's calculated
          </ButtonLink>
        </>
      )}
    </Section>
  );
}

/* --------------------------- Follow-ups ---------------------------- */

function TasksSection({ detail }: { detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const patch = usePatchTask();
  const open = detail.tasks.filter((t) => t.status === "open");
  const closed = detail.tasks.filter((t) => t.status !== "open");
  const [adding, setAdding] = useState(false);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const dateId = useId();
  const noteId = useId();
  const today = localToday();
  const add = useOppMutation(() => api.post<{ id: string; dueDate: string }>(`/outreach/${opp.id}/follow-up`, { dueDate: due || undefined, note: note.trim() || undefined }), {
    success: (r) => `Follow-up scheduled for ${dateShort(r.dueDate)}`,
    onSuccess: () => {
      setAdding(false);
      setDue("");
      setNote("");
    },
  });
  return (
    <Section
      title="Follow-ups"
      action={
        !adding ? (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)} disabled={opp.optedOut}>
            <CalendarPlus aria-hidden /> Schedule
          </Button>
        ) : null
      }
    >
      {opp.optedOut ? <p className="mb-2 text-micro text-negative">Follow-ups are off because this brand opted out.</p> : null}
      {adding ? (
        <form
          className="mb-3 flex flex-col gap-3 rounded-input border border-line-soft bg-sunken/60 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(undefined);
          }}
        >
          <Field label="Due date" htmlFor={dateId} hint="Leave empty for 3 days from today.">
            <Input id={dateId} type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} className="tnum" />
          </Field>
          <Field label="Note" htmlFor={noteId}>
            <Input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Ask about Q1 budget" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={add.isPending}>
              Schedule
            </Button>
          </div>
        </form>
      ) : null}
      {open.length === 0 && !adding ? <p className="text-small text-ink-2">No open follow-ups. KYN suggests them automatically when you confirm a message as sent, up to two per conversation.</p> : null}
      <ul className="flex flex-col gap-1">
        {open.map((t) => {
          const overdue = t.dueDate < today;
          return (
            <li key={t.id} className="flex items-start gap-2 rounded-input py-1.5">
              <div className="min-w-0 flex-1">
                <p className="text-small text-ink">{taskKindLabel(t.kind)}</p>
                <p className={cn("tnum text-micro", overdue ? "font-medium text-caution" : "text-ink-2")}>
                  Due {dateShort(t.dueDate)}
                  {overdue ? " · overdue" : ""}
                </p>
                {t.note ? <p className="text-micro text-ink-3">{t.note}</p> : null}
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Mark ${taskKindLabel(t.kind).toLowerCase()} done`} onClick={() => patch.mutate({ id: t.id, status: "done" })}>
                <Check />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Skip ${taskKindLabel(t.kind).toLowerCase()}`} onClick={() => patch.mutate({ id: t.id, status: "skipped" })}>
                <SkipForward />
              </Button>
            </li>
          );
        })}
      </ul>
      {closed.length ? (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-micro text-ink-2 hover-fine:hover:text-ink">
            <span className="inline-flex items-center gap-1">
              <ChevronDown className="size-3.5 transition-transform duration-150 group-open:rotate-180" aria-hidden />
              {closed.length} completed or skipped
            </span>
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {closed.map((t) => (
              <li key={t.id} className="tnum text-micro text-ink-3">
                {taskKindLabel(t.kind)} · due {dateShort(t.dueDate)} · {t.status === "done" ? "done" : "skipped"}
                {t.completedAt ? ` ${dateShort(t.completedAt)}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Section>
  );
}

/* ------------------------------ Notes ------------------------------ */

function NotesSection({ detail }: { detail: OpportunityDetail }) {
  const [body, setBody] = useState("");
  const id = useId();
  const add = useOppMutation(() => api.post(`/outreach/${detail.opportunity.id}/notes`, { body: body.trim() }), { success: "Note added", onSuccess: () => setBody("") });
  return (
    <Section title="Notes">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) add.mutate(undefined);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor={id} className="sr-only">
          New note
        </label>
        <Textarea
          id={id}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          className="min-h-0"
          maxLength={5000}
          placeholder="Add a private note"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) {
              e.preventDefault();
              add.mutate(undefined);
            }
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-micro text-ink-3">Only you can see notes.</span>
          <Button type="submit" size="sm" variant="secondary" loading={add.isPending} disabled={!body.trim()}>
            Add note
          </Button>
        </div>
      </form>
      {detail.notes.length ? (
        <ul className="mt-3 flex flex-col divide-y divide-line-soft border-t border-line-soft">
          {detail.notes.map((n) => (
            <li key={n.id} className="py-2.5">
              <p className="text-small whitespace-pre-wrap text-ink">{n.body}</p>
              <p className="tnum mt-0.5 text-micro text-ink-3">{dateTime(n.createdAt)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

/* ---------------------------- Compliance --------------------------- */

function ComplianceSection({ guidance }: { guidance: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <C.Root open={open} onOpenChange={setOpen}>
        <C.Trigger className="flex w-full items-center gap-2.5 rounded-card px-4 py-3.5 text-left transition-colors hover-fine:hover:bg-[#fbfbfe]">
          <ShieldCheck className="size-4 shrink-0 text-positive" aria-hidden />
          <span className="flex-1 text-small font-semibold text-ink">Sending responsibly</span>
          <ChevronDown className={cn("size-4 text-ink-3 transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")} aria-hidden />
        </C.Trigger>
        <C.Content className="px-4 pb-4">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-small text-ink-2 marker:text-ink-3">
            {guidance.map((g) => (
              <li key={g}>{g}</li>
            ))}
            <li>When a sponsored video goes live, disclose the paid relationship clearly in the video and description (for example, under the FTC Endorsement Guides in the US).</li>
          </ul>
        </C.Content>
      </C.Root>
    </Card>
  );
}
