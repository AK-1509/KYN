import { Link } from "react-router";
import { Logo } from "@/components/kyn";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <Logo />
        <h1 className="mt-8 text-display font-semibold">This page doesn't exist</h1>
        <p className="mt-2 text-body text-ink-2">The link may be old, or the address may have a typo.</p>
        <Link to="/" className={buttonVariants({ className: "mt-6" })}>
          Back to KYN
        </Link>
      </div>
    </div>
  );
}
