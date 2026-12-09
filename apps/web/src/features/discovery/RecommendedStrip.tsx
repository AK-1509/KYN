import { useQuery } from "@tanstack/react-query";
import { EASE_OUT, useArrivesFromSkeleton, waveDelay } from "@/lib/motion";
import { CONVERSION_FAMILIES, verticalLabel } from "@kyn/shared";
import { motion, useReducedMotion } from "motion/react";
import { Check, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { EvidenceBadge, ExpectedValue, familyTitle, FictionalBadge, ForecastStatusBadge } from "@/components/kyn";
import { Card, Skeleton, Tooltip } from "@/components/ui/primitives";
import { useKey } from "@/hooks/queries";
import { api } from "@/lib/api";
import { BrandAvatar, nicheLabel, type RecommendPayload } from "./shared";

/** "Recommended for your audience" (POST /discovery/recommend). Shown with its basis and the API's own note. */
export function RecommendedStrip({ creatorId, demo }: { creatorId: string; demo: boolean }) {
  const reduce = useReducedMotion();
  const key = useKey("sponsors", "recommend", creatorId);
  const q = useQuery({ queryKey: key, queryFn: () => api.post<RecommendPayload>("/discovery/recommend", { creatorId, limit: 6 }), staleTime: 60_000 });

  const arrive = useArrivesFromSkeleton(!!q.data) && !reduce;

  if (q.error) return null; // Recommendations are optional; the full list below still works.
  const d = q.data;
  // Keep families together: a sale and a lead aren't ranked against each other.
  const order = (f: string) => CONVERSION_FAMILIES.indexOf(f as (typeof CONVERSION_FAMILIES)[number]);
  const items = d ? [...d.sponsors].sort((a, b) => order(a.forecast?.family ?? "sales") - order(b.forecast?.family ?? "sales")) : [];
  if (d && !items.length) return null;

  const verticals = d?.basis.verticals ?? [];
  return (
    <Card className="mb-5">
      <div className="flex flex-col gap-1 px-5 pt-4 pb-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h2 className="flex items-center gap-2 text-lead font-semibold text-ink">
          <Sparkles className="size-4 text-primary" aria-hidden /> Recommended for your audience
        </h2>
        {d ? (
          <p className="text-micro text-ink-2">
            Based on {d.basis.niches.length ? d.basis.niches.map(nicheLabel).join(", ") : "your profile"}
            {verticals.length ? (
              <>
                {" and "}
                <Tooltip content={verticals.map(verticalLabel).join(", ")}>
                  <span tabIndex={0} className="cursor-help border-b border-dotted border-ink-3/70">
                    {verticals.length} matching product categories
                  </span>
                </Tooltip>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="overflow-x-auto px-5 pb-1 [scrollbar-width:thin]">
        <ul className="flex gap-3 pb-3">
          {!d
            ? Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="w-64 shrink-0">
                  <Skeleton className="h-[150px] rounded-card" />
                </li>
              ))
            : items.map((s, i) => (
                <motion.li
                  key={s.id}
                  className="w-64 shrink-0"
                  initial={arrive ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: waveDelay(i), ease: EASE_OUT }}
                >
                  <Link
                    to={`/app/discover/${s.id}`}
                    className="group flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-3.5 transition-[border-color,box-shadow] duration-150 hover-fine:hover:border-[#c9cfdc] hover-fine:hover:shadow-card"
                  >
                    <div className="flex items-center gap-2.5">
                      <BrandAvatar name={s.brandName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-small font-semibold text-ink group-hover:text-primary">{s.brandName}</div>
                        <div className="truncate text-micro text-ink-2">{s.forecast ? familyTitle(s.forecast.family) : (s.productVerticals[0] && verticalLabel(s.productVerticals[0])) || "—"}</div>
                      </div>
                      {s.saved ? <Check className="size-4 shrink-0 text-positive" aria-label="On your hitlist" /> : null}
                    </div>
                    {s.forecast ? (
                      <dl className="grid grid-cols-2 gap-2">
                        <div className="min-w-0">
                          <dt className="truncate text-micro text-ink-2">Expected {s.forecast.payableEventLabel}</dt>
                          <dd className="tnum text-body font-semibold text-ink">
                            <ExpectedValue forecast={s.forecast} />
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-micro text-ink-2">Earnings</dt>
                          <dd className="tnum text-body font-semibold text-ink">
                            <ExpectedValue forecast={s.forecast} field="earnings" />
                          </dd>
                        </div>
                      </dl>
                    ) : null}
                    <div className="mt-auto flex flex-wrap gap-1">
                      {s.forecast ? <ForecastStatusBadge status={s.forecast.status} /> : null}
                      {s.forecast ? <EvidenceBadge evidence={s.forecast.weakestEvidence} short /> : null}
                      {demo && s.isFictional ? <FictionalBadge /> : null}
                    </div>
                  </Link>
                </motion.li>
              ))}
        </ul>
      </div>
      {d ? <p className="border-t border-line-soft px-5 py-2.5 text-micro text-ink-2">{d.note}</p> : null}
    </Card>
  );
}
