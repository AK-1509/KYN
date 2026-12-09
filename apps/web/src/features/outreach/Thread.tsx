import { gmailComposeLink, mailtoLink } from "@kyn/outreach";
import { TEMPLATE_LABELS } from "@kyn/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDownLeft, ArrowUpRight, CheckCheck, ExternalLink, Inbox, Mail, MessageSquareReply, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge, Card, CardHeader, Dialog, EmptyState, Field, Input, Notice, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort } from "@/lib/format";
import { dateTime, localToday, stageLabel, useOppMutation, type OpportunityDetail, type OutreachMessage } from "./data";
import { CopyButton } from "./parts";

const LONG = 700;

export function Thread({ detail }: { detail: OpportunityDetail }) {
  const { opportunity: opp, messages } = detail;
  const brand = detail.sponsor?.brandName ?? "the brand";
  const [replyOpen, setReplyOpen] = useState(false);
  const [confirming, setConfirming] = useState<OutreachMessage | null>(null);
  const reduce = useReducedMotion();

  return (
    <Card>
      <CardHeader
        title="Conversation"
        description={messages.length ? `${messages.length} message${messages.length === 1 ? "" : "s"} · newest at the bottom` : undefined}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setReplyOpen(true)}>
            <MessageSquareReply aria-hidden />
            Log a reply
          </Button>
        }
      />
      <div className="px-5 pb-5">
        {messages.length === 0 ? (
          <EmptyState
            className="py-10"
            icon={<Mail />}
            title="No messages yet"
            description={`Generate a first draft below. You'll review it, send it from your own email, then confirm it here so KYN can schedule follow-ups.`}
          />
        ) : (
          <ol className="relative flex flex-col gap-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-line-soft" aria-label="Messages">
            <AnimatePresence initial={false}>
              {messages.map((m) => (
                <motion.li key={m.id} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className="relative pl-11">
                  <span
                    className={cn("absolute top-1 left-0 grid size-8 place-items-center rounded-full border-2 border-surface", m.direction === "inbound" ? "bg-sky-soft text-[#2e5a85]" : m.status === "draft" ? "bg-sunken text-ink-3" : "bg-primary-soft text-primary")}
                    aria-hidden
                  >
                    {m.direction === "inbound" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </span>
                  <MessageItem detail={detail} message={m} brand={brand} onConfirm={() => setConfirming(m)} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}
      </div>
      <ConfirmSentDialog detail={detail} message={confirming} onClose={() => setConfirming(null)} />
      <LogReplyDialog open={replyOpen} onOpenChange={setReplyOpen} detail={detail} brand={brand} stageBefore={opp.stage} />
    </Card>
  );
}

function StatusBadge({ m }: { m: OutreachMessage }) {
  if (m.direction === "inbound") return <Badge tone="sky">Received</Badge>;
  if (m.status === "sent") return <Badge tone="positive">Sent</Badge>;
  return <Badge tone="caution">Draft · not sent</Badge>;
}

function MessageItem({ detail, message: m, brand, onConfirm }: { detail: OpportunityDetail; message: OutreachMessage; brand: string; onConfirm: () => void }) {
  const opp = detail.opportunity;
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [subject, setSubject] = useState(m.subject);
  const [body, setBody] = useState(m.body);
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const save = useOppMutation(() => api.patch(`/outreach/${opp.id}/messages/${m.id}`, { subject, body }), { success: "Draft updated", onSuccess: () => setEditing(false) });
  const isDraft = m.direction === "outbound" && m.status === "draft";
  const long = m.body.length > LONG && !expanded;
  const when = m.direction === "inbound" ? `Logged ${dateTime(m.sentAt ?? m.createdAt)}` : m.status === "sent" ? `Sent ${dateTime(m.sentAt)}` : `Drafted ${dateTime(m.createdAt)}`;

  return (
    <article className={cn("rounded-[10px] border p-4", m.direction === "inbound" ? "border-sky bg-sky-soft/40" : isDraft ? "border-dashed border-line bg-surface" : "border-line bg-surface")} aria-label={`${m.direction === "inbound" ? `Reply from ${brand}` : "Your message"}: ${m.subject || "no subject"}`}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-small font-semibold text-ink">{m.direction === "inbound" ? brand : "You"}</span>
        {m.kind ? <span className="text-micro text-ink-2">{TEMPLATE_LABELS[m.kind] ?? m.kind}</span> : null}
        <StatusBadge m={m} />
        <span className="tnum ml-auto text-micro text-ink-3">{when}</span>
      </header>
      {editing ? (
        <div className="mt-3 flex flex-col gap-3">
          <Field label="Subject" htmlFor={`s-${m.id}`}>
            <Input ref={subjectRef} id={`s-${m.id}`} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} />
          </Field>
          <Field label="Message" htmlFor={`b-${m.id}`}>
            <Textarea ref={bodyRef} id={`b-${m.id}`} value={body} onChange={(e) => setBody(e.target.value)} rows={12} maxLength={20000} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={subject} what="Subject" field={() => subjectRef.current} />
            <CopyButton text={body} what="Message" field={() => bodyRef.current} />
            <span className="flex-1" />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSubject(m.subject);
                setBody(m.body);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!subject.trim() || !body.trim()}>
              Save changes
            </Button>
          </div>
        </div>
      ) : (
        <>
          <h4 className="mt-2 text-body font-medium text-ink">{m.subject || <span className="text-ink-3">No subject</span>}</h4>
          <div className={cn("relative mt-1.5 text-small leading-relaxed whitespace-pre-wrap text-ink-2", long && "max-h-48 overflow-hidden")}>
            {m.body}
            {long ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-surface to-transparent" /> : null}
          </div>
          {m.body.length > LONG ? (
            <button type="button" onClick={() => setExpanded((x) => !x)} className="mt-1 text-micro font-medium text-primary hover-fine:hover:underline" aria-expanded={expanded}>
              {expanded ? "Show less" : "Show full message"}
            </button>
          ) : null}
        </>
      )}
      {isDraft && !editing ? (
        <div className="mt-4 border-t border-line-soft pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <a href={mailtoLink(opp.contactEmail, m.subject, m.body)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Mail aria-hidden />
              Open in email app
            </a>
            <a href={gmailComposeLink(opp.contactEmail, m.subject, m.body)} target="_blank" rel="noreferrer noopener" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ExternalLink aria-hidden />
              Open in Gmail
            </a>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <CopyButton text={m.subject} what="Subject" />
            <CopyButton text={m.body} what="Message" />
            <Button variant="soft" size="sm" className="sm:ml-auto" onClick={onConfirm} disabled={opp.optedOut}>
              <CheckCheck aria-hidden />I sent this
            </Button>
          </div>
          <p className="mt-2 text-micro text-ink-3">
            {opp.contactEmail ? `Addressed to ${opp.contactEmail}. ` : "No contact email on file, so the recipient is left blank. "}
            Opening your email app doesn't mark this as sent. After you send it, click “I sent this”.
          </p>
        </div>
      ) : null}
    </article>
  );
}

function ConfirmSentDialog({ detail, message, onClose }: { detail: OpportunityDetail; message: OutreachMessage | null; onClose: () => void }) {
  const today = localToday();
  const [date, setDate] = useState(today);
  const confirm = useOppMutation(
    (v: { messageId: string; date: string }) =>
      api.post<{ ok: true; stage: string; nextTask: { dueDate: string; kind: string } | null }>(`/outreach/${detail.opportunity.id}/confirm-sent`, {
        messageId: v.messageId,
        // Today: let the server stamp the time. Earlier dates: midday local time on that date.
        sentAt: v.date === today ? undefined : new Date(`${v.date}T12:00:00`).toISOString(),
      }),
    {
      success: (r) => (r.nextTask ? `Marked as sent. Follow-up suggested for ${dateShort(r.nextTask.dueDate)}.` : "Marked as sent"),
      description: undefined,
      onSuccess: () => onClose(),
    },
  );
  useEffect(() => {
    if (message) setDate(today);
  }, [message, today]);
  const isFollowUp = message?.kind === "follow_up_1" || message?.kind === "follow_up_2";
  return (
    <Dialog
      open={!!message}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Confirm you sent this message"
      description="Only confirm once the message has actually left your outbox. KYN never marks a message as sent on its own."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => message && confirm.mutate({ messageId: message.id, date })} loading={confirm.isPending} disabled={!date || date > today}>
            Confirm sent
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {message ? (
          <div className="rounded-input border border-line-soft bg-sunken px-3 py-2.5">
            <p className="truncate text-small font-medium text-ink">{message.subject || "No subject"}</p>
            <p className="mt-0.5 line-clamp-2 text-micro text-ink-2">{message.body}</p>
          </div>
        ) : null}
        <Field label="Date sent" htmlFor="sent-date" hint="Pick an earlier date if you sent it before today.">
          <Input id="sent-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="tnum w-48" />
        </Field>
        <Notice tone="primary">
          {detail.opportunity.followUpsSent >= 2 && isFollowUp
            ? "This is your second follow-up. KYN won't suggest another one; it's usually best to stop here if there's no reply."
            : isFollowUp
              ? "KYN will suggest one more follow-up 7 business days after this one, unless they reply first."
              : "KYN will suggest a first follow-up 5 business days after this date, unless they reply first. The stage moves to Contacted."}
        </Notice>
      </div>
    </Dialog>
  );
}

function LogReplyDialog({ open, onOpenChange, detail, brand, stageBefore }: { open: boolean; onOpenChange: (o: boolean) => void; detail: OpportunityDetail; brand: string; stageBefore: string }) {
  const last = [...detail.messages].reverse().find((m) => m.direction === "outbound");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  useEffect(() => {
    if (open) setSubject(last?.subject ? `Re: ${last.subject.replace(/^re:\s*/i, "")}` : "");
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const moves = ["contacted", "follow_up_due", "ready_to_contact"].includes(stageBefore);
  const openTasks = detail.tasks.filter((t) => t.status === "open").length;
  const log = useOppMutation(() => api.post(`/outreach/${detail.opportunity.id}/messages`, { direction: "inbound", subject: subject.trim(), body: body.trim(), channel: "email" }), {
    success: "Reply logged",
    description: [openTasks ? "Open follow-ups were stopped." : null, moves ? `Stage moved from ${stageLabel(stageBefore)} to In discussion.` : null].filter(Boolean).join(" ") || undefined,
    onSuccess: () => {
      setBody("");
      setSubject("");
      onOpenChange(false);
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Log a reply from ${brand}`}
      description="Paste what they sent so the whole conversation lives in one place."
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => log.mutate(undefined)} loading={log.isPending} disabled={!body.trim()}>
            <Inbox aria-hidden />
            Log reply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Subject" htmlFor="reply-subject">
          <Input id="reply-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} />
        </Field>
        <Field label="Their message" htmlFor="reply-body">
          <Textarea id="reply-body" value={body} onChange={(e) => setBody(e.target.value)} rows={8} maxLength={20000} placeholder="Paste the reply here" />
        </Field>
        <Notice tone="neutral">
          Logging a reply stops any open follow-ups for {brand}
          {moves ? ` and moves the opportunity from ${stageLabel(stageBefore)} to In discussion` : ""}. You won't be reminded to chase someone who already answered.
        </Notice>
      </div>
    </Dialog>
  );
}
