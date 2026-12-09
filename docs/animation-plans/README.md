# Animation plans

These plans came from an `improve-animations` audit of `apps/web/src` at commit `800f2b0`.

The audit's starting point: the existing motion is mostly right. Every pressable element has press feedback (`.press`, scale 0.97 over 160 ms). Overlays grow from the element that opened them. Exits are faster than entrances. Easing comes from the shared tokens (`--ease-out`, `--ease-in-out`, `--ease-drawer`). Lists use transitions that can be interrupted.

| # | Plan | Severity | Category | Status |
| --- | --- | --- | --- | --- |
| 001 | [Reduced-motion fallbacks actually play](001-reduced-motion-fallbacks.md) | MEDIUM | Accessibility | DONE |
| 002 | [Funnel bars retarget fast while editing](002-funnel-bars-retarget.md) | MEDIUM | Purpose & frequency | DONE |
| 003 | [Animate native disclosures](003-animate-disclosures.md) | LOW | Missed opportunity | DONE |
| 004 | [Deal secured entrance](004-deal-secured-entrance.md) | LOW | Missed opportunity (delight) | DONE |

Execution order: plans 001 → 002 → 003 → 004. Plans 001 and 003 both edit `styles/index.css`; none of the plans depend on another.

## Rejected (deliberately no motion)

- **Route transitions**: core navigation is used many times a day, so it stays instant.
- **Longer or staggered count-ups on forecast KPI numbers**: people read these while editing. The existing `Tween` (220 ms, `--ease-out`, skipped under reduced motion) is short enough to show the change without delaying the reading, so it stays as it is.
- **Staggering "Show more" on Discover**: people browse that list often, so the new rows appear at once.
- **Inline morph on the "Copy" button**: a toast already confirms the copy.
- **Hold-to-confirm on account deletion**: a dialog that requires typing `DELETE` already guards it.
