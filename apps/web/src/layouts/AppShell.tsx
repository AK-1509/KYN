import { useQueryClient } from "@tanstack/react-query";
import { Dialog as D, DropdownMenu as DM } from "radix-ui";
import { BarChart3, Calculator, ChevronsLeft, ChevronsRight, Compass, FlaskConical, LayoutGrid, ListChecks, LogOut, Menu, Plus, Send, Settings, UsersRound, X } from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { BetaBadge, BrandMark, Logo } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Skeleton, Tooltip } from "@/components/ui/primitives";
import { ConsentGate } from "@/features/consent/ConsentGate";
import { useActiveCreator, useMe } from "@/hooks/queries";
import { api, restoreLiveTransport } from "@/lib/api";
import { cn } from "@/lib/cn";
import { resetDemo } from "@/lib/demo";
import { useSession } from "@/stores/session";

const NAV = [
  { to: "/app", label: "Overview", icon: LayoutGrid, end: true },
  { to: "/app/discover", label: "Discover", icon: Compass },
  { to: "/app/hitlist", label: "Hitlist", icon: ListChecks },
  { to: "/app/audience", label: "Audience", icon: UsersRound },
  { to: "/app/analyze", label: "Analyze", icon: Calculator },
  { to: "/app/outreach", label: "Outreach", icon: Send },
  { to: "/app/campaigns", label: "Campaigns", icon: BarChart3 },
];

function NavItems({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map((n) => {
        const link = (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group relative flex h-9 items-center gap-3 rounded-input px-2.5 text-body font-medium transition-colors duration-150",
                isActive ? "bg-primary-soft text-primary" : "text-ink-2 hover-fine:hover:bg-sunken hover-fine:hover:text-ink",
                collapsed && "justify-center px-0",
              )
            }
          >
            <n.icon className="size-[18px] shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{n.label}</span> : <span>{n.label}</span>}
          </NavLink>
        );
        return collapsed ? (
          <Tooltip key={n.to} content={n.label} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

function Sidebar() {
  const collapsed = useSession((s) => s.sidebarCollapsed);
  const toggle = useSession((s) => s.toggleSidebar);
  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-[#fbfbfe] transition-[width] duration-200 ease-[var(--ease-out)] lg:flex", collapsed ? "w-16" : "w-56")}>
      <div className={cn("flex h-16 items-center", collapsed ? "justify-center" : "px-5")}>
        <Link to="/app" aria-label="KYN home">
          <Logo compact={collapsed} />
        </Link>
      </div>
      <div className={cn("flex-1 overflow-y-auto pt-2", collapsed ? "px-3" : "px-3")}>
        <NavItems collapsed={collapsed} />
      </div>
      <div className={cn("flex flex-col gap-0.5 border-t border-line-soft py-3", "px-3")}>
        <NavLink
          to="/app/settings"
          className={({ isActive }) => cn("flex h-9 items-center gap-3 rounded-input px-2.5 text-body font-medium transition-colors duration-150", isActive ? "bg-primary-soft text-primary" : "text-ink-2 hover-fine:hover:bg-sunken hover-fine:hover:text-ink", collapsed && "justify-center px-0")}
        >
          <Settings className="size-[18px]" aria-hidden />
          {collapsed ? <span className="sr-only">Settings</span> : "Settings"}
        </NavLink>
        <button onClick={toggle} className={cn("flex h-9 items-center gap-3 rounded-input px-2.5 text-small text-ink-3 transition-colors hover-fine:hover:bg-sunken hover-fine:hover:text-ink", collapsed && "justify-center px-0")} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <ChevronsRight className="size-[18px]" /> : <ChevronsLeft className="size-[18px]" />}
          {collapsed ? null : "Collapse"}
        </button>
      </div>
    </aside>
  );
}

function MobileNav() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu />
        </Button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="kyn-overlay fixed inset-0 z-50 bg-[rgb(41_52_73/0.3)] lg:hidden" />
        <D.Content className="kyn-drawer-left fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col bg-surface shadow-raised lg:hidden">
          <D.Title className="sr-only">Navigation</D.Title>
          <D.Description className="sr-only">Main navigation</D.Description>
          <div className="flex h-16 items-center justify-between px-5">
            <Logo />
            <D.Close className="press rounded-md p-1.5 text-ink-2" aria-label="Close menu">
              <X className="size-5" />
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-3 pt-2">
            <NavItems collapsed={false} onNavigate={() => setOpen(false)} />
            <div className="mt-3 border-t border-line-soft pt-3">
              <NavLink to="/app/settings" className="flex h-9 items-center gap-3 rounded-input px-2.5 text-body font-medium text-ink-2">
                <Settings className="size-[18px]" /> Settings
              </NavLink>
            </div>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function CreatorSwitcher() {
  const { creator, creators } = useActiveCreator();
  const setCreatorId = useSession((s) => s.setCreatorId);
  const mode = useSession((s) => s.mode);
  if (!creator) return null;
  const initials = creator.creatorName.slice(0, 2).toUpperCase();
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <button className="press flex h-10 items-center gap-2.5 rounded-input py-1 pr-2.5 pl-1 text-left transition-colors hover-fine:hover:bg-sunken">
          <span className="grid size-8 place-items-center rounded-full bg-coral-soft text-micro font-semibold text-coral-ink">{initials}</span>
          <span className="hidden min-w-0 sm:block">
            <span className="flex items-center gap-1.5 text-small font-semibold leading-tight text-ink">
              <span className="truncate">{creator.channelName}</span>
              {creator.stage === "new" ? <BetaBadge className="h-[18px] px-1.5" /> : null}
            </span>
            <span className="block truncate text-micro leading-tight text-ink-2">{creator.subscribers != null ? `${new Intl.NumberFormat("en-US", { notation: "compact" }).format(creator.subscribers)} subscribers` : creator.platform}</span>
          </span>
        </button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="kyn-pop z-50 w-60 rounded-[10px] border border-line bg-surface p-1 shadow-raised">
          <DM.Label className="px-2.5 pt-1.5 pb-1 text-micro text-ink-3">Creator profiles</DM.Label>
          {creators.map((c) => (
            <DM.Item key={c.id} onSelect={() => setCreatorId(c.id)} className={cn("flex h-9 cursor-default items-center gap-2 rounded-md px-2.5 text-body outline-none data-[highlighted]:bg-sunken", c.id === creator.id && "font-semibold")}>
              {c.channelName}
            </DM.Item>
          ))}
          {mode === "live" ? (
            <>
              <DM.Separator className="my-1 h-px bg-line-soft" />
              <DM.Item asChild className="flex h-9 cursor-default items-center gap-2 rounded-md px-2.5 text-body text-ink-2 outline-none data-[highlighted]:bg-sunken">
                <Link to="/onboarding?new=1">
                  <Plus className="size-4" /> Add creator profile
                </Link>
              </DM.Item>
            </>
          ) : null}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function UserMenu() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const mode = useSession((s) => s.mode);
  if (mode === "demo" || !me.data?.user) return null;
  const logout = async () => {
    await api.post("/auth/logout").catch(() => undefined);
    qc.clear();
    navigate("/");
  };
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account menu">
          <span className="grid size-7 place-items-center rounded-full bg-lavender-soft text-micro font-semibold text-primary">{me.data.user.name.slice(0, 1).toUpperCase()}</span>
        </Button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="kyn-pop z-50 w-56 rounded-[10px] border border-line bg-surface p-1 shadow-raised">
          <div className="px-2.5 py-2">
            <div className="truncate text-small font-semibold text-ink">{me.data.user.name}</div>
            <div className="truncate text-micro text-ink-2">{me.data.user.email}</div>
          </div>
          <DM.Separator className="my-1 h-px bg-line-soft" />
          <DM.Item asChild className="flex h-9 cursor-default items-center gap-2 rounded-md px-2.5 text-body outline-none data-[highlighted]:bg-sunken">
            <Link to="/app/settings">
              <Settings className="size-4" /> Settings
            </Link>
          </DM.Item>
          <DM.Item onSelect={logout} className="flex h-9 cursor-default items-center gap-2 rounded-md px-2.5 text-body outline-none data-[highlighted]:bg-sunken">
            <LogOut className="size-4" /> Sign out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

export function DemoBanner() {
  const qc = useQueryClient();
  const setMode = useSession((s) => s.setMode);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const navigate = useNavigate();
  const exit = () => {
    resetDemo();
    restoreLiveTransport();
    setMode("live");
    setCreatorId(null);
    qc.clear();
    navigate("/");
  };
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-coral-soft bg-[#fdf3f3] px-4 py-2 text-center text-small text-coral-ink">
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      <span>
        <strong className="font-semibold">Demo workspace.</strong> Every statistic, campaign and commercial term here is fictional and runs only in your browser.
      </span>
      <span className="flex gap-3">
        <Link to="/signup" className="font-semibold underline">
          Create a real account
        </Link>
        <button onClick={exit} className="font-medium underline">
          Exit demo
        </button>
      </span>
    </div>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-canvas/75 md:px-7">
      <MobileNav />
      <Link to="/app" className="lg:hidden" aria-label="KYN home">
        <BrandMark />
      </Link>
      <div className="flex-1" />
      <CreatorSwitcher />
      <UserMenu />
    </header>
  );
}

export function PageFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="mt-2 grid gap-4 md:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

/** Authenticated application shell. Redirects to sign-in or onboarding when needed. */
export function AppShell() {
  const mode = useSession((s) => s.mode);
  const me = useMe();
  const { creators, isLoading } = useActiveCreator();
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);

  if (me.isLoading || (me.data?.user && isLoading)) return <FullPageLoading />;
  if (!me.data?.user) return <Navigate to={mode === "demo" ? "/demo" : `/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!creators.length) return <Navigate to="/onboarding" replace />;

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {mode === "demo" ? <DemoBanner /> : null}
        <TopBar />
        <main id="main" className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 md:px-7 md:py-7">
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <ConsentGate />
    </div>
  );
}

export function FullPageLoading({ label = "Loading your workspace" }: { label?: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <BrandMark animated className="size-10" />
        <p className="text-small text-ink-2">{label}</p>
      </div>
    </div>
  );
}
