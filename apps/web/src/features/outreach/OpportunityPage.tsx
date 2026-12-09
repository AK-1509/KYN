import { useMutation } from "@tanstack/react-query";
import { INDUSTRY_LABELS, verticalLabel, type Industry, type PipelineStage } from "@kyn/shared";
import { ArrowLeft, BarChart3, CheckCircle2, CircleAlert, Rocket, XCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { FictionalBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, ErrorState, Field, NativeSelect, Notice, Skeleton, Textarea } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api, ApiError } from "@/lib/api";
import { dateShort } from "@/lib/format";
import { Composer } from "./Composer";
import { CLOSE_REASONS, closeReasonLabel, stageLabel, useOpportunity, useOppMutation, type CloseReason, type OpportunityDetail } from "./data";
import { DetailsPanel } from "./DetailsPanel";
import { StageBadge, StageSelect } from "./parts";
import { Thread } from "./Thread";

export default function OpportunityPage() {
  const { id } = useParams();
  const q = useOpportunity(id);

  if (q.error) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        {notFound ? (
          <Notice tone="caution" icon={<CircleAlert />}>
            This opportunity doesn't exist or was removed. <Link to="/app/outreach" className="font-medium underline">Back to Outreach</Link>
          </Notice>
        ) : (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        )}
      </div>
    );
  }
  if (q.isLoading || !q.data) return <DetailSkeleton />;
  return <Opportunity detail={q.data} />;
}

function BackLink() {
  return (
    <Link to="/app/outreach" className="inline-flex items-center gap-1.5 text-small font-medium text-ink-2 hover-fine:hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      Outreach
    </Link>
  );
}

function Opportunity({ detail }: { detail: OpportunityDetail }) {
  const opp = detail.opportunity;
  const sponsor = detail.sponsor;
  const brand = sponsor?.brandName ?? "Sponsor";
  const [closeOpen, setCloseOpen] = useState(false);
  const navigate = useNavigate();
  const invalidate = useInvalidate();

  const setStage = useOppMutation((stage: PipelineStage) => api.patch(`/outreach/opportunities/${opp.id}`, { stage }), {
    success: (_r, s) => `Moved to ${stageLabel(s)}`,
    description: undefined,
  });

  const convert = useMutation({
    mutationFn: () => api.post<{ id: string }>("/campaigns", { opportunityId: opp.id, sponsorId: opp.sponsorId }),
    onSuccess: (r) => {
      void invalidate("outreach");
      void invalidate("campaigns");
      void invalidate("overview");
      toast.success(`Campaign created for ${brand}`, { description: "Your agreed terms and an original forecast snapshot were carried over." });
      navigate(`/app/campaigns/${r.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const industry = sponsor?.industry ? INDUSTRY_LABELS[sponsor.industry as Industry] ?? sponsor.industry : null;
  const verticals = (sponsor?.productVerticals ?? []).slice(0, 3).map(verticalLabel);
  const meta = [industry, verticals.join(", ") || null].filter(Boolean).join(" · ");

  return (
    <div>
      <div className="mb-4">
        <BackLink />
      </div>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-display font-semibold text-ink">{brand}</h1>
            {sponsor?.isFictional ? <FictionalBadge /> : null}
            <StageBadge stage={opp.stage} />
          </div>
          {meta ? <p className="mt-1 text-body text-ink-2">{meta}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-ink-2">
            <span className="flex items-center gap-2">
              Stage
              <StageSelect value={opp.stage} onChange={(s) => s !== opp.stage && setStage.mutate(s)} label={`Stage for ${brand}`} disabled={setStage.isPending} className="w-44" />
            </span>
            <span className="tnum">Last contacted {opp.lastContactedAt ? dateShort(opp.lastContactedAt) : "never"}</span>
            <span className="tnum">
              {opp.followUpsSent} of 2 follow-ups sent
            </span>
            {sponsor ? (
              <Link to={`/app/discover/${sponsor.id}`} className="font-medium text-primary hover-fine:hover:underline">
                Sponsor profile
              </Link>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {detail.campaignId ? (
            <ButtonLink to={`/app/campaigns/${detail.campaignId}`} variant="secondary">
              <BarChart3 aria-hidden /> View campaign
            </ButtonLink>
          ) : opp.stage === "secured" ? (
            <Button onClick={() => convert.mutate()} loading={convert.isPending}>
              <Rocket aria-hidden /> Convert to campaign
            </Button>
          ) : null}
          {opp.stage !== "declined_closed" ? (
            <Button variant="secondary" onClick={() => setCloseOpen(true)}>
              <XCircle aria-hidden /> Close
            </Button>
          ) : null}
        </div>
      </div>

      {opp.stage === "declined_closed" ? (
        <Notice tone={opp.optedOut ? "negative" : "neutral"} className="mb-4" icon={<XCircle />}>
          Closed{opp.closedReason ? `: ${closeReasonLabel(opp.closedReason).toLowerCase()}` : ""}.{" "}
          {opp.optedOut ? "This brand asked not to be contacted, so outbound messages are blocked." : "Change the stage to reopen it."}
        </Notice>
      ) : opp.optedOut ? (
        <Notice tone="negative" className="mb-4" icon={<CircleAlert />}>
          This brand asked not to be contacted. Outbound drafts and follow-ups are blocked.
        </Notice>
      ) : null}
      <SecuredNotice show={opp.stage === "secured" && !detail.campaignId} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Thread detail={detail} />
          <Composer detail={detail} />
        </div>
        <aside aria-label="Opportunity details" className="min-w-0">
          <DetailsPanel detail={detail} />
        </aside>
      </div>

      <CloseDialog open={closeOpen} onOpenChange={setCloseOpen} detail={detail} />
    </div>
  );
}

function CloseDialog({ open, onOpenChange, detail }: { open: boolean; onOpenChange: (o: boolean) => void; detail: OpportunityDetail }) {
  const [reason, setReason] = useState<CloseReason>("no_response");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (open) {
      setReason("no_response");
      setNote("");
    }
  }, [open]);
  const close = useOppMutation(() => api.post(`/outreach/${detail.opportunity.id}/close`, { reason, note: note.trim() || undefined }), {
    success: "Opportunity closed",
    onSuccess: () => onOpenChange(false),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Close ${detail.sponsor?.brandName ?? "opportunity"}`}
      description="Closing moves it to Declined or closed and stops any open follow-ups. Your messages and notes are kept."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={reason === "opted_out" ? "danger" : "primary"} onClick={() => close.mutate(undefined)} loading={close.isPending}>
            Close opportunity
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Reason" htmlFor="close-reason">
          <NativeSelect id="close-reason" value={reason} onChange={(e) => setReason(e.target.value as CloseReason)}>
            {CLOSE_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Note (optional)" htmlFor="close-note">
          <Textarea id="close-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="min-h-0" maxLength={1000} />
        </Field>
        {reason === "opted_out" ? (
          <Notice tone="caution" icon={<CircleAlert />}>
            KYN will block new outbound drafts, sent confirmations and follow-ups for this brand. Honoring opt-outs right away is required by commercial email laws such as CAN-SPAM.
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-label="Loading opportunity">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-56" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-40" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  );
}

const MotionCheck = motion.create(CheckCircle2);
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * A rare milestone, so it earns a small moment: the notice rises in and the check lands with a slight
 * bounce. `initial={false}` keeps it still when the page loads already secured.
 */
function SecuredNotice({ show }: { show: boolean }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.div
          key="secured"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
          transition={{ duration: reduce ? 0.15 : 0.24, ease: EASE_OUT }}
          className="mb-4"
        >
          <Notice
            tone="positive"
            icon={
              <MotionCheck
                aria-hidden
                initial={reduce ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", duration: 0.45, bounce: 0.25, delay: 0.06 }}
              />
            }
          >
            Deal secured. Convert it to a campaign to track results against an original forecast that uses your agreed terms.
          </Notice>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
