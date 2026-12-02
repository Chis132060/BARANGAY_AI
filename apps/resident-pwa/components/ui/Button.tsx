import { ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils/cn";
import { Loader2 } from "lucide-react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  fullWidth?: boolean;
}

/**
 * Standardized Button component with consistent sizing, spacing, and touch targets
 * - Meets iOS (44px) and Android (48px) minimum touch target guidelines
 * - Consistent hover, focus, and active states
 * - Accessible with proper ARIA attributes
 */
const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      fullWidth = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "inline-flex items-center justify-center gap-2 font-semibold rounded-button transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:pointer-events-none";

    const variants = {
      primary:
        "bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-brand-600 active:bg-brand-800",
      secondary:
        "bg-slate-100 text-slate-900 hover:bg-slate-200 focus-visible:outline-slate-600 active:bg-slate-300",
      outline:
        "border-2 border-brand-600 text-brand-600 hover:bg-brand-50 focus-visible:outline-brand-600 active:bg-brand-100",
      ghost:
        "text-slate-700 hover:bg-slate-100 focus-visible:outline-slate-600 active:bg-slate-200",
      danger:
        "bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600 active:bg-red-800",
    };

    const sizes = {
      sm: "min-h-touch px-3 py-2 text-sm",
      md: "min-h-touch-android px-4 py-2.5 text-base",
      lg: "min-h-touch-android px-6 py-3 text-lg",
    };

    return (
      <button
        ref={ref}
        className={cn(
          baseStyles,
          variants[variant],
          sizes[size],
          fullWidth && "w-full",
          className
        )}
        disabled={disabled || loading}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";

export { Button };
