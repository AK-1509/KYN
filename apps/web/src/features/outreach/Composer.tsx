import { checkMessage } from "@kyn/outreach";
import { TEMPLATE_KINDS, TEMPLATE_LABELS, type TemplateKind } from "@kyn/shared";
import { AlertTriangle, CircleAlert, Info, PenLine, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Field, Input, NativeSelect, Notice, Switch, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useOppMutation, type DraftResponse, type OpportunityDetail } from "./data";
import { CopyButton } from "./parts";

function suggestKind(d: OpportunityDetail): TemplateKind {
  const o = d.opportunity;
  const sentOut = d.messages.filter((m) => m.direction === "outbound" && m.status === "sent").length;
  const replied = d.messages.some((m) => m.direction === "inbound");
  if (o.stage === "negotiating") return "negotiation_response";
  if (o.stage === "completed" || o.stage === "campaign_active") return "partnership_renewal";
  if (replied) return "sponsorship_proposal";
  if (sentOut === 0) return "initial_inquiry";
  return o.followUpsSent === 0 ? "follow_up_1" : "follow_up_2";
}

type Draft = { kind: TemplateKind | null; subject: string; body: string; warnings: string[] };

export function Composer({ detail }: { detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const [kind, setKind] = useState<TemplateKind>(() => suggestKind(detail));
  const [includeProjections, setIncludeProjections] = useState(false);
  const [conceptNote, setConceptNote] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const ids = { kind: useId(), note: useId(), subject: useId(), body: useId(), proj: useId() };

  // Keep the suggestion in step with the conversation until the creator picks a template themselves.
  const [kindTouched, setKindTouched] = useState(false);
  const suggested = suggestKind(detail);
  useEffect(() => {
    if (!kindTouched) setKind(suggested);
  }, [suggested, kindTouched]);

  const forecastUsable = !!detail.forecast && detail.forecast.status !== "needs_more_data" && detail.forecast.expectedApproved != null;

  const generate = useOppMutation((v: { kind: TemplateKind; includeProjections: boolean; conceptNote?: string }) => api.post<DraftResponse>(`/outreach/${opp.id}/generate-draft`, v), {
    onSuccess: (r, v) => setDraft({ kind: v.kind, subject: r.draft.subject, body: r.draft.body, warnings: r.draft.warnings }),
  });
  const save = useOppMutation(
    (d: Draft) => api.post<{ id: string }>(`/outreach/${opp.id}/messages`, { direction: "outbound", kind: d.kind, subject: d.subject.trim(), body: d.body, channel: "email" }),
    { success: "Draft saved to the conversation", description: "Open it in your email app, send it, then confirm it's sent.", onSuccess: () => setDraft(null) },
  );

  // Live compliance check mirrors the server's check so edits update the guidance as you type.
  const hasPriorOutbound = detail.messages.some((m) => m.direction === "outbound");
  const issues = useMemo(
    () => (draft ? checkMessage({ subject: draft.subject, body: draft.body, isReply: hasPriorOutbound && draft.kind !== "initial_inquiry", optedOut: opp.optedOut, followUpsSent: opp.followUpsSent }) : []),
    [draft, hasPriorOutbound, opp.optedOut, opp.followUpsSent],
  );

  if (opp.optedOut)
    return (
      <Card className="p-5">
        <Notice tone="negative" icon={<CircleAlert />}>
          {detail.sponsor?.brandName ?? "This brand"} asked not to be contacted. KYN won't create new outbound drafts for this opportunity. You can still log replies and notes.
        </Notice>
      </Card>
    );

  return (
    <Card>
      <CardHeader title="Write a message" description="Start from a template built from your channel data, or write your own. Nothing is sent from KYN." />
      <div className="flex flex-col gap-4 px-5 pb-5">
        {!draft ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Template" htmlFor={ids.kind} hint={kind === suggested ? "Suggested for where this conversation is." : undefined}>
                <NativeSelect
                  id={ids.kind}
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as TemplateKind);
                    setKindTouched(true);
                  }}
                >
                  {TEMPLATE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {TEMPLATE_LABELS[k]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className="text-small font-medium text-ink" id={`${ids.proj}-label`}>
                  Projections
                </span>
                <label htmlFor={ids.proj} className="flex h-9 items-center gap-2.5">
                  <Switch id={ids.proj} checked={includeProjections && forecastUsable} onCheckedChange={setIncludeProjections} ariaLabel="Include my forecast as a labeled estimate" />
                  <span className={forecastUsable ? "text-small text-ink" : "text-small text-ink-3"}>Include my forecast</span>
                </label>
                <p className="text-micro text-ink-2">
                  {forecastUsable
                    ? "Adds one sentence with your forecast, worded as your own estimate and “not a guarantee”. It is never presented as past results."
                    : detail.forecast
                      ? "Your forecast for this sponsor needs more data, so there's nothing to include yet."
                      : "Attach a forecast in the details panel to make this available."}
                </p>
              </div>
            </div>
            <Field label="Concept note (optional)" htmlFor={ids.note} hint="A sentence or two about the video idea or angle. It's added to the draft as written.">
              <Textarea id={ids.note} value={conceptNote} onChange={(e) => setConceptNote(e.target.value)} maxLength={1000} rows={3} className="min-h-0" placeholder="e.g. A 60-second integration in my home-gym tour, showing the product in a real routine" />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => generate.mutate({ kind, includeProjections: includeProjections && forecastUsable, conceptNote: conceptNote.trim() || undefined })} loading={generate.isPending}>
                <Wand2 aria-hidden />
                Generate draft
              </Button>
              <Button variant="ghost" onClick={() => setDraft({ kind: null, subject: "", body: "", warnings: [] })}>
                <PenLine aria-hidden />
                Write from scratch
              </Button>
            </div>
          </>
        ) : (
          <>
            {draft.kind ? (
              <p className="flex items-center gap-1.5 text-micro text-ink-2">
                <Sparkles className="size-3.5 text-primary" aria-hidden />
                {TEMPLATE_LABELS[draft.kind]} draft. Edit anything before saving. Bracketed prompts mark facts KYN doesn't have.
              </p>
            ) : null}
            <Field label="Subject" htmlFor={ids.subject}>
              <Input ref={subjectRef} id={ids.subject} value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} maxLength={300} autoFocus={!draft.kind} />
            </Field>
            <Field label="Message" htmlFor={ids.body}>
              <Textarea ref={bodyRef} id={ids.body} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={14} maxLength={20000} />
            </Field>
            {draft.warnings.length || issues.length ? (
              <div className="flex flex-col gap-2" aria-live="polite">
                {issues.map((i) => (
                  <Notice key={i.message} tone={i.level === "error" ? "negative" : "caution"} icon={i.level === "error" ? <CircleAlert /> : <AlertTriangle />}>
                    {i.message}
                  </Notice>
                ))}
                {draft.warnings.map((w) => (
                  <Notice key={w} tone="neutral" icon={<Info />}>
                    {w}
                  </Notice>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={draft.subject} what="Subject" field={() => subjectRef.current} />
              <CopyButton text={draft.body} what="Message" field={() => bodyRef.current} />
              <span className="flex-1" />
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Discard
              </Button>
              {draft.kind ? (
                <Button variant="secondary" onClick={() => generate.mutate({ kind: draft.kind!, includeProjections: includeProjections && forecastUsable, conceptNote: conceptNote.trim() || undefined })} loading={generate.isPending}>
                  Regenerate
                </Button>
              ) : null}
              <Button onClick={() => save.mutate(draft)} loading={save.isPending} disabled={!draft.subject.trim() || !draft.body.trim()}>
                Save draft
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
