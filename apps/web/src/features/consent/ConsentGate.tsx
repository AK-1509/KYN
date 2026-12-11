import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/primitives";
import { errorMessage, useMe } from "@/hooks/queries";
import { api } from "@/lib/api";
import { useSession } from "@/stores/session";
import { NEVER_SHARED_ITEMS, SHARED_ITEMS } from "./scope";

/** Remembered for the tab only: closing the dialog without answering asks again next visit. */
const LATER_KEY = "kyn:data-sharing-later";

export function useSetDataSharing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (share: boolean) => api.put<{ dataSharing: boolean }>("/account/data-sharing", { share }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["live", "me"] });
      toast.success(r.dataSharing ? "Thanks. Your analytics will help improve estimates." : "Got it. Your analytics stay private to your account.", { description: "You can change this any time in Settings → Data." });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Lists what the opt-in covers. Used by the dialog and by Settings. */
export function SharingScope() {
  return (
    <div className="grid gap-4 text-small text-ink-2 sm:grid-cols-2">
      <div>
        <h3 className="font-semibold text-ink">What's shared</h3>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {SHARED_ITEMS.map((s) => (
            <li key={s} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden />
              {s}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="font-semibold text-ink">Never shared</h3>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {NEVER_SHARED_ITEMS.map((s) => (
            <li key={s} className="flex gap-2">
              <X className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
              {s}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function TermsDialog({ current }: { current: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const accept = useMutation({
    mutationFn: () => api.put("/account/terms", { version: current }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["live", "me"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const signOut = async () => {
    await api.post("/auth/logout").catch(() => undefined);
    qc.clear();
    navigate("/");
  };
  return (
    <Dialog
      open
      onOpenChange={() => undefined}
      title="Updated Terms of Service"
      description="Please review and accept KYN's Terms of Service to keep using your workspace."
      footer={
        <>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
          <Button onClick={() => accept.mutate()} loading={accept.isPending}>
            I accept
          </Button>
        </>
      }
    >
      <p className="text-body text-ink-2">
        The{" "}
        <Link to="/terms" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">
          Terms of Service
        </Link>{" "}
        explain what KYN does with your data, how optional data sharing works, and the limits of its estimates. Version {current}.
      </p>
    </Dialog>
  );
}

function DataSharingDialog() {
  const set = useSetDataSharing();
  const [later, setLater] = useState(() => sessionStorage.getItem(LATER_KEY) === "1");
  if (later) return null;
  const close = () => {
    sessionStorage.setItem(LATER_KEY, "1");
    setLater(true);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => (!o ? close() : undefined)}
      className="max-w-xl"
      title="Help improve KYN's estimates?"
      description="Can KYN use the analytics you give it to improve estimates for you and for other creators, especially new creators who don't have history of their own yet?"
      footer={
        <>
          <Button variant="secondary" onClick={() => set.mutate(false)} disabled={set.isPending}>
            No, keep it private
          </Button>
          <Button variant="secondary" onClick={() => set.mutate(true)} disabled={set.isPending}>
            Yes, share my analytics
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SharingScope />
        <p className="text-small text-ink-2">
          Shared records are pseudonymised and dated to the month. Saying no changes nothing about how KYN works for you, and you can change your answer any time in Settings.{" "}
          <Link to="/terms#sharing" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">
            Read the details
          </Link>
          .
        </p>
      </div>
    </Dialog>
  );
}

/**
 * Asks signed-in creators, once each, to accept the current Terms and to answer the data-sharing
 * opt-in. Rendered inside the app shell, so it appears right after onboarding creates a profile.
 */
export function ConsentGate() {
  const me = useMe();
  const mode = useSession((s) => s.mode);
  const terms = me.data?.terms;
  if (mode === "demo" || !me.data?.user || me.data.user.isDemo || !terms) return null;
  if (terms.accepted !== terms.current) return <TermsDialog current={terms.current} />;
  if (me.data.dataSharing === null || me.data.dataSharing === undefined) return <DataSharingDialog />;
  return null;
}
