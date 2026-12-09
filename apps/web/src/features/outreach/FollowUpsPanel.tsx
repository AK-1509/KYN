import { taskBucket } from "@kyn/outreach";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, CheckCircle2, SkipForward } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, ErrorState, Skeleton, Tooltip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { dateShort, relativeDays } from "@/lib/format";
import { taskKindLabel, usePatchTask, type TaskWithContext } from "./data";

const GROUPS = [
  { key: "overdue", label: "Overdue", tone: "text-caution" },
  { key: "today", label: "Due today", tone: "text-primary" },
  { key: "upcoming", label: "Upcoming", tone: "text-ink-2" },
] as const;

export function FollowUpsPanel({ tasks, today, isLoading, error, onRetry }: { tasks: TaskWithContext[]; today: string; isLoading: boolean; error: unknown; onRetry: () => void }) {
  const patch = usePatchTask();
  const reduce = useReducedMotion();
  const grouped = GROUPS.map((g) => ({ ...g, items: tasks.filter((t) => taskBucket(t.dueDate, today) === g.key) }));
  const dueNow = grouped[0]!.items.length + grouped[1]!.items.length;

  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5">
        <div>
          <h2 className="text-lead font-semibold text-ink">Follow-ups</h2>
          <p className="text-micro text-ink-2">{isLoading ? "Loading…" : dueNow ? `${dueNow} need attention` : tasks.length ? "Nothing due today" : "No open follow-ups"}</p>
        </div>
      </div>
      {error ? (
        <div className="p-4">
          <ErrorState error={error} onRetry={onRetry} />
        </div>
      ) : isLoading ? (
        <div className="flex flex-col gap-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-8 text-center">
          <CheckCircle2 className="size-6 text-positive" aria-hidden />
          <p className="mt-2 text-small font-medium text-ink">You're caught up</p>
          <p className="mt-1 max-w-[32ch] text-micro text-ink-2">When you confirm a first message as sent, KYN suggests a follow-up 5 business days later, then one more 7 business days after that.</p>
        </div>
      ) : (
        <div className="flex flex-col pb-2">
          {grouped
            .filter((g) => g.items.length)
            .map((g) => (
              <section key={g.key} aria-label={g.label} className="px-2 pt-3">
                <h3 className={cn("flex items-center gap-2 px-2 pb-1.5 text-micro font-semibold", g.tone)}>
                  {g.label}
                  <span className="tnum font-medium text-ink-3">{g.items.length}</span>
                </h3>
                <ul className="flex flex-col">
                  <AnimatePresence initial={false}>
                    {g.items.map((t) => (
                      <motion.li
                        key={t.id}
                        layout={reduce ? false : "position"}
                        initial={reduce ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? { opacity: 0 } : { opacity: 0, x: 12, transition: { duration: 0.15 } }}
                        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                        className="group flex items-start gap-2 rounded-input px-2 py-2 hover-fine:hover:bg-sunken"
                      >
                        <div className="min-w-0 flex-1">
                          <Link to={`/app/outreach/${t.opportunityId}`} className="block truncate text-small font-medium text-ink hover-fine:hover:text-primary">
                            {t.brandName}
                          </Link>
                          <p className="tnum truncate text-micro text-ink-2">
                            {taskKindLabel(t.kind)} · {dateShort(t.dueDate)} ({relativeDays(`${t.dueDate}T12:00:00Z`, new Date(`${today}T12:00:00Z`))})
                          </p>
                          {t.note ? <p className="mt-0.5 line-clamp-2 text-micro text-ink-3">{t.note}</p> : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Tooltip content="Mark done">
                            <Button variant="ghost" size="icon-sm" aria-label={`Mark ${taskKindLabel(t.kind).toLowerCase()} for ${t.brandName} done`} onClick={() => patch.mutate({ id: t.id, status: "done" })}>
                              <Check />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Skip">
                            <Button variant="ghost" size="icon-sm" aria-label={`Skip ${taskKindLabel(t.kind).toLowerCase()} for ${t.brandName}`} onClick={() => patch.mutate({ id: t.id, status: "skipped" })}>
                              <SkipForward />
                            </Button>
                          </Tooltip>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            ))}
        </div>
      )}
    </Card>
  );
}
