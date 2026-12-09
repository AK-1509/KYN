# 002 — Funnel bars retarget fast while editing assumptions

- **Status**: DONE
- **Commit**: 800f2b0
- **Severity**: MEDIUM
- **Category**: Purpose & frequency, easing & duration
- **Estimated scope**: 1 file, ~8 lines

## Problem

`apps/web/src/components/kyn/index.tsx:174`, inside `FunnelBars`:

```tsx
transition={{ duration: 0.5, delay: reduce ? 0 : 0.05 * i, ease: [0.23, 1, 0.32, 1] }}
```

The 500 ms staggered reveal suits the first paint. On Analyze, though, the forecast refetches whenever an assumption changes (debounced at 150 ms). Every edit then replays a 500 ms animation with a stagger of up to 250 ms on data the user is actively reading, so the bars trail the numbers beside them.

## Target

- First mount: unchanged (0.5 s, staggered by `0.05 * i`, `ease [0.23, 1, 0.32, 1]`).
- After mount: `{ duration: 0.2, delay: 0, ease: [0.23, 1, 0.32, 1] }`, so the bars settle together with the numbers.

Track mount with a `useRef` that a `useEffect` flips after the first commit.

## Verification

- **Feel check**: on Analyze, drag or type in the click-through rate. The bars should keep pace with the numbers, with no visible cascade. Reloading the page still shows the staggered reveal.
