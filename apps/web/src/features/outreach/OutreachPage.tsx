import type { PipelineStage } from "@kyn/shared";
import { Columns3, List, Plus, Search, Send } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, Tabs, TabsContent, TabsList } from "@/components/ui/primitives";
import { Term } from "@/components/kyn";
import { useActiveCreator } from "@/hooks/queries";
import { money } from "@/lib/format";
import { OutreachBoard } from "./Board";
import { ACTIVE_STAGES, SECURED_STAGES, useFictionalSponsorIds, useMoveStage, useOpportunities, useOutreachTasks, type OpportunityListItem } from "./data";
import { FollowUpsPanel } from "./FollowUpsPanel";
import { NewOpportunityDialog } from "./NewOpportunityDialog";
import { OpportunityTable } from "./OpportunityTable";

export default function OutreachPage() {
  const { creator } = useActiveCreator();
  const opps = useOpportunities(creator?.id);
  const tasks = useOutreachTasks();
  const fictional = useFictionalSponsorIds();
  const move = useMoveStage(creator?.id);
  // The board needs width; phones start on the list (either can be chosen).
  const [view, setView] = useState(() => (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? "list" : "board"));
  const [newOpen, setNewOpen] = useState(false);
  const [filter, setFilter] = useState("");

  const all = useMemo(() => opps.data?.opportunities ?? [], [opps.data]);
  const items = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? all.filter((o) => o.brandName.toLowerCase().includes(f) || (o.contactEmail ?? "").toLowerCase().includes(f)) : all;
  }, [all, filter]);

  // The tasks endpoint covers every creator profile; keep only this creator's.
  const oppIds = useMemo(() => new Set(all.map((o) => o.id)), [all]);
  const myTasks = useMemo(() => (tasks.data?.tasks ?? []).filter((t) => oppIds.has(t.opportunityId)), [tasks.data, oppIds]);
  const today = tasks.data?.today ?? new Date().toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const active = all.filter((o) => ACTIVE_STAGES.includes(o.stage)).length;
    const secured = all.filter((o) => SECURED_STAGES.includes(o.stage));
    const currencies = new Set(secured.map((o) => o.forecast?.currency ?? "USD"));
    const feeTotal = secured.reduce((sum, o) => sum + (o.agreedGuaranteedFeeMinor ?? 0), 0);
    return { open: all.filter((o) => o.stage !== "declined_closed" && o.stage !== "completed").length, active, secured: secured.length, feeTotal, feeCurrency: currencies.size === 1 ? [...currencies][0]! : null };
  }, [all]);
  const dueCount = myTasks.filter((t) => t.dueDate <= today).length;

  const onMove = (o: OpportunityListItem, stage: PipelineStage) => {
    if (o.stage === stage) return;
    move.mutate({ id: o.id, stage, brandName: o.brandName });
  };

  return (
    <div>
      <PageHeader
        title="Outreach"
        description="Track every sponsor conversation from first message to signed deal. Drafts are yours to edit and send; KYN only records a message as sent when you confirm it."
        actions={
          <Button onClick={() => setNewOpen(true)} disabled={!creator}>
            <Plus aria-hidden />
            New opportunity
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line-soft shadow-card md:grid-cols-4">
        <Stat label="Open opportunities" value={opps.isLoading ? null : String(stats.open)} />
        <Stat label="In conversation" value={opps.isLoading ? null : String(stats.active)} sub="Contacted, following up, discussing or negotiating" />
        <Stat label="Follow-ups due" value={tasks.isLoading || opps.isLoading ? null : String(dueCount)} sub={dueCount ? "Overdue or due today" : "Nothing due today"} tone={dueCount ? "text-caution" : undefined} />
        <Stat
          label={<Term help="Guaranteed fees you've recorded as agreed on secured, active or completed deals. Forecasts are never added into this number.">Secured fees</Term>}
          value={opps.isLoading ? null : stats.feeCurrency ? money(stats.feeTotal, stats.feeCurrency) : "Mixed currencies"}
          sub={`${stats.secured} secured deal${stats.secured === 1 ? "" : "s"}`}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 xl:order-1">
          <Tabs value={view} onValueChange={setView}>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <TabsList
                tabs={[
                  { value: "board", label: (<><Columns3 className="size-4" aria-hidden /> Board</>) },
                  { value: "list", label: (<><List className="size-4" aria-hidden /> List</>) },
                ]}
              />
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by brand or email" aria-label="Filter opportunities" className="h-8 pl-9 text-small" />
              </div>
            </div>
            {opps.error ? (
              <ErrorState error={opps.error} onRetry={() => opps.refetch()} />
            ) : opps.isLoading || !creator ? (
              <BoardSkeleton />
            ) : all.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Send />}
                  title="No sponsor conversations yet"
                  description="Start one from a sponsor on your hitlist, or add any sponsor from the catalog. Each opportunity keeps its contact pathway, messages, follow-ups and agreed terms together."
                  action={
                    <>
                      <Button onClick={() => setNewOpen(true)}>
                        <Plus aria-hidden /> New opportunity
                      </Button>
                      <ButtonLink to="/app/hitlist" variant="secondary">
                        Open hitlist
                      </ButtonLink>
                    </>
                  }
                />
              </Card>
            ) : items.length === 0 ? (
              <Card>
                <EmptyState title="No matches" description={`No opportunity matches “${filter}”.`} action={<Button variant="secondary" onClick={() => setFilter("")}>Clear filter</Button>} />
              </Card>
            ) : (
              <>
                <TabsContent value="board" className="focus-visible:outline-none">
                  <p className="sr-only">Drag a card between stage columns, or use the stage menu on each card.</p>
                  <OutreachBoard items={items} fictional={fictional} onMove={onMove} />
                </TabsContent>
                <TabsContent value="list" className="focus-visible:outline-none">
                  <OpportunityTable items={items} fictional={fictional} onMove={onMove} />
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
        <aside className="xl:order-2" aria-label="Follow-ups">
          <div className="xl:sticky xl:top-24">
            <FollowUpsPanel tasks={myTasks} today={today} isLoading={tasks.isLoading} error={tasks.error} onRetry={() => tasks.refetch()} />
          </div>
        </aside>
      </div>

      {creator ? <NewOpportunityDialog open={newOpen} onOpenChange={setNewOpen} creatorId={creator.id} existingSponsorIds={new Set(all.map((o) => o.sponsorId))} /> : null}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: ReactNode; value: string | null; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3.5 md:px-5">
      <div className="truncate text-micro text-ink-2">{label}</div>
      {value === null ? <Skeleton className="mt-1.5 h-7 w-16" /> : <div className={cn("tnum mt-0.5 truncate text-[22px] leading-8 font-semibold", tone ?? "text-ink")}>{value}</div>}
      {sub ? <div className="mt-0.5 truncate text-micro text-ink-3">{sub}</div> : null}
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden" aria-busy aria-label="Loading pipeline">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex w-[272px] shrink-0 flex-col gap-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ))}
    </div>
  );
}
