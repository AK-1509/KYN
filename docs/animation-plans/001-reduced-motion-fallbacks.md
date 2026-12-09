# 001 — Make the reduced-motion overlay fallbacks actually play

- **Status**: DONE
- **Commit**: 800f2b0
- **Severity**: MEDIUM
- **Category**: Accessibility
- **Estimated scope**: 1 file, ~10 lines

## Problem

`apps/web/src/styles/index.css:154` sets a global reduced-motion rule:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 1ms !important; … }
}
```

`apps/web/src/styles/index.css:246` intends to give overlays a gentler fallback instead of no motion:

```css
@media (prefers-reduced-motion: reduce) {
  .kyn-sheet[data-state="open"], .kyn-dialog[data-state="open"], .kyn-pop[data-state="open"] {
    animation: kyn-fade-in 150ms ease;
  }
}
```

That fallback has no `!important`, so the global `!important` rule wins and the 150 ms fade collapses to 1 ms. The closing states still run their translate keyframes, also at 1 ms. Overlays end up popping in and out, when reduced motion should mean gentler motion, not none.

## Target

```css
@media (prefers-reduced-motion: reduce) {
  .kyn-sheet[data-state="open"], .kyn-drawer-left[data-state="open"],
  .kyn-dialog[data-state="open"], .kyn-pop[data-state="open"] {
    animation: kyn-fade-in 150ms var(--ease-out) !important;
  }
  .kyn-sheet[data-state="closed"], .kyn-drawer-left[data-state="closed"],
  .kyn-dialog[data-state="closed"], .kyn-pop[data-state="closed"] {
    animation: kyn-fade-out 120ms var(--ease-out) forwards !important;
  }
}
```

When both rules carry `!important`, the more specific selector (class plus attribute) beats `*`.

## Verification

- **Mechanical**: `pnpm --filter @kyn/web build` succeeds.
- **Feel check**: in DevTools Rendering, emulate `prefers-reduced-motion: reduce`. Open the mobile nav drawer, a dialog and a select. Each one fades in about 150 ms without moving, and fades out about 120 ms.
