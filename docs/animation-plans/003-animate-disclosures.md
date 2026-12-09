# 003 — Animate native disclosures

- **Status**: DONE
- **Commit**: 800f2b0
- **Severity**: LOW
- **Category**: Missed opportunity (state indication)
- **Estimated scope**: 4 files

## Problem

Native `<details>` sections snap open and push the content below them without any transition:

- `features/discovery/ForecastParts.tsx:142` (the shared `Disclosure`, which holds the forecast evidence and assumptions)
- `features/outreach/DetailsPanel.tsx:441` (completed follow-ups)
- `features/valuation/Sensitivity.tsx:203`

`features/valuation/Results.tsx:107` (the StatusStrip "Limitations" list) is a separate implementation built from a `useState` toggle and a conditional render. Its chevron rotates, but the list itself appears instantly.

## Target

In `styles/index.css`:

```css
@supports (interpolate-size: allow-keywords) {
  :root { interpolate-size: allow-keywords; }
  details::details-content {
    block-size: 0;
    overflow-y: clip;
    opacity: 0;
    transition: block-size 200ms var(--ease-out), opacity 160ms var(--ease-out), content-visibility 200ms allow-discrete;
  }
  details[open]::details-content { block-size: auto; opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  details::details-content { transition: opacity 150ms var(--ease-out), content-visibility 150ms allow-discrete; }
}
```

Browsers without `interpolate-size` still open the section instantly; this is progressive enhancement. Change `Results.tsx` StatusStrip to use the shared `Disclosure` (same title text, "Limitations (n)"), and remove its local `useState`.

## Verification

- **Feel check** (Chromium 131+): on a sponsor's page, open "Evidence and assumptions". The section grows over about 200 ms with the content fading in. Toggling it quickly reverses mid-way without jumping.
- **Done when**: e2e still passes. The tests click on summaries, so they don't depend on the animation.
