import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "press inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium select-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white shadow-[0_1px_2px_rgb(74_62_142/0.3)] hover-fine:hover:bg-primary-hover active:bg-primary-press",
        secondary: "bg-surface text-ink border border-line shadow-[0_1px_2px_rgb(41_52_73/0.04)] hover-fine:hover:border-[#c9cfdc] hover-fine:hover:bg-[#fbfbfe]",
        ghost: "text-ink-2 hover-fine:hover:bg-sunken hover-fine:hover:text-ink",
        soft: "bg-primary-soft text-primary hover-fine:hover:bg-[#e4e1f8]",
        danger: "bg-negative text-white hover-fine:hover:bg-[#a33d3d]",
        link: "text-primary underline-offset-4 hover-fine:hover:underline px-0 h-auto",
      },
      size: {
        sm: "h-8 rounded-[7px] px-3 text-small",
        md: "h-9 rounded-input px-3.5 text-body",
        lg: "h-11 rounded-[10px] px-5 text-lead",
        icon: "size-9 rounded-input",
        "icon-sm": "size-8 rounded-[7px]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { loading?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, loading, children, disabled, type = "button", ...props }, ref) {
  return (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

export function ButtonLink({ className, variant, size, ...props }: LinkProps & VariantProps<typeof buttonVariants>) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
