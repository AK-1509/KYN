import { Dialog as D, Popover as P, Select as S, Slider as SL, Switch as SW, Tabs as T, Tooltip as TT } from "radix-ui";
import { Check, ChevronDown, X } from "lucide-react";
import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/* ------------------------------------------------------------------ */
/* Surfaces                                                           */
/* ------------------------------------------------------------------ */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-card border border-line bg-surface shadow-card", className)} {...props} />;
}

export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 px-5 pt-5 pb-3", className)}>
      <div className="min-w-0">
        <h2 className="text-lead font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-small text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-display font-semibold text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-[68ch] text-body text-ink-2">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Badges                                                             */
/* ------------------------------------------------------------------ */

const TONES = {
  neutral: "bg-sunken text-ink-2 border-line-soft",
  primary: "bg-primary-soft text-primary border-[#dcd8f6]",
  positive: "bg-positive-soft text-positive border-[#c9e8da]",
  negative: "bg-negative-soft text-negative border-[#f0cfcf]",
  caution: "bg-caution-soft text-caution border-[#f0dfba]",
  coral: "bg-coral-soft/70 text-coral-ink border-coral-soft",
  sky: "bg-sky-soft text-[#2e5a85] border-sky",
  mint: "bg-mint-soft text-positive border-mint",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center gap-1 rounded-full border px-2 text-micro font-medium whitespace-nowrap [&_svg]:size-3", TONES[tone], className)} {...props}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Form controls                                                      */
/* ------------------------------------------------------------------ */

const fieldBase =
  "w-full rounded-input border border-line bg-surface px-3 text-body text-ink placeholder:text-ink-3 transition-[border-color,box-shadow] duration-150 ease-out hover-fine:hover:border-[#c9cfdc] focus:border-primary focus:shadow-[var(--shadow-focus)] focus:outline-none disabled:bg-sunken disabled:text-ink-3 aria-[invalid=true]:border-negative";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(fieldBase, "h-9", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
});

/** Native select: keyboard- and mobile-friendly; styled to match. */
export const NativeSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function NativeSelect({ className, children, ...props }, ref) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(fieldBase, "h-9 appearance-none pr-8", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
    </div>
  );
});

export function Field({ label, hint, error, children, htmlFor, className }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-small font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-micro text-negative" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-micro text-ink-2">{hint}</p>
      ) : null}
    </div>
  );
}

export function Select({ value, onValueChange, options, placeholder, className, ariaLabel }: { value: string; onValueChange: (v: string) => void; options: { value: string; label: ReactNode }[]; placeholder?: string; className?: string; ariaLabel?: string }) {
  return (
    <S.Root value={value} onValueChange={onValueChange}>
      <S.Trigger aria-label={ariaLabel} className={cn(fieldBase, "inline-flex h-9 items-center justify-between gap-2 text-left", className)}>
        <S.Value placeholder={placeholder} />
        <S.Icon>
          <ChevronDown className="size-4 text-ink-3" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={6} className="kyn-pop z-50 max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-line bg-surface p-1 shadow-raised">
          <S.Viewport>
            {options.map((o) => (
              <S.Item key={o.value} value={o.value} className="relative flex h-8 cursor-default items-center rounded-md pr-8 pl-2.5 text-body text-ink outline-none select-none data-[highlighted]:bg-sunken data-[state=checked]:font-medium">
                <S.ItemText>{o.label}</S.ItemText>
                <S.ItemIndicator className="absolute right-2">
                  <Check className="size-4 text-primary" />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

export function Switch({ checked, onCheckedChange, id, ariaLabel }: { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string; ariaLabel?: string }) {
  return (
    <SW.Root id={id} aria-label={ariaLabel} checked={checked} onCheckedChange={onCheckedChange} className="relative h-5 w-9 shrink-0 rounded-full bg-[#cfd5e1] transition-colors duration-150 data-[state=checked]:bg-primary">
      <SW.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-[var(--ease-out)] data-[state=checked]:translate-x-[18px]" />
    </SW.Root>
  );
}

export function Slider({ value, onValueChange, min, max, step, ariaLabel, className }: { value: number; onValueChange: (v: number) => void; min: number; max: number; step: number; ariaLabel: string; className?: string }) {
  return (
    <SL.Root value={[value]} onValueChange={(v) => onValueChange(v[0] ?? value)} min={min} max={max} step={step} className={cn("relative flex h-5 w-full touch-none items-center select-none", className)}>
      <SL.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-line-soft">
        <SL.Range className="absolute h-full rounded-full bg-primary" />
      </SL.Track>
      <SL.Thumb aria-label={ariaLabel} className="block size-4 rounded-full border-2 border-primary bg-white shadow-[0_1px_3px_rgb(41_52_73/0.25)] transition-transform duration-150 hover-fine:hover:scale-110 focus-visible:shadow-[var(--shadow-focus)] focus-visible:outline-none" />
    </SL.Root>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs                                                               */
/* ------------------------------------------------------------------ */

export const Tabs = T.Root;
export const TabsContent = T.Content;
export function TabsList({ tabs, className }: { tabs: { value: string; label: ReactNode }[]; className?: string }) {
  return (
    <T.List className={cn("inline-flex h-9 items-center gap-1 rounded-input bg-sunken p-1", className)}>
      {tabs.map((t) => (
        <T.Trigger key={t.value} value={t.value} className="inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-small font-medium text-ink-2 transition-colors duration-150 hover-fine:hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_2px_rgb(41_52_73/0.08)]">
          {t.label}
        </T.Trigger>
      ))}
    </T.List>
  );
}

/* ------------------------------------------------------------------ */
/* Overlays                                                           */
/* ------------------------------------------------------------------ */

export const TooltipProvider = TT.Provider;
export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TT.Root>
      <TT.Trigger asChild>{children}</TT.Trigger>
      <TT.Portal>
        <TT.Content side={side} sideOffset={6} collisionPadding={12} className="kyn-tip z-50 max-w-72 rounded-md bg-ink px-2.5 py-1.5 text-micro leading-snug text-white shadow-raised">
          {content}
        </TT.Content>
      </TT.Portal>
    </TT.Root>
  );
}

export function Popover({ trigger, children, align = "start", className }: { trigger: ReactNode; children: ReactNode; align?: "start" | "center" | "end"; className?: string }) {
  return (
    <P.Root>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content align={align} sideOffset={6} collisionPadding={12} className={cn("kyn-pop z-50 w-80 rounded-[10px] border border-line bg-surface p-4 shadow-raised", className)}>
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, footer, className }: { open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="kyn-overlay fixed inset-0 z-50 bg-[rgb(41_52_73/0.32)]" />
        <D.Content className={cn("kyn-dialog fixed top-1/2 left-1/2 z-50 flex max-h-[min(90vh,760px)] w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] border border-line bg-surface shadow-raised", className)}>
          <div className="flex items-start justify-between gap-4 px-6 pt-5">
            <div>
              <D.Title className="text-title font-semibold text-ink">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-small text-ink-2">{description}</D.Description> : <D.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</D.Description>}
            </div>
            <D.Close className="press -mr-2 rounded-md p-1.5 text-ink-3 hover-fine:hover:bg-sunken hover-fine:hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-line-soft px-6 py-4">{footer}</div> : null}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Right-side panel for comparison and detail views. */
export function Sheet({ open, onOpenChange, title, description, children, footer, width = "max-w-xl" }: { open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; width?: string }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="kyn-overlay fixed inset-0 z-50 bg-[rgb(41_52_73/0.24)]" />
        <D.Content className={cn("kyn-sheet fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-raised", width)}>
          <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-4">
            <div className="min-w-0">
              <D.Title className="text-title font-semibold text-ink">{title}</D.Title>
              {description ? <D.Description className="mt-0.5 text-small text-ink-2">{description}</D.Description> : <D.Description className="sr-only">Details</D.Description>}
            </div>
            <D.Close className="press -mr-2 rounded-md p-1.5 text-ink-3 hover-fine:hover:bg-sunken hover-fine:hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-line-soft px-6 py-4">{footer}</div> : null}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                           */
/* ------------------------------------------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} aria-hidden />;
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon ? <div className="mb-4 grid size-11 place-items-center rounded-[10px] bg-primary-soft text-primary [&_svg]:size-5">{icon}</div> : null}
      <h3 className="text-lead font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-[46ch] text-small text-ink-2">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-[#f0cfcf] bg-negative-soft/50 px-6 py-8 text-center">
      <p className="text-body font-medium text-negative">{message}</p>
      {onRetry ? (
        <button className="press text-small font-medium text-ink underline underline-offset-4" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Notice({ tone = "neutral", icon, children, className }: { tone?: "neutral" | "caution" | "primary" | "positive" | "negative"; icon?: ReactNode; children: ReactNode; className?: string }) {
  const map = {
    neutral: "bg-sunken border-line-soft text-ink-2",
    caution: "bg-caution-soft border-[#f0dfba] text-caution",
    primary: "bg-primary-soft border-[#dcd8f6] text-[#43398a]",
    positive: "bg-positive-soft border-[#c9e8da] text-positive",
    negative: "bg-negative-soft border-[#f0cfcf] text-negative",
  };
  return (
    <div className={cn("flex items-start gap-2.5 rounded-input border px-3.5 py-2.5 text-small [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", map[tone], className)}>
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Kpi({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-small text-ink-2">{label}</div>
      <div className="tnum mt-1 text-kpi font-semibold text-ink">{value}</div>
      {sub ? <div className="mt-1 text-micro text-ink-2">{sub}</div> : null}
    </div>
  );
}
