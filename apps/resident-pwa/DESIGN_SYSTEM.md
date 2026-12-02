# Barangay AI Design System

**Version:** 1.0.0  
**Last Updated:** 2025-01-02

This design system ensures consistent UI/UX across the Resident PWA on both iOS and Android platforms.

---

## Table of Contents

1. [Design Principles](#design-principles)
2. [Color System](#color-system)
3. [Typography](#typography)
4. [Spacing](#spacing)
5. [Touch Targets](#touch-targets)
6. [Components](#components)
7. [Platform-Specific Considerations](#platform-specific-considerations)
8. [Accessibility](#accessibility)

---

## Design Principles

### Mobile-First
All components are designed for mobile devices first, with progressive enhancement for larger screens.

### Cross-Platform Consistency
Identical experience on iOS Safari and Android Chrome, respecting platform conventions.

### Accessibility by Default
All components meet WCAG 2.1 AA standards with proper ARIA attributes and keyboard navigation.

### Touch-Optimized
Minimum touch target sizes ensure easy interaction on all devices.

---

## Color System

### Brand Colors
```css
--brand-50:  #eff6ff  /* Lightest tint */
--brand-100: #dbeafe
--brand-200: #bfdbfe
--brand-300: #93c5fd
--brand-400: #60a5fa
--brand-500: #3b82f6  /* Primary */
--brand-600: #2563eb  /* Primary Dark */
--brand-700: #1d4ed8
--brand-800: #1e40af
--brand-900: #1e3a8a  /* Darkest shade */
```

### Semantic Colors
```css
/* Success */
--success-50:  #f0fdf4
--success-500: #22c55e
--success-700: #15803d

/* Warning */
--warning-50:  #fffbeb
--warning-500: #f59e0b
--warning-700: #b45309

/* Danger/Error */
--danger-50:  #fef2f2
--danger-500: #ef4444
--danger-700: #b91c1c

/* Info */
--info-50:  #eff6ff
--info-500: #3b82f6
--info-700: #1d4ed8
```

### Neutral Grays
```css
--slate-50:  #f8fafc
--slate-100: #f1f5f9
--slate-200: #e2e8f0
--slate-300: #cbd5e1
--slate-400: #94a3b8
--slate-500: #64748b
--slate-600: #475569
--slate-700: #334155
--slate-800: #1e293b
--slate-900: #0f172a
```

---

## Typography

### Font Family
```css
font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
```

### Type Scale
| Token | Size | Line Height | Usage |
|-------|------|-------------|-------|
| `text-xs` | 12px (0.75rem) | 16px (1rem) | Fine print, captions |
| `text-sm` | 14px (0.875rem) | 20px (1.25rem) | Secondary text, helper text |
| `text-base` | 16px (1rem) | 24px (1.5rem) | Body text, default |
| `text-lg` | 18px (1.125rem) | 28px (1.75rem) | Emphasized text |
| `text-xl` | 20px (1.25rem) | 28px (1.75rem) | Section headings |
| `text-2xl` | 24px (1.5rem) | 32px (2rem) | Page titles |

### Font Weights
| Token | Weight | Usage |
|-------|--------|-------|
| `font-normal` | 400 | Body text |
| `font-medium` | 500 | Subtle emphasis |
| `font-semibold` | 600 | Buttons, labels |
| `font-bold` | 700 | Headings, strong emphasis |
| `font-extrabold` | 800 | Titles, hero text |

### Best Practices
- **Minimum size:** 12px (text-xs) for readability
- **Body text:** Use `text-base` (16px) to prevent iOS zoom on input focus
- **Headings:** Use semantic HTML (`<h1>`, `<h2>`, etc.) with appropriate text-* classes
- **Line height:** Maintain 1.5x ratio for optimal readability

---

## Spacing

### Spacing Scale
```css
0   = 0px
0.5 = 2px
1   = 4px
1.5 = 6px
2   = 8px
2.5 = 10px
3   = 12px
4   = 16px
5   = 20px
6   = 24px
8   = 32px
10  = 40px
12  = 48px
16  = 64px
```

### Common Patterns
```tsx
// Container padding
<div className="px-4 py-4 pb-safe">

// Card spacing
<div className="p-4 space-y-3">

// Section gaps
<div className="space-y-6">
```

### Safe Areas (iOS Notch / Android Navigation)
```css
--safe-area-top: env(safe-area-inset-top, 0px);
--safe-area-bottom: env(safe-area-inset-bottom, 0px);
--safe-area-left: env(safe-area-inset-left, 0px);
--safe-area-right: env(safe-area-inset-right, 0px);
```

**Usage:**
```tsx
// Bottom padding for content above navigation
<div className="pb-safe">

// Full safe area coverage
<div style={{
  paddingTop: 'var(--safe-area-top)',
  paddingBottom: 'var(--safe-area-bottom)',
  paddingLeft: 'var(--safe-area-left)',
  paddingRight: 'var(--safe-area-right)',
}}>
```

---

## Touch Targets

### Platform Guidelines
- **iOS:** 44x44px minimum (Apple Human Interface Guidelines)
- **Android:** 48x48dp minimum (Material Design)

### Implementation
```tsx
// Tailwind classes
className="min-h-touch"          // 44px (iOS)
className="min-h-touch-android"  // 48px (Android)
className="min-w-touch"          // 44px
```

### Button Sizing
```tsx
<Button size="sm">   // 44px height minimum
<Button size="md">   // 48px height (default)
<Button size="lg">   // 52px height
```

### Exceptions
- Icon-only buttons must have adequate padding: `p-2.5` minimum
- Links in dense text can be smaller but should have `py-2` for vertical target
- Form inputs must be at least 48px tall to prevent iOS zoom

---

## Components

### Button
```tsx
import { Button } from "@/components/ui";

<Button variant="primary" size="md">
  Submit
</Button>

// Variants: primary, secondary, outline, ghost, danger
// Sizes: sm (44px), md (48px), lg (52px)
```

### Card
```tsx
import { Card } from "@/components/ui";

<Card padding="md" interactive>
  <h3>Card Title</h3>
  <p>Card content</p>
</Card>

// Padding: none, sm, md, lg
// Variants: default, outline, ghost
```

### Input
```tsx
import { Input } from "@/components/ui";

<Input
  label="Email Address"
  type="email"
  placeholder="you@example.com"
  helperText="We'll never share your email"
  error={hasError}
/>
```

### Badge
```tsx
import { Badge } from "@/components/ui";

<Badge variant="success">Active</Badge>

// Variants: default, primary, success, warning, danger, info
// Sizes: sm, md, lg
```

### Modal
```tsx
import { Modal } from "@/components/ui";

<Modal
  open={isOpen}
  onClose={() => setIsOpen(false)}
  title="Confirm Action"
  size="md"
>
  <p>Modal content</p>
</Modal>

// Sizes: sm (384px), md (448px), lg (512px)
// Auto bottom-sheet on mobile
```

### PageContainer
```tsx
import { PageContainer } from "@/components/ui";

<PageContainer spacing="normal">
  {/* Page content */}
</PageContainer>

// Spacing: compact (16px), normal (24px), relaxed (32px)
```

---

## Platform-Specific Considerations

### iOS

#### Safe Areas
Always account for iPhone notch and home indicator:
```tsx
<div className="pb-safe">  // Bottom padding
<div className="pt-safe">  // Top padding (status bar)
```

#### Momentum Scrolling
```css
-webkit-overflow-scrolling: touch;
```

#### Font Rendering
```css
-webkit-font-smoothing: antialiased;
```

#### Prevent Zoom on Input
```tsx
// All inputs must be 16px or larger
<input className="text-base" />
```

### Android

#### Tap Highlight
```css
-webkit-tap-highlight-color: transparent;
```

#### Touch Targets
48dp minimum (larger than iOS 44px):
```tsx
<button className="min-h-touch-android">
```

#### Status Bar
Coordinate with PWA manifest theme-color:
```json
{
  "theme_color": "#2563eb"
}
```

---

## Accessibility

### ARIA Labels
```tsx
// Icon-only buttons
<button aria-label="Close dialog">
  <X className="h-5 w-5" />
</button>

// Form inputs
<input
  aria-invalid={hasError}
  aria-describedby="helper-text-id"
/>
```

### Focus Indicators
All interactive elements have visible focus:
```tsx
className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
```

### Color Contrast
- Text on white: minimum 4.5:1 ratio (WCAG AA)
- Large text (18px+): minimum 3:1 ratio
- Interactive elements: minimum 3:1 against background

### Screen Reader Testing
- **iOS:** VoiceOver
- **Android:** TalkBack

### Keyboard Navigation
- Tab order follows visual order
- All interactive elements are focusable
- Modal traps focus until closed

---

## Migration Guide

### Updating Existing Components

**Before:**
```tsx
<div className="px-3 py-4 pb-7 min-[375px]:px-4 space-y-5">
  <button className="w-full py-3 bg-blue-600 text-white rounded-xl">
    Submit
  </button>
</div>
```

**After:**
```tsx
<PageContainer spacing="normal">
  <Button variant="primary" fullWidth>
    Submit
  </Button>
</PageContainer>
```

### Checklist
- [ ] Replace inline padding with `PageContainer`
- [ ] Replace custom buttons with `Button` component
- [ ] Replace `div` cards with `Card` component
- [ ] Replace custom inputs with `Input` component
- [ ] Update modals to use `Modal` component
- [ ] Verify touch target sizes (44px+ minimum)
- [ ] Test on iOS Safari and Android Chrome
- [ ] Run accessibility audit

---

## Resources

- [iOS Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)
- [Material Design](https://m3.material.io/)
- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)

---

## Support

For questions or issues with the design system, contact the development team or refer to the UI/UX optimization report.
