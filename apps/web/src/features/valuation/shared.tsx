import { minorPerMajor, toMinor } from "@kyn/shared";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

/** Debounces a value. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * A number that tweens to its new value (≤250 ms, ease-out). Renders through a motion value, so
 * the surrounding component doesn't re-render per frame. Reduced motion snaps instantly.
 */
export function Tween({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const fmt = useRef(format);
  fmt.current = format;
  const text = useTransform(mv, (v) => fmt.current(v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.22, ease: [0.23, 1, 0.32, 1] });
    return () => controls.stop();
  }, [value, reduce, mv]);
  // Callers pass a `key` that changes when the formatter's meaning changes (e.g. currency).
  return <motion.span className={cn("tnum", className)}>{text}</motion.span>;
}

/** Major-unit string for a minor amount, for editable money inputs. */
export function minorToInput(minor: number | null | undefined, currency: string): string {
  if (minor == null || !Number.isFinite(minor)) return "";
  const major = minor / minorPerMajor(currency);
  return String(Math.round(major * 100) / 100);
}

export function parseMajorToMinor(s: string, currency: string): number | null {
  const clean = s.replace(/[$£€,\s]/g, "");
  if (clean === "") return null;
  const n = Number(clean);
  if (!Number.isFinite(n) || n < 0) return null;
  return toMinor(n, currency);
}

/**
 * Text input that edits a number, keeps the user's in-progress text while focused, and commits
 * only parseable values. `toText`/`fromText` convert between the stored value and the display.
 */
export function NumberInput({
  value,
  onCommit,
  toText,
  fromText,
  suffix,
  prefix,
  className,
  ...rest
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  toText: (v: number | null) => string;
  fromText: (s: string) => number | null | undefined;
  suffix?: string;
  prefix?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "prefix">) {
  const [text, setText] = useState(() => toText(value));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!focused) setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);
  return (
    <div className={cn("relative", className)}>
      {prefix ? <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-small text-ink-3">{prefix}</span> : null}
      <Input
        {...rest}
        inputMode="decimal"
        value={text}
        aria-invalid={invalid || undefined}
        className={cn("tnum text-right", prefix ? "pl-6" : "", suffix ? (suffix.length > 2 ? "pr-12" : suffix.length > 1 ? "pr-9" : "pr-7") : "")}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          setInvalid(false);
          rest.onBlur?.(e);
        }}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value.trim() === "") {
            setInvalid(false);
            return;
          }
          const v = fromText(e.target.value);
          if (v === undefined) setInvalid(true);
          else {
            setInvalid(false);
            onCommit(v);
          }
        }}
      />
      {suffix ? <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-small text-ink-3">{suffix}</span> : null}
    </div>
  );
}

/** Percent text ↔ probability helpers. */
export const pctText = (p: number | null, digits = 2) => (p == null ? "" : String(Math.round(p * 100 * 10 ** digits) / 10 ** digits));
export function parsePct(s: string, max = 100): number | undefined {
  const n = Number(s.replace(/[%\s,]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > max) return undefined;
  return n / 100;
}
