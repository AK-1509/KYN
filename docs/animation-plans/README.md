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

## Choreography (relationships between animations)

| Event | Elements and timing | Why |
| --- | --- | --- |
| Landing page load | H1 at 0 ms (600 ms, 10 px rise and the blur clears). Subcopy at 90 ms (550 ms, 8 px). CTAs at 150 ms (500 ms, 6 px). Product planes at 120, 250, 350 and 420 ms, rising 60, 50, 40 and 40 px over 700, 650, 600 and 600 ms. | The headline leads. The planes are a causal pipeline (audience → discovery → conversions → outcome), so their order carries meaning. Gaps shrink (130, 100, 70 ms) so they arrive as a wave rather than one at a time. |
| Onboarding Next/Back | Old step exits over 120 ms, new step enters over 200 ms (`mode="wait"`); the direction is passed through `custom`. | The steps differ in height, so they play in sequence instead of crossfading. Next enters from the right and Back from the left. |
| Discover recommendations, Overview next actions | Decaying stagger of 0, 40, 70, 90, then 100 ms, using `waveDelay` in `lib/motion.ts`. | Plays only when data replaces skeletons (`useArrivesFromSkeleton`). On cached revisits the content is just there, because these surfaces are visited often. |
| Dialogs, sheets, popovers | A single entrance per container; their contents never stagger. | One entrance per container. |

Under reduced motion, every sequence above collapses to an opacity-only appearance with no delays.
