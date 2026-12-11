import "./styles/index.css";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/primitives";
import { AppShell, FullPageLoading } from "@/layouts/AppShell";
import { ApiError } from "@/lib/api";
import { bootDemo } from "@/lib/demo";
import { useSession } from "@/stores/session";
import { RouteError } from "@/routes/RouteError";

/**
 * Route modules load through the router's `lazy`, before the route renders, not through
 * React.lazy + Suspense: React 19 holds content back for 300 ms after a Suspense fallback has
 * shown, so every first visit to a page used to wait that long after its code had arrived.
 */
type Module = { default: ComponentType };
const route = (load: () => Promise<Module>) => async () => ({ Component: (await load()).default });
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => async () => ({ Component: (await load())[name] });

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
  queryCache: new QueryCache(),
});

const loading = <FullPageLoading label="Loading" />;
const top = { errorElement: <RouteError />, HydrateFallback: () => loading };

const router = createBrowserRouter([
  { path: "/", lazy: route(() => import("@/routes/Landing")), ...top },
  { path: "/demo", lazy: route(() => import("@/routes/DemoEntry")), ...top },
  { path: "/login", lazy: named(() => import("@/routes/Auth"), "Login"), ...top },
  { path: "/signup", lazy: named(() => import("@/routes/Auth"), "Signup"), ...top },
  { path: "/methodology", lazy: route(() => import("@/routes/Methodology")), ...top },
  { path: "/terms", lazy: route(() => import("@/routes/Terms")), ...top },
  { path: "/onboarding", lazy: route(() => import("@/features/onboarding/OnboardingPage")), ...top },
  {
    path: "/app",
    element: <AppShell />,
    ...top,
    children: [
      { index: true, lazy: route(() => import("@/routes/Overview")) },
      { path: "discover", lazy: route(() => import("@/features/discovery/DiscoverPage")) },
      { path: "discover/:brandId", lazy: route(() => import("@/features/discovery/SponsorDetailPage")) },
      { path: "hitlist", lazy: route(() => import("@/features/hitlist/HitlistPage")) },
      { path: "audience", lazy: route(() => import("@/features/audience/AudiencePage")) },
      { path: "analyze", lazy: route(() => import("@/features/valuation/AnalyzePage")) },
      { path: "analyze/:id", lazy: route(() => import("@/features/valuation/AnalyzePage")) },
      { path: "outreach", lazy: route(() => import("@/features/outreach/OutreachPage")) },
      { path: "outreach/:id", lazy: route(() => import("@/features/outreach/OpportunityPage")) },
      { path: "campaigns", lazy: route(() => import("@/features/campaigns/CampaignsPage")) },
      { path: "campaigns/:id", lazy: route(() => import("@/features/campaigns/CampaignDetailPage")) },
      { path: "settings", lazy: route(() => import("@/routes/Settings")) },
      { path: "*", element: <Navigate to="/app" replace /> },
    ],
  },
  { path: "*", lazy: route(() => import("@/routes/NotFound")), ...top },
]);

/** If the tab was in the demo workspace, re-create it before rendering (it lives only in memory). */
function WorkspaceGate({ children }: { children: ReactNode }) {
  const mode = useSession((s) => s.mode);
  const setMode = useSession((s) => s.setMode);
  const [ready, setReady] = useState(mode !== "demo");
  useEffect(() => {
    if (mode !== "demo") return setReady(true);
    let cancelled = false;
    bootDemo()
      .then(() => !cancelled && setReady(true))
      .catch(() => {
        setMode("live");
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, setMode]);
  return ready ? <>{children}</> : <FullPageLoading label="Preparing the demo workspace" />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={350} skipDelayDuration={250}>
        <WorkspaceGate>
          <RouterProvider router={router} />
        </WorkspaceGate>
        <Toaster
          position="bottom-right"
          offset={20}
          toastOptions={{
            classNames: {
              toast: "!rounded-[10px] !border !border-line !bg-surface !text-ink !shadow-raised !font-sans",
              description: "!text-ink-2",
            },
          }}
        />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
