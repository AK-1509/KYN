import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { FullPageLoading } from "@/layouts/AppShell";
import { bootDemo } from "@/lib/demo";
import { useSession } from "@/stores/session";

/** Starts the isolated, in-browser demo workspace and opens it. */
export default function DemoEntry() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setMode = useSession((s) => s.setMode);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    bootDemo()
      .then(() => {
        if (cancelled) return;
        qc.clear();
        setCreatorId(null);
        setMode("demo");
        navigate("/app", { replace: true });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [navigate, qc, setCreatorId, setMode]);
  if (failed)
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <h1 className="text-display font-semibold">The demo couldn't start</h1>
          <p className="mt-2 text-ink-2">Your browser may be blocking WebAssembly. Try another browser, or create an account instead.</p>
          <Link to="/" className={buttonVariants({ className: "mt-6" })}>
            Back
          </Link>
        </div>
      </div>
    );
  return <FullPageLoading label="Preparing the demo workspace (fictional data)" />;
}
