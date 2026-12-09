import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { PIPELINE_STAGES, PIPELINE_STAGE_LABELS, type PipelineStage } from "@kyn/shared";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { CalendarClock, GripVertical, Lock } from "lucide-react";
import { memo, useEffect, useMemo, useState, type KeyboardEventHandler, type MouseEventHandler, type ReactNode, type TouchEventHandler } from "react";
import { Link } from "react-router";
import { FictionalBadge } from "@/components/kyn";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { dateShort, relativeDays } from "@/lib/format";
import { stageLabel, type OpportunityListItem } from "./data";
import { ContactLine, ForecastLine, STAGE_DOT, StageSelect, securedTermsText } from "./parts";

const EASE = [0.23, 1, 0.32, 1] as const;

/** Arrow keys jump the dragged card between stage columns instead of nudging it by pixels. */
const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  const { active, collisionRect, droppableRects, droppableContainers, over } = context;
  if (![KeyboardCode.Left, KeyboardCode.Right, KeyboardCode.Up, KeyboardCode.Down].includes(event.code as KeyboardCode)) return undefined;
  event.preventDefault();
  if (!active || !collisionRect) return undefined;
  if (event.code === KeyboardCode.Up || event.code === KeyboardCode.Down) return undefined;
  const columns = droppableContainers
    .getEnabled()
    .map((c) => ({ id: c.id, rect: droppableRects.get(c.id) }))
    .filter((c): c is { id: typeof c.id; rect: NonNullable<typeof c.rect> } => !!c.rect)
    .sort((a, b) => a.rect.left - b.rect.left);
  const fromId = over?.id ?? (active.data.current as { stage?: string } | undefined)?.stage;
  const idx = columns.findIndex((c) => c.id === fromId);
  const next = columns[idx + (event.code === KeyboardCode.Right ? 1 : -1)];
  if (!next) return undefined;
  document.querySelector(`[data-stage-column="${String(next.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  return { x: next.rect.left + 8, y: next.rect.top + 8 };
};

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export function OutreachBoard({ items, fictional, onMove }: { items: OpportunityListItem[]; fictional: Set<string>; onMove: (o: OpportunityListItem, stage: PipelineStage) => void }) {
  const reduce = useReducedMotion();
  const [activeId, setActiveId] = useState<string | null>(null);
  // Cards moved by drag land in place; only menu-driven moves animate across columns.
  const [landed, setLanded] = useState<string | null>(null);
  useEffect(() => {
    if (!landed) return;
    const t = window.setTimeout(() => setLanded(null), 400);
    return () => window.clearTimeout(t);
  }, [landed]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates }),
  );
  const byStage = useMemo(() => {
    const m = new Map<PipelineStage, OpportunityListItem[]>();
    for (const s of PIPELINE_STAGES) m.set(s, []);
    for (const o of items) m.get(o.stage)?.push(o);
    return m;
  }, [items]);
  const active = activeId ? items.find((o) => o.id === activeId) ?? null : null;
  const name = (id: string | number) => items.find((o) => o.id === id)?.brandName ?? "Opportunity";
  const col = (id: string | number | undefined | null) => (id ? stageLabel(String(id)) : "no stage");

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `Picked up ${name(a.id)}. Use the left and right arrow keys to move between stages, space to drop, escape to cancel.`,
    onDragOver: ({ active: a, over }) => (over ? `${name(a.id)} is over ${col(over.id)}.` : `${name(a.id)} is not over a stage.`),
    onDragEnd: ({ active: a, over }) => (over ? `${name(a.id)} moved to ${col(over.id)}.` : `${name(a.id)} was dropped back where it started.`),
    onDragCancel: ({ active: a }) => `Moving ${name(a.id)} was cancelled.`,
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const opp = items.find((o) => o.id === e.active.id);
    const to = e.over?.id as PipelineStage | undefined;
    if (!opp || !to || to === opp.stage) return;
    setLanded(opp.id);
    onMove(opp, to);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{ announcements, screenReaderInstructions: { draggable: "To move this opportunity, press space or enter, use the left and right arrow keys to choose a stage, then press space or enter again. Press escape to cancel. You can also use the stage menu on the card." } }}
    >
      <LayoutGroup id="outreach-board">
        <div className="-mx-4 overflow-x-auto px-4 pb-3 md:-mx-0 md:px-0" role="region" aria-label="Pipeline board" tabIndex={-1}>
          <div className="flex min-w-max gap-3">
            {PIPELINE_STAGES.map((stage) => (
              <Column key={stage} stage={stage} items={byStage.get(stage) ?? []} fictional={fictional} activeId={activeId} landed={landed} reduce={!!reduce} onMove={onMove} />
            ))}
          </div>
        </div>
      </LayoutGroup>
      <DragOverlay dropAnimation={null}>{active ? <CardBody opp={active} fictional={fictional.has(active.sponsorId)} overlay onMove={() => undefined} /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ stage, items, fictional, activeId, landed, reduce, onMove }: { stage: PipelineStage; items: OpportunityListItem[]; fictional: Set<string>; activeId: string | null; landed: string | null; reduce: boolean; onMove: (o: OpportunityListItem, s: PipelineStage) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const headingId = `col-${stage}`;
  return (
    <section data-stage-column={stage} aria-labelledby={headingId} className="flex w-[272px] shrink-0 flex-col">
      <header className="flex h-9 items-center gap-2 px-1">
        <span className={cn("size-2 shrink-0 rounded-full", STAGE_DOT[stage])} aria-hidden />
        <h3 id={headingId} className="truncate text-small font-semibold text-ink">
          {PIPELINE_STAGE_LABELS[stage]}
        </h3>
        <span className="tnum ml-auto rounded-full bg-sunken px-1.5 text-micro font-medium text-ink-2" aria-label={`${items.length} opportunities`}>
          {items.length}
        </span>
      </header>
      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-[140px] flex-1 flex-col gap-2 rounded-card border border-dashed p-2 transition-[background-color,border-color] duration-150",
          isOver ? "border-primary/50 bg-primary-soft/70" : "border-transparent bg-sunken/70",
        )}
      >
        {items.map((o) => (
          <DraggableCard key={o.id} opp={o} fictional={fictional.has(o.sponsorId)} dragging={activeId === o.id} animate={!reduce && landed !== o.id} onMove={onMove} />
        ))}
        {items.length === 0 ? <p className="px-2 py-6 text-center text-micro text-ink-3">{isOver ? `Drop to move to ${PIPELINE_STAGE_LABELS[stage]}` : "No opportunities"}</p> : null}
      </div>
    </section>
  );
}

const DraggableCard = memo(function DraggableCard({ opp, fictional, dragging, animate, onMove }: { opp: OpportunityListItem; fictional: boolean; dragging: boolean; animate: boolean; onMove: (o: OpportunityListItem, s: PipelineStage) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({ id: opp.id, data: { stage: opp.stage } });
  return (
    <motion.div
      ref={setNodeRef}
      layoutId={animate ? opp.id : undefined}
      layout={animate ? "position" : false}
      transition={{ duration: 0.22, ease: EASE }}
      onMouseDown={listeners?.onMouseDown as MouseEventHandler<HTMLDivElement> | undefined}
      onTouchStart={listeners?.onTouchStart as TouchEventHandler<HTMLDivElement> | undefined}
      className={cn("touch-manipulation", dragging && "opacity-40")}
    >
      <CardBody
        opp={opp}
        fictional={fictional}
        onMove={(s) => onMove(opp, s)}
        handle={
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            onKeyDown={listeners?.onKeyDown as KeyboardEventHandler<HTMLButtonElement> | undefined}
            aria-label={`Move ${opp.brandName}. Currently ${stageLabel(opp.stage)}.`}
            className="-mr-1 -ml-1 grid size-6 shrink-0 cursor-grab place-items-center rounded-md text-ink-3 transition-colors hover-fine:hover:bg-sunken hover-fine:hover:text-ink focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        }
      />
    </motion.div>
  );
});

function CardBody({ opp, fictional, overlay = false, handle, onMove }: { opp: OpportunityListItem; fictional: boolean; overlay?: boolean; handle?: ReactNode; onMove: (s: PipelineStage) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const due = opp.nextTask?.dueDate;
  const overdue = !!due && due < today;
  const secured = securedTermsText(opp, opp.agreedCurrency ?? opp.forecast?.currency);
  return (
    <article className={cn("rounded-[10px] border border-line bg-surface p-3 shadow-card", overlay && "scale-[1.02] cursor-grabbing shadow-raised")}>
      <div className="flex items-start gap-2">
        {handle ?? (
          <span className="-mr-1 -ml-1 grid size-6 shrink-0 place-items-center text-ink-3" aria-hidden>
            <GripVertical className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link to={`/app/outreach/${opp.id}`} className="truncate text-body font-semibold text-ink hover-fine:hover:text-primary" onMouseDown={(e) => e.stopPropagation()} draggable={false}>
              {opp.brandName}
            </Link>
            {opp.optedOut ? (
              <Badge tone="negative" className="h-5 px-1.5">
                <Lock aria-hidden />
                Opted out
              </Badge>
            ) : null}
          </div>
          {fictional ? <FictionalBadge className="mt-1" /> : null}
        </div>
      </div>
      <div className="mt-2.5 flex flex-col gap-2">
        <ContactLine opp={opp} compact />
        {due ? (
          <p className={cn("tnum flex items-center gap-1.5 text-micro", overdue ? "font-medium text-caution" : "text-ink-2")}>
            <CalendarClock className="size-3.5 shrink-0" aria-hidden />
            Follow-up {overdue ? "overdue" : "due"} {dateShort(due)} ({relativeDays(due + "T12:00:00Z")})
          </p>
        ) : null}
        <ForecastLine forecast={opp.forecast} />
        {secured ? (
          <p className="tnum text-micro text-positive">
            <span className="font-medium">Secured</span> · {secured}
          </p>
        ) : null}
      </div>
      <div className="mt-3 border-t border-line-soft pt-2.5">
        <StageSelect value={opp.stage} onChange={onMove} label={`Stage for ${opp.brandName}`} disabled={overlay} className="w-full" />
      </div>
    </article>
  );
}
