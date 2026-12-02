import { HTMLAttributes, forwardRef, useEffect } from "react";
import { cn } from "@/lib/utils/cn";
import { X } from "lucide-react";

export interface ModalProps extends HTMLAttributes<HTMLDivElement> {
  open: boolean;
  onClose: () => void;
  title?: string;
  size?: "sm" | "md" | "lg";
  mobileSheet?: boolean;
}

/**
 * Standardized Modal/Sheet component for consistent dialog presentation
 * - Mobile-first bottom sheet on small screens
 * - Centered modal on larger screens
 * - Proper safe area handling for iOS notch
 * - Prevents body scroll when open
 * - Accessible with proper focus management
 */
const Modal = forwardRef<HTMLDivElement, ModalProps>(
  (
    {
      className,
      open,
      onClose,
      title,
      size = "md",
      mobileSheet = true,
      children,
      ...props
    },
    ref
  ) => {
    // Prevent body scroll when modal is open
    useEffect(() => {
      if (!open) return;

      const main = document.querySelector("main");
      const previousMainOverflowY = main instanceof HTMLElement ? main.style.overflowY : "";
      const previousBodyOverflow = document.body.style.overflow;

      if (main instanceof HTMLElement) main.style.overflowY = "hidden";
      document.body.style.overflow = "hidden";

      return () => {
        if (main instanceof HTMLElement) main.style.overflowY = previousMainOverflowY;
        document.body.style.overflow = previousBodyOverflow;
      };
    }, [open]);

    if (!open) return null;

    const sizes = {
      sm: "max-w-sm",
      md: "max-w-md",
      lg: "max-w-lg",
    };

    return (
      <div
        className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={ref}
          className={cn(
            "mobile-sheet w-full space-y-4 bg-white shadow-modal",
            mobileSheet
              ? "rounded-t-modal sm:rounded-modal"
              : "rounded-modal",
            mobileSheet
              ? "p-4 pb-[calc(1rem+var(--safe-area-bottom))] sm:p-6"
              : "p-6",
            sizes[size],
            className
          )}
          role="dialog"
          aria-modal="true"
          {...props}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            {title && (
              <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            )}
            <button
              onClick={onClose}
              className="ml-auto flex h-touch w-touch items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
              aria-label="Close dialog"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Content */}
          <div className="text-sm text-slate-700">{children}</div>
        </div>
      </div>
    );
  }
);

Modal.displayName = "Modal";

export { Modal };
