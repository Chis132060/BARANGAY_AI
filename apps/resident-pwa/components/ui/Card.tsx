import { HTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "outline" | "ghost";
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}

/**
 * Standardized Card component for consistent container styling
 * - Proper padding and spacing across all screen sizes
 * - Responsive design for mobile-first approach
 * - Optional interactive states for clickable cards
 */
const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      variant = "default",
      padding = "md",
      interactive = false,
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "rounded-card bg-white transition-shadow";

    const variants = {
      default: "border border-slate-100 shadow-card",
      outline: "border border-slate-200",
      ghost: "border-none shadow-none",
    };

    const paddings = {
      none: "p-0",
      sm: "p-3",
      md: "p-4",
      lg: "p-5 sm:p-6",
    };

    const interactiveStyles = interactive
      ? "cursor-pointer hover:shadow-lg active:scale-[0.98] transition-all"
      : "";

    return (
      <div
        ref={ref}
        className={cn(
          baseStyles,
          variants[variant],
          paddings[padding],
          interactiveStyles,
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";

export { Card };
