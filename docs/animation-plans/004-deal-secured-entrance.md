# 004 — "Deal secured" entrance

- **Status**: DONE
- **Commit**: 800f2b0
- **Severity**: LOW
- **Category**: Missed opportunity (delight, rare)
- **Estimated scope**: 1 file

## Problem

`features/outreach/OpportunityPage.tsx:137` shows the "Deal secured" notice instantly when the stage changes to Secured. This is a rare, high-emotion milestone, so it is the one place in the app that has earned some delight.

## Target

- Wrap the notice in `AnimatePresence initial={false}` + `motion.div`, from `{ opacity: 0, y: 6, scale: 0.98 }` to `{ opacity: 1, y: 0, scale: 1 }`, using `{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }`. On exit: `{ opacity: 0, transition: { duration: 0.15 } }`.
- Add a leading `CheckCircle2` icon that springs in with `{ type: "spring", duration: 0.45, bounce: 0.25, delay: 0.06 }`, from `scale: 0.6, opacity: 0`.
- `initial={false}` stops the animation from replaying when the page loads with the deal already secured.
- With `useReducedMotion()`, use opacity only and no spring.

## Verification

- **Feel check**: move an opportunity to Secured. The notice rises into place and the check icon lands with a small bounce. Reloading shows it already in place, with no animation.
