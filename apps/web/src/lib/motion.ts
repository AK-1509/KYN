import { useState } from "react";

/** The shared ease-out curve (matches `--ease-out` in styles/index.css). */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * Decaying stagger for product UI: the first items step apart, later ones arrive with the last step,
 * so a group never takes longer than ~100ms of delay however long it is.
 */
const WAVE = [0, 0.04, 0.07, 0.09, 0.1];
export function waveDelay(i: number): number {
  return WAVE[Math.min(i, WAVE.length - 1)]!;
}

/**
 * True when this mount started without data (skeletons were shown), so arriving content earns an
 * entrance. Cached revisits render settled: frequent surfaces should not replay a stagger.
 */
export function useArrivesFromSkeleton(hasData: boolean): boolean {
  const [animate] = useState(() => !hasData);
  return animate;
}
