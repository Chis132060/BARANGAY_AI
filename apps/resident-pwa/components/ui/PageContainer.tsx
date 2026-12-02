import { HTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils/cn";

export interface PageContainerProps extends HTMLAttributes<HTMLDivElement> {
  noPadding?: boolean;
  spacing?: "compact" | "normal" | "relaxed";
}

/**
 * Standardized page container with consistent padding and spacing
 * - Responsive padding that adapts to screen size
 * - Accounts for safe areas on iOS and Android
 * - Consistent spacing between sections
 */
const PageContainer = forwardRef<HTMLDivElement, PageContainerProps>(
  (
    {
      className,
      noPadding = false,
      spacing = "normal",
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles = "resident-screen w-full";

    const paddings = noPadding
      ? "p-0"
      : "px-4 py-4 pb-safe sm:px-6";

    const spacings = {
      compact: "space-y-4",
      normal: "space-y-6",
      relaxed: "space-y-8",
    };

    return (
      <div
        ref={ref}
        className={cn(
          baseStyles,
          paddings,
          !noPadding && spacings[spacing],
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

PageContainer.displayName = "PageContainer";

export { PageContainer };
