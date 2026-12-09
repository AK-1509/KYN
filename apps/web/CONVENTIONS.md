# KYN web conventions

Read this before building a page. The look is fixed by the spec (pastel, calm, data-dense SaaS in the
spirit of Social Blade × Attio × Stripe). Pages are **Operate** surfaces: standard controls, dense but
readable, no decorative cards, no eyebrow/kicker labels above headings, no gradient text, no emoji.

## Stack
React 19, React Router 7 (`react-router`), TanStack Query 5, Zustand, Tailwind v4 (tokens in
`src/styles/index.css`), Radix (`radix-ui` unified package), Motion (`motion/react`), Recharts 3,
dnd-kit, Papa Parse, sonner toasts, lucide-react icons. Path alias `@/` → `src/`.

## Tokens (Tailwind classes)
- Colors: `bg-canvas` `bg-surface` `bg-sunken` `text-ink` `text-ink-2` `text-ink-3` `border-line`
  `border-line-soft` `bg-primary` `text-primary` `bg-primary-soft` `bg-lavender(-soft)` `bg-coral(-soft)`
  `text-coral-ink` `bg-mint(-soft)` `bg-sky(-soft)` `text-positive` `bg-positive-soft` `text-negative`
  `bg-negative-soft` `text-caution` `bg-caution-soft`.
- Type: `text-display` (26 page title) `text-title` (18 section) `text-lead` (15 card heading)
  `text-body` (14) `text-small` (13, tables) `text-micro` (12 metadata) `text-kpi` (32). Numbers:
  add `tnum` for tabular numerals on every financial/count figure.
- Radius: `rounded-card` (12) `rounded-input` (8). Shadows: `shadow-card`, `shadow-raised`.
- Hover effects only via `hover-fine:hover:` (gated to fine pointers). Pressables get `press`.
- Table rows 56px high (`h-14`), table text `text-small`. Tables scroll horizontally in an
  `overflow-x-auto` wrapper on small screens, or switch to a stacked card list below `md`.
- Spacing on 4/8 px steps. Content padding comes from the shell; don't add page-level padding.

## Components
- `@/components/ui/button`: `Button` (variants primary/secondary/ghost/soft/danger/link; sizes
  sm/md/lg/icon/icon-sm; `loading` prop), `ButtonLink` (router Link styled as a button), `buttonVariants`.
- `@/components/ui/primitives`: `Card`, `CardHeader`, `PageHeader`, `Badge` (tones), `Input`,
  `Textarea`, `NativeSelect`, `Select` (Radix), `Field`, `Switch`, `Slider`, `Tabs`/`TabsList`/
  `TabsContent`, `Tooltip`, `Popover`, `Dialog`, `Sheet` (right side drawer), `Skeleton`,
  `EmptyState`, `ErrorState`, `Notice`, `Kpi`.
- `@/components/kyn`: `BrandMark`, `Logo`, `EvidenceBadge`, `ForecastStatusBadge`,
  `ProgramStatusBadge`, `FictionalBadge`, `FunnelBars` (the signature funnel visual), `StageSourceNote`,
  `ExpectedValue`, `Term` (dotted-underline term with a definition tooltip), `familyTitle`.
- Toasts: `import { toast } from "sonner"`.
- Don't edit files under `src/components/ui`, `src/components/kyn/index.tsx`, `src/hooks/queries.ts`,
  `src/lib/*`, `src/layouts/*`, `src/main.tsx` (shared, owned by the lead). Put new components in your
  feature folder (`src/features/<feature>/…`). If a shared change is truly required, describe it in
  your report instead of making it.

## Data
- `import { api, qs } from "@/lib/api"`: `api.get/post/patch/del<T>(path, body)` against `/api`. In
  the demo workspace the same calls run against the in-browser API. Never call `fetch` directly.
- Hooks in `@/hooks/queries`: `useMe`, `useCreators`, `useActiveCreator()` → `{ creator }`,
  `useHitlist(creatorId, sort)`, `useAddToHitlist(creatorId)`, `useKey(...parts)` (ALWAYS build query
  keys with this so demo/live caches never mix), `useInvalidate()` (`invalidate("hitlist")`),
  `errorMessage(e)`.
- Types in `@/lib/types` (`Forecast`, `SponsorSummary`, `HitlistItem`, `Creator`, …). Engine types
  from `@kyn/intelligence`, labels/enums/schemas from `@kyn/shared` (e.g. `PIPELINE_STAGE_LABELS`,
  `EVIDENCE_TEXT`, `CONVERSION_FAMILY_LABELS`, `TEMPLATE_LABELS`, `VERTICAL_LABELS`, `formatMoney`).
- Read the API route handlers in `apps/api/src/routes/*.ts` for exact request/response shapes. Money is
  integer minor units + ISO currency; format with `money(minor, currency)` from `@/lib/format` (also
  `pct`, `num`, `dateShort`, `relativeDays`, `formatCompact`).
- Workspace mode: `useSession((s) => s.mode)` is `"live"` or `"demo"`. In demo, all sponsor/program
  records with `isFictional` must show `FictionalBadge`; never present demo numbers as real.

## Honesty rules (hard, from the spec)
- Every forecast shows its status (`ForecastStatusBadge`) and evidence (`EvidenceBadge`) and links to
  the explanation. Unavailable earnings render as "Unavailable" with the reason, never `$0`.
- Never sum hypothetical forecasts across sponsors into a "pipeline revenue" total. Secured/actual
  money is shown separately from hypothetical forecasts.
- Never mix conversion families in one ranking (sales, subscriptions, leads, installs are separate).
- Never mark an outreach message as sent unless the creator explicitly confirms it.
- Scenario ranges that are hypothetical (±50%) must be labeled hypothetical.

## Motion
150–250 ms, `ease-[var(--ease-out)]` (cubic-bezier(0.23,1,0.32,1)); exits faster than enters. Animate
transform/opacity only. No animation on keyboard-initiated actions or high-frequency hovers beyond color.
Respect reduced motion (`useReducedMotion` from motion/react; CSS already clamps). Stagger list entry
30–50 ms at most, never blocking interaction. Numbers that change on slider input may tween
(≤250 ms). Chart updates: Recharts `isAnimationActive` with ~250 ms duration.

## States
Every data view has loading (Skeleton shaped like the content), empty (EmptyState that teaches the
next action with a working button), and error (ErrorState with retry) states. Every control works.
Accessible labels on icon-only buttons; keyboard reachable; visible focus.
