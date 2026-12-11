# Design system

Tokens live in `apps/web/src/styles/index.css` (Tailwind v4 `@theme`), and components in `apps/web/src/components/`. The product is a dense analytical tool, so the system favours calm surfaces, tabular numbers and clear evidence labels over decoration.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `canvas` / `surface` / `sunken` | `#f7f8fc` / `#ffffff` / `#f1f3f9` | Page, cards, wells |
| `ink` / `ink-2` / `ink-3` | `#293449` / `#536176` / `#606e83` | Text hierarchy. Both secondary inks meet WCAG AA (4.5:1) on every surface, checked by axe in `e2e/established.spec.ts` |
| `line` / `line-soft` | `#dde2ec` / `#e9ecf3` | Borders and dividers |
| `primary` (+ hover, press, soft) | `#6254b5` | Primary actions, links, focus ring |
| `lavender`, `mint`, `sky`, `coral` (+ soft) | pastel set | Brand marks, funnel stages, category tints. Never the only carrier of meaning |
| `positive` / `negative` / `caution` (+ soft) | `#237a60` / `#b84747` / `#8a5a12` | Status text and notices. Text colours meet WCAG AA on their soft backgrounds |

## Type

Inter Variable with `tnum` (tabular numbers) for every figure.

| Token | Size / line height |
| --- | --- |
| `display` | 26 / 32, −0.02em |
| `title` | 18 / 26 |
| `lead` | 15 / 22 |
| `body` | 14 / 21 |
| `small` | 13 / 19 |
| `micro` | 12 / 16 |
| `kpi` | 32 / 38, −0.02em |

## Shape and depth

Cards use a 12 px radius and inputs 8 px. Shadows are `card` (resting), `raised` (popovers, sheets) and `focus` (a 3 px primary ring). Hover effects are gated behind `hover-fine:` (`@media (hover: hover) and (pointer: fine)`), so touch devices never get stuck hover states.

## Components

- `components/ui/button.tsx`: variants are primary, secondary, ghost, soft, danger and link; sizes sm, md, lg and icon. Buttons have a loading state, and the `press` class gives press feedback.
- `components/ui/primitives.tsx`: Card, CardHeader, PageHeader, Badge, Field, Select, Switch, Slider, TabsList, Tooltip, Popover, Dialog, Sheet, Skeleton, EmptyState, ErrorState, Notice, Kpi.
- `components/kyn/index.tsx` holds the domain components:
  - **BrandMark** and **Logo**.
  - **EvidenceBadge**: every number carries its evidence class (Creator observed → Unavailable).
  - **ForecastStatusBadge**: Forecast / Scenario / Needs more data.
  - **ProgramStatusBadge**.
  - **FictionalBadge**: required on every demo record.
  - **FunnelBars**: log-scaled stage bars.
  - **ExpectedValue**: never shows earnings without their status.
  - **Term**: an inline glossary tooltip.
- `features/discovery/ForecastParts.tsx` → `Disclosure`: a native `<details>`, used for evidence and limitations.

## Motion

Motion is restrained. It is used for feedback, spatial continuity and the occasional rare milestone. Everything is in `docs/animation-plans/`, and the key rules are:

- **Curves**: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for entering and UI response; `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for on-screen movement; `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` for sheets and drawers. The same curve is `EASE_OUT` in `lib/motion.ts` for Motion.
- **Durations**: press 160 ms, tooltips 140 ms, popovers 180 ms in and 120 ms out, dialogs 220 ms and 140 ms, sheets 320 ms and 200 ms, disclosures 200 ms. Exits are always faster than entrances.
- **Origin**: popovers grow from their trigger (Radix transform-origin variables). Dialogs stay centred.
- **Lists**: stagger only when data replaces skeletons (`useArrivesFromSkeleton`), with decaying delays (`waveDelay`: 0, 40, 70, 90, then 100 ms). Cached revisits don't animate.
- **Data**: numbers change through a 220 ms tween (`Tween`). Funnel bars stagger only on first paint and then settle in 200 ms. Charts don't animate for decoration.
- **Reduced motion**: movement is removed and opacity is kept (150 ms fades). Choreography collapses into a single appearance.

## Accessibility

- Visible focus rings (`shadow-focus`) on every interactive element. Keyboard access everywhere: dialogs trap focus, and disclosures are native.
- Colour is never the only signal. Status badges carry text, and funnel stages carry labels.
- Tables scroll horizontally inside their own container at small widths. Visual QA checks for zero page-level horizontal overflow at 390, 768, 1280, 1440 and 1920 px.
- Outreach defaults to the list view on screens ≤ 767 px, where a drag-and-drop board is impractical.
