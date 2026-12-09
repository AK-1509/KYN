import "./styles/index.css";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/primitives";
import { AppShell, FullPageLoading } from "@/layouts/AppShell";
import { ApiError } from "@/lib/api";
import { bootDemo } from "@/lib/demo";
import { useSession } from "@/stores/session";
import { RouteError } from "@/routes/RouteError";

const Landing = lazy(() => import("@/routes/Landing"));
const DemoEntry = lazy(() => import("@/routes/DemoEntry"));
const Login = lazy(() => import("@/routes/Auth").then((m) => ({ default: m.Login })));
const Signup = lazy(() => import("@/routes/Auth").then((m) => ({ default: m.Signup })));
const Onboarding = lazy(() => import("@/features/onboarding/OnboardingPage"));
const Overview = lazy(() => import("@/routes/Overview"));
const Discover = lazy(() => import("@/features/discovery/DiscoverPage"));
const SponsorDetail = lazy(() => import("@/features/discovery/SponsorDetailPage"));
const Hitlist = lazy(() => import("@/features/hitlist/HitlistPage"));
const Audience = lazy(() => import("@/features/audience/AudiencePage"));
const Analyze = lazy(() => import("@/features/valuation/AnalyzePage"));
const Outreach = lazy(() => import("@/features/outreach/OutreachPage"));
const Opportunity = lazy(() => import("@/features/outreach/OpportunityPage"));
const Campaigns = lazy(() => import("@/features/campaigns/CampaignsPage"));
const CampaignDetail = lazy(() => import("@/features/campaigns/CampaignDetailPage"));
const Settings = lazy(() => import("@/routes/Settings"));
const NotFound = lazy(() => import("@/routes/NotFound"));
const Methodology = lazy(() => import("@/routes/Methodology"));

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

const page = (el: ReactNode) => <Suspense fallback={<FullPageLoading label="Loading" />}>{el}</Suspense>;

const router = createBrowserRouter([
  { path: "/", element: page(<Landing />), errorElement: <RouteError /> },
  { path: "/demo", element: page(<DemoEntry />), errorElement: <RouteError /> },
  { path: "/login", element: page(<Login />), errorElement: <RouteError /> },
  { path: "/signup", element: page(<Signup />), errorElement: <RouteError /> },
  { path: "/methodology", element: page(<Methodology />), errorElement: <RouteError /> },
  { path: "/onboarding", element: page(<Onboarding />), errorElement: <RouteError /> },
  {
    path: "/app",
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Overview /> },
      { path: "discover", element: <Discover /> },
      { path: "discover/:brandId", element: <SponsorDetail /> },
      { path: "hitlist", element: <Hitlist /> },
      { path: "audience", element: <Audience /> },
      { path: "analyze", element: <Analyze /> },
      { path: "analyze/:id", element: <Analyze /> },
      { path: "outreach", element: <Outreach /> },
      { path: "outreach/:id", element: <Opportunity /> },
      { path: "campaigns", element: <Campaigns /> },
      { path: "campaigns/:id", element: <CampaignDetail /> },
      { path: "settings", element: <Settings /> },
      { path: "*", element: <Navigate to="/app" replace /> },
    ],
  },
  { path: "*", element: page(<NotFound />) },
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
