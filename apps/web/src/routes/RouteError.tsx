import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Logo } from "@/components/kyn";
import { buttonVariants } from "@/components/ui/button";

export function RouteError() {
  const err = useRouteError();
  const notFound = isRouteErrorResponse(err) && err.status === 404;
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <Logo />
        <h1 className="mt-8 text-display font-semibold">{notFound ? "This page doesn't exist" : "Something went wrong"}</h1>
        <p className="mt-2 text-body text-ink-2">{notFound ? "Check the address, or head back to your workspace." : "The page hit an unexpected error. Reloading usually fixes it; your saved data is safe."}</p>
        <div className="mt-6 flex gap-2">
          <button className={buttonVariants({ variant: "secondary" })} onClick={() => window.location.reload()}>
            Reload
          </button>
          <Link to="/app" className={buttonVariants()}>
            Go to workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
