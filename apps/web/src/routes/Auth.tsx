import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { MIN_PASSWORD_LENGTH, deriveAuthKey } from "@kyn/shared";
import { BrandMark, Logo } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/primitives";
import { errorMessage, useMe } from "@/hooks/queries";
import { api, restoreLiveTransport } from "@/lib/api";
import { resetDemo } from "@/lib/demo";
import { useSession } from "@/stores/session";

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(420px,520px)]">
      <div className="relative hidden overflow-hidden bg-[#efeefb] lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_30%_30%,#f5d3d3_0%,transparent_70%),radial-gradient(50%_50%_at_80%_80%,#c1dcf5_0%,transparent_70%)] opacity-80" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Link to="/" aria-label="KYN home">
            <Logo />
          </Link>
          <div className="max-w-md">
            <BrandMark className="mb-6 size-12" animated />
            <p className="text-[28px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">Know what your audience is worth.</p>
            <p className="mt-3 text-lead text-ink-2">Forecasts in KYN show where every number comes from: your own campaign results, published merchant terms, documented benchmarks, or your stated assumptions.</p>
          </div>
          <p className="text-micro text-ink-2">Forecasts are estimates for hypothetical campaigns, not guarantees.</p>
        </div>
      </div>
      <div className="flex flex-col px-6 py-10 sm:px-12">
        <Link to="/" className="lg:hidden" aria-label="KYN home">
          <Logo />
        </Link>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-display font-semibold">{title}</h1>
          <p className="mt-1.5 text-body text-ink-2">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-small text-ink-2">{footer}</div>
        </main>
      </div>
    </div>
  );
}

function useEnterLive() {
  const setMode = useSession((s) => s.setMode);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const qc = useQueryClient();
  return () => {
    if (useSession.getState().mode === "demo") {
      resetDemo();
      restoreLiveTransport();
      setMode("live");
      setCreatorId(null);
      qc.clear();
    }
  };
}

export function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const enterLive = useEnterLive();
  const me = useMe();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = params.get("next");
  const safeNext = next && next.startsWith("/app") ? next : "/app";
  const mode = useSession((s) => s.mode);
  const signedIn = !!me.data?.user && mode !== "demo";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    enterLive();
    setBusy(true);
    setError(null);
    try {
      // The password is stretched here; only the derived key is sent.
      await api.post("/auth/login", { email, authKey: await deriveAuthKey(email, password) });
      await qc.resetQueries();
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const devLogin = async () => {
    enterLive();
    setBusy(true);
    try {
      await api.post("/auth/dev-login");
      await qc.resetQueries();
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (signedIn && !busy) return <Navigate to={safeNext} replace />;

  return (
    <AuthLayout
      title="Sign in to KYN"
      subtitle="Pick up where you left off with your sponsors."
      footer={
        <>
          New to KYN?{" "}
          <Link to="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>{" "}
          or{" "}
          <Link to="/demo" className="font-medium text-primary underline-offset-4 hover:underline">
            explore the demo
          </Link>
          .
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? <Notice tone="negative">{error}</Notice> : null}
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" loading={busy} className="mt-2">
          Sign in
        </Button>
        {me.data?.devAuth ? (
          <Button variant="secondary" onClick={devLogin} disabled={busy}>
            Local development sign-in
          </Button>
        ) : null}
      </form>
    </AuthLayout>
  );
}

export function Signup() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const enterLive = useEnterLive();
  const me = useMe();
  const mode = useSession((s) => s.mode);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tooShort = form.password.length > 0 && form.password.length < MIN_PASSWORD_LENGTH;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < MIN_PASSWORD_LENGTH) return setError("Use at least 10 characters for your password.");
    if (!acceptTerms) return setError("Please accept the Terms of Service to create an account.");
    enterLive();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/signup", { name: form.name, email: form.email, authKey: await deriveAuthKey(form.email, form.password), acceptTerms: true });
      // Reset, not invalidate: an inactive signed-out `/me` (cached by the landing page) would
      // otherwise be served to the next page, which then bounces the new account back here.
      await qc.resetQueries();
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (me.data?.user && mode !== "demo" && !busy) return <Navigate to="/onboarding" replace />;

  return (
    <AuthLayout
      title="Create your KYN account"
      subtitle="Free. Your creator data stays private unless you choose to share it."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? <Notice tone="negative">{error}</Notice> : null}
        <Field label="Your name" htmlFor="name">
          <Input id="name" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 10 characters." error={tooShort ? "At least 10 characters." : undefined}>
          <Input id="password" type="password" autoComplete="new-password" required aria-invalid={tooShort} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <label htmlFor="accept-terms" className="flex items-start gap-2.5 text-small text-ink-2">
          <input id="accept-terms" type="checkbox" required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-line accent-primary" />
          <span>
            I agree to the{" "}
            <Link to="/terms" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">
              Terms of Service
            </Link>
            .
          </span>
        </label>
        <Button type="submit" size="lg" loading={busy} className="mt-2">
          Create account
        </Button>
        <p className="text-micro text-ink-2">KYN never sends email on your behalf. You review and send every message yourself.</p>
      </form>
    </AuthLayout>
  );
}
