import { Sprout } from "lucide-react";
import { Link } from "react-router";
import { BetaBadge } from "@/components/kyn";
import { Notice } from "@/components/ui/primitives";
import { num } from "@/lib/format";
import type { Creator } from "@/lib/types";

/** Shown in the app for profiles on the new-creator path (Beta). */
export function NewChannelNotice({ creator, className }: { creator: Creator | null | undefined; className?: string }) {
  if (creator?.stage !== "new") return null;
  return (
    <Notice tone="primary" icon={<Sprout />} className={className}>
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <BetaBadge />
        <span>
          <strong className="font-semibold text-ink">New-creator estimates.</strong> Views come from your expectation of {num(creator.medianViews)} per video, so forecasts are Scenarios labelled as your assumption. They switch to your real views once you have five videos with view counts.{" "}
          <Link to="/app/settings?tab=profile" className="font-medium underline">
            Change stage
          </Link>
        </span>
      </span>
    </Notice>
  );
}
