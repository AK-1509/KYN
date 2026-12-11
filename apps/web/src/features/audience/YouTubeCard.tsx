import { useMutation } from "@tanstack/react-query";
import { CircleAlert, Link2Off, PlayCircle, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Dialog, Notice } from "@/components/ui/primitives";
import { errorMessage, useInvalidate, useMe } from "@/hooks/queries";
import { api } from "@/lib/api";
import { dateShort } from "@/lib/format";
import { useSession } from "@/stores/session";
import type { Connection } from "./data";

export const YOUTUBE_READS = [
  "Your channel's title, profile picture and subscriber count",
  "Your 50 most recent uploads: title, description, publish date, and view, like and comment counts",
];

/** Connect / sync / disconnect YouTube. Shared by Audience and Settings. */
export function YouTubePanel({ creatorId, connection, allowDisconnect = false, compact = false }: { creatorId: string; connection: Connection | null; allowDisconnect?: boolean; compact?: boolean }) {
  const me = useMe();
  const mode = useSession((s) => s.mode);
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState(false);

  const connect = useMutation({
    mutationFn: () => api.get<{ url: string }>("/integrations/youtube/connect"),
    onSuccess: (r) => window.location.assign(r.url),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const sync = useMutation({
    mutationFn: () => api.post<{ videos: number; channel: string }>("/integrations/youtube/sync", { creatorId }),
    onSuccess: (r) => {
      toast.success(`Synced ${r.videos} videos from ${r.channel}`, { description: "They were classified and added to your content library." });
      void invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const disconnect = useMutation({
    mutationFn: () => api.del<{ ok: true; removed: boolean }>("/integrations/youtube"),
    onSuccess: () => {
      toast.success("YouTube disconnected", { description: "Access was revoked and YouTube-imported videos were deleted." });
      setConfirm(false);
      void invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (mode === "demo")
    return (
      <Notice tone="neutral" icon={<CircleAlert />}>
        Connecting YouTube isn't available in the demo workspace. CSV import and manual entry work here, and everything resets when you close the tab.
      </Notice>
    );
  if (!me.data?.youtubeEnabled)
    return (
      <Notice tone="neutral" icon={<CircleAlert />}>
        YouTube connection isn't configured on this deployment. CSV import and manual entry work the same way: export your Content and Audience reports from YouTube Studio and import them here.
      </Notice>
    );

  const connected = connection?.status === "connected";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <PlayCircle className="size-5 text-[#c4302b]" aria-hidden />
        <span className="text-small font-medium text-ink">YouTube</span>
        {connected ? <Badge tone="positive">Connected</Badge> : <Badge>Not connected</Badge>}
        {connected ? <span className="tnum text-micro text-ink-2">{connection?.lastSyncedAt ? `Last synced ${dateShort(connection.lastSyncedAt)}` : "Not synced yet"}</span> : null}
      </div>
      {!compact ? (
        <div className="text-small text-ink-2">
          <p>Read-only access. KYN reads:</p>
          <ul className="mt-1 list-disc pl-5">
            {YOUTUBE_READS.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-1.5">KYN can't post, comment, upload or change anything on your channel, and data read from YouTube is never pooled with other creators', even if you opt in to data sharing.</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {connected ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => sync.mutate()} loading={sync.isPending}>
              {!sync.isPending ? <RefreshCw aria-hidden /> : null}
              Sync now
            </Button>
            {allowDisconnect ? (
              <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
                <Link2Off aria-hidden />
                Disconnect
              </Button>
            ) : (
              <ButtonLink to="/app/settings?tab=connections" size="sm" variant="ghost">
                Manage connection
              </ButtonLink>
            )}
          </>
        ) : (
          <Button size="sm" onClick={() => connect.mutate()} loading={connect.isPending}>
            Connect YouTube
          </Button>
        )}
      </div>
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Disconnect YouTube?"
        description="KYN revokes its access at Google and deletes every video it imported from YouTube, as YouTube's data policies require."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => disconnect.mutate()} loading={disconnect.isPending}>
              Disconnect and delete
            </Button>
          </>
        }
      >
        <p className="text-small text-ink-2">Videos you imported by CSV or entered by hand stay. Forecasts that used the deleted videos keep their saved snapshots; new forecasts won't use them.</p>
      </Dialog>
    </div>
  );
}
