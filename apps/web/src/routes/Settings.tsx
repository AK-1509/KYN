import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FlaskConical, LogOut, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { deriveAuthKey } from "@kyn/shared";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, Dialog, Field, Input, Notice, PageHeader, Skeleton, Switch, Tabs, TabsContent, TabsList } from "@/components/ui/primitives";
import { SharingScope, useSetDataSharing } from "@/features/consent/ConsentGate";
import { useAudience } from "@/features/audience/data";
import { ProfileForm } from "@/features/audience/ProfileForm";
import { YOUTUBE_READS, YouTubePanel } from "@/features/audience/YouTubeCard";
import { errorMessage, useActiveCreator, useMe } from "@/hooks/queries";
import { api } from "@/lib/api";
import { useSession } from "@/stores/session";

const TABS = ["profile", "account", "connections", "data"] as const;
type Tab = (typeof TABS)[number];

const DEMO_NOTE = "This is the demo workspace. It runs only in your browser and resets when you close the tab, so there's no account to export, sign out of or delete.";

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(tabParam ?? "") ? (tabParam as Tab) : params.get("youtube") ? "connections" : "profile";
  const setTab = (t: string) =>
    setParams(
      (p) => {
        p.set("tab", t);
        p.delete("youtube");
        return p;
      },
      { replace: true },
    );

  // Result of the YouTube OAuth round trip.
  useEffect(() => {
    const r = params.get("youtube");
    if (!r) return;
    if (r === "connected") toast.success("YouTube connected", { description: "Run “Sync now” to import your recent videos." });
    else if (r === "denied") toast.info("YouTube wasn't connected", { description: "You declined access at Google. Nothing was imported." });
    else toast.error("YouTube couldn't be connected", { description: "Google didn't complete the sign-in. Please try again." });
    setParams(
      (p) => {
        p.delete("youtube");
        p.set("tab", "connections");
        return p;
      },
      { replace: true },
    );
  }, [params, setParams]);

  return (
    <div>
      <PageHeader title="Settings" description="Your channel profile, account, connected services and data." />
      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 mb-6 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList
            tabs={[
              { value: "profile", label: "Profile" },
              { value: "account", label: "Account" },
              { value: "connections", label: "Connections" },
              { value: "data", label: "Data & privacy" },
            ]}
          />
        </div>
        <TabsContent value="profile" className="focus-visible:outline-none">
          <ProfileTab />
        </TabsContent>
        <TabsContent value="account" className="focus-visible:outline-none">
          <AccountTab />
        </TabsContent>
        <TabsContent value="connections" className="focus-visible:outline-none">
          <ConnectionsTab />
        </TabsContent>
        <TabsContent value="data" className="focus-visible:outline-none">
          <DataTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Panel({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card className="max-w-3xl">
      <div className="border-b border-line-soft px-5 py-4">
        <h2 className="text-lead font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-small text-ink-2">{description}</p> : null}
      </div>
      <div className="px-5 py-5">{children}</div>
    </Card>
  );
}

function ProfileTab() {
  const { creator, isLoading } = useActiveCreator();
  return (
    <Panel title="Creator profile" description={creator ? `Settings for ${creator.channelName}. Switch profiles from the top bar.` : undefined}>
      {isLoading || !creator ? <Skeleton className="h-96" /> : <ProfileForm creator={creator} withAssumptions />}
    </Panel>
  );
}

function AccountTab() {
  const me = useMe();
  const mode = useSession((s) => s.mode);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api.post("/auth/logout"),
    onSettled: () => {
      qc.clear();
      navigate("/");
    },
  });
  const user = me.data?.user;
  return (
    <Panel title="Account">
      {mode === "demo" ? (
        <Notice tone="primary" icon={<FlaskConical />}>
          {DEMO_NOTE} Use “Exit demo” in the banner to leave.
        </Notice>
      ) : !user ? (
        <Skeleton className="h-24" />
      ) : (
        <div className="flex flex-col gap-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-micro text-ink-2">Name</dt>
              <dd className="mt-0.5 text-body text-ink">{user.name}</dd>
            </div>
            <div>
              <dt className="text-micro text-ink-2">Email</dt>
              <dd className="mt-0.5 text-body break-all text-ink">{user.email}</dd>
            </div>
          </dl>
          <div className="flex items-center justify-between gap-4 border-t border-line-soft pt-4">
            <p className="text-small text-ink-2">Sign out of KYN on this device.</p>
            <Button variant="secondary" onClick={() => logout.mutate()} loading={logout.isPending}>
              <LogOut aria-hidden /> Sign out
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}

function ConnectionsTab() {
  const { creator } = useActiveCreator();
  const audience = useAudience(creator?.id);
  const yt = audience.data?.connections.find((c) => c.provider === "youtube") ?? null;
  return (
    <Panel title="YouTube" description="Optional. Connecting saves exporting CSVs from YouTube Studio; everything else works without it.">
      {!creator || audience.isLoading ? (
        <Skeleton className="h-32" />
      ) : (
        <div className="flex flex-col gap-5">
          <YouTubePanel creatorId={creator.id} connection={yt} allowDisconnect />
          <div className="grid gap-4 border-t border-line-soft pt-4 text-small text-ink-2 sm:grid-cols-2">
            <div>
              <h3 className="font-semibold text-ink">What KYN reads</h3>
              <ul className="mt-1.5 list-disc pl-5">
                {YOUTUBE_READS.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="mt-1.5">Permissions requested: view your YouTube account and view YouTube Analytics reports (read-only).</p>
            </div>
            <div>
              <h3 className="font-semibold text-ink">How it's stored</h3>
              <ul className="mt-1.5 list-disc pl-5">
                <li>Access tokens are encrypted and never included in exports.</li>
                <li>YouTube data is used only for your own forecasts and is never pooled with other creators', even if you opt in to data sharing.</li>
                <li>Disconnecting revokes access at Google and deletes every video imported from YouTube.</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

function DataTab() {
  const mode = useSession((s) => s.mode);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const me = useMe().data;
  const email = me?.user?.email ?? "";
  const demo = mode === "demo";
  const setSharing = useSetDataSharing();

  const exportData = useMutation({
    mutationFn: () => api.get<Record<string, unknown>>("/account/export"),
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kyn-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Export downloaded");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const del = useMutation({
    // The server re-checks the password: the browser derives the same key it sends on sign-in.
    mutationFn: async () => api.del<{ ok: true }>("/account", { confirm: "DELETE", authKey: await deriveAuthKey(email, password) }),
    onSuccess: () => {
      qc.clear();
      toast.success("Your account and all its data were deleted");
      navigate("/", { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="flex flex-col gap-6">
      {demo ? (
        <Notice tone="primary" icon={<FlaskConical />} className="max-w-3xl">
          {DEMO_NOTE}
        </Notice>
      ) : null}
      <Panel title="Export your data" description="Download everything KYN stores for you as one JSON file.">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-[52ch] text-small text-ink-2">Includes your profiles, audience snapshots, videos and classifications, hitlist, forecast snapshots, outreach messages, tasks and notes, campaigns, imports and sponsors you added. Connection tokens are never exported.</p>
          <Button variant="secondary" onClick={() => exportData.mutate()} loading={exportData.isPending} disabled={demo} className="shrink-0">
            {!exportData.isPending ? <Download aria-hidden /> : null}
            Export all data
          </Button>
        </div>
      </Panel>
      <Panel title="Help improve estimates" description="Optional. Lets KYN use the analytics you supply to improve estimates for you and for other creators, especially new ones.">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="data-sharing" className="text-body text-ink">
              Share my analytics (pseudonymised)
              <span className="block text-small text-ink-2">
                {demo ? "Not available in the demo." : me?.dataSharing == null ? "You haven't answered yet, so nothing is shared." : me.dataSharing ? "On. Your analytics are included in future research datasets." : "Off. Nothing you add is pooled."}
              </span>
            </label>
            <Switch id="data-sharing" checked={me?.dataSharing === true} onCheckedChange={(v) => !demo && !setSharing.isPending && setSharing.mutate(v)} ariaLabel="Share my analytics" />
          </div>
          <SharingScope />
          <p className="text-small text-ink-2">
            Turning this off leaves your data out of every dataset built afterwards.{" "}
            <a href="/terms#sharing" target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
              Terms, section 4
            </a>
          </p>
        </div>
      </Panel>
      <Card className="max-w-3xl border-[#f0cfcf]">
        <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lead font-semibold text-negative">Delete account</h2>
            <p className="mt-0.5 max-w-[52ch] text-small text-ink-2">Permanently deletes your account and everything in it. This can't be undone. Export your data first if you want a copy.</p>
          </div>
          <Button variant="danger" onClick={() => setDeleteOpen(true)} disabled={demo} className="shrink-0">
            <Trash2 aria-hidden /> Delete account
          </Button>
        </div>
      </Card>
      <Dialog
        open={deleteOpen}
        onOpenChange={(o) => {
          setDeleteOpen(o);
          if (!o) {
            setTyped("");
            setPassword("");
          }
        }}
        title="Delete your account?"
        description="Your profiles, forecasts, outreach history, campaigns and imported data are deleted right away. You'll be signed out."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => del.mutate()} loading={del.isPending} disabled={typed !== "DELETE" || !password || !email}>
              Delete permanently
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Notice tone="negative" icon={<ShieldAlert />}>
            This can't be undone. If YouTube is connected, disconnect it first to revoke KYN's access at Google.
          </Notice>
          <Field label={<>Type <span className="font-mono font-semibold">DELETE</span> to confirm</>} htmlFor="confirm-delete">
            <Input id="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          </Field>
          <Field label="Your password" htmlFor="confirm-delete-password">
            <Input id="confirm-delete-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
