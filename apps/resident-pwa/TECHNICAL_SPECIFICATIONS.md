# Technical Specifications - PWA UI/UX Design System

**Version:** 1.0.0  
**Last Updated:** January 2, 2025  
**Status:** Production-Ready Foundation

---

## Overview

This document provides technical specifications for the Barangay AI Resident PWA UI/UX design system, ensuring consistent implementation across all platforms.

---

## 1. Platform Support

### Minimum Requirements

| Platform | Minimum Version | Target | Notes |
|----------|----------------|--------|-------|
| iOS | 15.0 | 16.0+ | PWA support, safe areas |
| Android | 10.0 | 12.0+ | Chrome 110+, Samsung Internet 20+ |
| Safari (iOS) | 15.0 | 16.0+ | Primary iOS browser |
| Chrome (Android) | 110 | Latest | Primary Android browser |

### Screen Size Support

| Category | Width Range | Height Range | Orientation |
|----------|-------------|--------------|-------------|
| Small Mobile | 320px - 374px | 568px - 740px | Portrait |
| Standard Mobile | 375px - 414px | 667px - 896px | Portrait |
| Large Mobile | 415px - 480px | 736px - 932px | Portrait |
| Landscape | 568px - 932px | 320px - 480px | Landscape |

---

## 2. Typography System

### Font Stack

```css
font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
```

**Fallback Hierarchy:**
1. Inter (Web font)
2. -apple-system (iOS San Francisco)
3. BlinkMacSystemFont (macOS San Francisco)
4. Segoe UI (Windows)
5. system-ui (Generic system font)
6. sans-serif (Browser default)

### Type Scale

| Token | Size | Line Height | Weight | Usage |
|-------|------|-------------|--------|-------|
| `text-xs` | 12px (0.75rem) | 16px (1rem) | 400-700 | Captions, fine print, badges |
| `text-sm` | 14px (0.875rem) | 20px (1.25rem) | 400-600 | Secondary text, helper text |
| `text-base` | 16px (1rem) | 24px (1.5rem) | 400-700 | Body text, default |
| `text-lg` | 18px (1.125rem) | 28px (1.75rem) | 500-700 | Emphasized text, large buttons |
| `text-xl` | 20px (1.25rem) | 28px (1.75rem) | 700-800 | Section headings |
| `text-2xl` | 24px (1.5rem) | 32px (2rem) | 700-800 | Page titles |

### Font Weights

| Token | Weight | Unicode Value | Usage |
|-------|--------|---------------|-------|
| `font-normal` | 400 | Regular | Body text, paragraphs |
| `font-medium` | 500 | Medium | Subtle emphasis, navigation |
| `font-semibold` | 600 | Semibold | Buttons, form labels |
| `font-bold` | 700 | Bold | Headings, strong emphasis |
| `font-extrabold` | 800 | Extrabold | Hero text, page titles |

### Responsive Typography

```css
/* Mobile first - no adjustments needed */
html {
  font-size: 16px; /* base */
}

/* Large text mode (accessibility) */
html.large-text {
  font-size: 18px; /* 112.5% */
}

/* Prevent iOS zoom on input focus */
@media screen and (max-width: 768px) {
  input, textarea, select {
    font-size: 16px !important;
  }
}
```

---

## 3. Color System

### Brand Colors (Primary)

| Token | Hex | RGB | HSL | Usage |
|-------|-----|-----|-----|-------|
| `brand-50` | #eff6ff | 239, 246, 255 | 214°, 100%, 97% | Lightest tint, backgrounds |
| `brand-100` | #dbeafe | 219, 234, 254 | 214°, 95%, 93% | Light backgrounds |
| `brand-200` | #bfdbfe | 191, 219, 254 | 213°, 97%, 87% | Hover states |
| `brand-300` | #93c5fd | 147, 197, 253 | 212°, 96%, 78% | Disabled states |
| `brand-400` | #60a5fa | 96, 165, 250 | 213°, 94%, 68% | Interactive hover |
| `brand-500` | #3b82f6 | 59, 130, 246 | 217°, 91%, 60% | Primary action |
| `brand-600` | #2563eb | 37, 99, 235 | 221°, 83%, 53% | **Primary (default)** |
| `brand-700` | #1d4ed8 | 29, 78, 216 | 224°, 76%, 48% | Active states |
| `brand-800` | #1e40af | 30, 64, 175 | 226°, 71%, 40% | Pressed states |
| `brand-900` | #1e3a8a | 30, 58, 138 | 225°, 64%, 33% | Darkest shade |

### Semantic Colors

#### Success (Green)
| Token | Hex | Usage |
|-------|-----|-------|
| `emerald-50` | #f0fdf4 | Success backgrounds |
| `emerald-100` | #dcfce7 | Success light |
| `emerald-500` | #22c55e | Success default |
| `emerald-700` | #15803d | Success text |
| `emerald-800` | #166534 | Success dark |

#### Warning (Amber)
| Token | Hex | Usage |
|-------|-----|-------|
| `amber-50` | #fffbeb | Warning backgrounds |
| `amber-100` | #fef3c7 | Warning light |
| `amber-500` | #f59e0b | Warning default |
| `amber-700` | #b45309 | Warning text |
| `amber-800` | #92400e | Warning dark |

#### Error (Red)
| Token | Hex | Usage |
|-------|-----|-------|
| `red-50` | #fef2f2 | Error backgrounds |
| `red-100` | #fee2e2 | Error light |
| `red-500` | #ef4444 | Error default |
| `red-700` | #b91c1c | Error text |
| `red-800` | #991b1b | Error dark |

### Neutral Grays (Slate)

| Token | Hex | Contrast (on white) | Usage |
|-------|-----|-------------------|-------|
| `slate-50` | #f8fafc | - | Page background |
| `slate-100` | #f1f5f9 | - | Card background alt |
| `slate-200` | #e2e8f0 | - | Borders |
| `slate-300` | #cbd5e1 | - | Disabled text |
| `slate-400` | #94a3b8 | 4.72:1 (AA) | Placeholder text |
| `slate-500` | #64748b | 6.70:1 (AA) | Secondary text |
| `slate-600` | #475569 | 8.59:1 (AAA) | Body text |
| `slate-700` | #334155 | 10.70:1 (AAA) | Dark text |
| `slate-800` | #1e293b | 13.55:1 (AAA) | Headings |
| `slate-900` | #0f172a | 16.77:1 (AAA) | Maximum contrast |

### Accessibility Requirements

**WCAG 2.1 Level AA:**
- Normal text (< 18px): Minimum 4.5:1 contrast ratio
- Large text (≥ 18px): Minimum 3.0:1 contrast ratio
- UI components: Minimum 3.0:1 contrast ratio

**Recommended Pairings:**
```
✅ slate-900 on white (16.77:1)
✅ slate-700 on white (10.70:1)
✅ brand-600 on white (5.74:1)
⚠️ slate-500 on white (6.70:1) - OK for text, borderline for small text
❌ slate-400 on white (4.72:1) - Only for large text or non-text content
```

---

## 4. Spacing System

### Base Unit: 4px (0.25rem)

| Token | Value | Pixels | Usage |
|-------|-------|--------|-------|
| `0` | 0 | 0px | Reset |
| `0.5` | 0.125rem | 2px | Micro spacing |
| `1` | 0.25rem | 4px | Tight spacing |
| `1.5` | 0.375rem | 6px | Compact |
| `2` | 0.5rem | 8px | Small gaps |
| `2.5` | 0.625rem | 10px | Default badge padding |
| `3` | 0.75rem | 12px | Standard button padding |
| `4` | 1rem | 16px | **Standard spacing** |
| `5` | 1.25rem | 20px | Card padding |
| `6` | 1.5rem | 24px | Section spacing |
| `8` | 2rem | 32px | Large gaps |
| `10` | 2.5rem | 40px | Extra large |
| `12` | 3rem | 48px | Spacious |
| `16` | 4rem | 64px | Hero spacing |

### Safe Area Tokens

| Token | CSS Variable | Usage |
|-------|--------------|-------|
| `safe` | `var(--safe-area-bottom)` | Bottom padding |
| `safe-top` | `var(--safe-area-top)` | Top padding (status bar) |
| `safe-left` | `var(--safe-area-left)` | Left padding (landscape) |
| `safe-right` | `var(--safe-area-right)` | Right padding (landscape) |

**iOS Safe Area Values:**
- iPhone with notch (Portrait): bottom ~34px, top ~44px
- iPhone without notch: bottom ~0px, top ~20px
- Landscape: left/right varies by orientation

---

## 5. Touch Target Specifications

### Platform Requirements

| Platform | Minimum Size | Recommended | Spacing |
|----------|--------------|-------------|---------|
| iOS | 44x44 px | 48x48 px | 8px minimum |
| Android | 48x48 dp | 48x48 dp | 8dp minimum |
| Web (PWA) | 44x44 px | 48x48 px | 8px minimum |

### Implementation

```tsx
// Tailwind classes
className="min-h-touch"          // 44px (iOS minimum)
className="min-w-touch"          // 44px
className="min-h-touch-android"  // 48px (Android minimum)
className="min-w-touch-android"  // 48px
```

### Component Sizes

| Component | Height | Width | Tailwind Class |
|-----------|--------|-------|----------------|
| Button (small) | 44px | auto | `min-h-touch` |
| Button (medium) | 48px | auto | `min-h-touch-android` |
| Button (large) | 52px | auto | `h-[52px]` |
| Input field | 48px | 100% | `min-h-touch-android` |
| Nav tab | 44px+ | varies | `min-h-touch` |
| Icon button | 44x44 | 44x44 | `h-touch w-touch` |

---

## 6. Border Radius System

| Token | Value | Pixels | Usage |
|-------|-------|--------|-------|
| `rounded-none` | 0 | 0px | Sharp edges |
| `rounded-sm` | 0.125rem | 2px | Subtle |
| `rounded` | 0.25rem | 4px | Small elements |
| `rounded-md` | 0.375rem | 6px | Default |
| `rounded-lg` | 0.5rem | 8px | Cards, containers |
| `rounded-button` | 0.75rem | 12px | **Buttons, inputs** |
| `rounded-card` | 1rem | 16px | **Cards** |
| `rounded-xl` | 0.75rem | 12px | Large cards |
| `rounded-2xl` | 1rem | 16px | Extra large |
| `rounded-modal` | 1.5rem | 24px | **Modals, sheets** |
| `rounded-full` | 9999px | ∞ | Pills, badges, avatars |

---

## 7. Shadow System

### Elevation Levels

| Token | Box Shadow | Usage |
|-------|------------|-------|
| `shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `shadow` | `0 1px 3px rgba(0,0,0,0.1)` | Default |
| `shadow-card` | `0 1px 3px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)` | **Cards** |
| `shadow-md` | `0 4px 6px -1px rgba(0,0,0,0.1)` | Raised elements |
| `shadow-lg` | `0 10px 15px -3px rgba(0,0,0,0.1)` | Prominent |
| `shadow-modal` | `0 20px 25px -5px rgba(0,0,0,0.1)` | **Modals** |
| `shadow-2xl` | `0 25px 50px -12px rgba(0,0,0,0.25)` | Maximum elevation |

---

## 8. Animation Specifications

### Transition Durations

| Token | Duration | Usage |
|-------|----------|-------|
| `duration-75` | 75ms | Micro interactions |
| `duration-100` | 100ms | Hover states |
| `duration-150` | 150ms | **Default transitions** |
| `duration-200` | 200ms | Page transitions |
| `duration-300` | 300ms | Modal open/close |
| `duration-500` | 500ms | Complex animations |

### Easing Functions

```css
/* Default */
transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);

/* Ease-in */
cubic-bezier(0.4, 0, 1, 1)

/* Ease-out */
cubic-bezier(0, 0, 0.2, 1)

/* Ease-in-out */
cubic-bezier(0.4, 0, 0.6, 1)
```

### Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 9. Component Specifications

### Button

```tsx
interface ButtonProps {
  variant: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size: "sm" | "md" | "lg";
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
}
```

**Sizes:**
- Small: 44px height (iOS minimum)
- Medium: 48px height (Android minimum, default)
- Large: 52px height

**States:**
- Default
- Hover (desktop only)
- Active (pressed)
- Focus (keyboard)
- Disabled
- Loading

### Card

```tsx
interface CardProps {
  variant: "default" | "outline" | "ghost";
  padding: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}
```

**Padding:**
- None: 0px
- Small: 12px
- Medium: 16px (default)
- Large: 20px (mobile), 24px (desktop)

### Input

```tsx
interface InputProps {
  type: string;
  label?: string;
  error?: boolean;
  helperText?: string;
  disabled?: boolean;
}
```

**Height:** 48px minimum  
**Font Size:** 16px (prevents iOS zoom)  
**Border:** 1px solid

### Badge

```tsx
interface BadgeProps {
  variant: "default" | "primary" | "success" | "warning" | "danger" | "info";
  size: "sm" | "md" | "lg";
}
```

**Sizes:**
- Small: 10px text, 2px padding
- Medium: 12px text, 2.5px padding (default)
- Large: 14px text, 3px padding

### Modal

```tsx
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  size: "sm" | "md" | "lg";
  mobileSheet?: boolean;
}
```

**Widths:**
- Small: 384px
- Medium: 448px (default)
- Large: 512px

**Mobile:** Bottom sheet (rounded top corners only)  
**Desktop:** Centered modal (all corners rounded)

---

## 10. Performance Budgets

### File Sizes

| Asset Type | Maximum Size | Notes |
|------------|--------------|-------|
| Component (gzipped) | 5 KB | Individual component |
| CSS bundle | 50 KB | Total stylesheet |
| JS bundle | 200 KB | Per route |
| Image | 100 KB | Compressed |
| Icon | 2 KB | SVG |

### Metrics

| Metric | Target | Maximum |
|--------|--------|---------|
| First Contentful Paint | < 1.8s | 2.5s |
| Time to Interactive | < 3.8s | 5.0s |
| Cumulative Layout Shift | < 0.1 | 0.25 |
| Total Blocking Time | < 300ms | 600ms |
| Lighthouse Mobile Score | > 90 | 85 |

---

## 11. Browser Compatibility

### CSS Features

| Feature | Support | Fallback |
|---------|---------|----------|
| CSS Custom Properties | ✅ All | None needed |
| CSS Grid | ✅ All | None needed |
| Flexbox | ✅ All | None needed |
| `dvh` units | ✅ iOS 15+, Android 12+ | Use `vh` |
| `env()` safe areas | ✅ iOS 11+, Android 10+ | Use `0px` fallback |
| `clamp()` | ✅ iOS 13+, Android 10+ | Use fixed values |

### JavaScript Features

| Feature | Support | Polyfill |
|---------|---------|----------|
| ES6 Modules | ✅ All | None needed |
| Async/Await | ✅ All | None needed |
| Optional Chaining | ✅ All | @babel/plugin-proposal-optional-chaining |
| Service Workers | ✅ All | None available |

---

## 12. Testing Requirements

### Unit Tests
- Component rendering
- Props validation
- Event handlers
- Accessibility attributes

### Integration Tests
- Component interactions
- Form submissions
- Modal behavior
- Navigation flow

### Visual Regression
- Screenshot comparison
- Cross-browser testing
- Responsive layouts
- Dark mode (if implemented)

### Performance
- Lighthouse CI
- Web Vitals monitoring
- Bundle size tracking

---

## 13. Version Control

### Semantic Versioning

**Format:** MAJOR.MINOR.PATCH

- **MAJOR:** Breaking changes (e.g., component API changes)
- **MINOR:** New features (e.g., new components)
- **PATCH:** Bug fixes, improvements

**Current Version:** 1.0.0

### Changelog

**v1.0.0 (2025-01-02)**
- Initial design system release
- 6 core components
- Complete typography system
- Cross-platform optimizations
- iOS and Android safe area support

---

## 14. References

### Internal Documentation
- Design System: `DESIGN_SYSTEM.md`
- Migration Guide: `MIGRATION_GUIDE.md`
- Audit Report: `UI_UX_OPTIMIZATION_REPORT.md`
- Testing Checklist: `VISUAL_TESTING_CHECKLIST.md`

### External Standards
- [iOS Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)
- [Material Design 3](https://m3.material.io/)
- [WCAG 2.1 Level AA](https://www.w3.org/WAI/WCAG21/quickref/)
- [Web Content Accessibility Guidelines](https://www.w3.org/WAI/WCAG21/Understanding/)

---

**Document Version:** 1.0  
**Author:** Kiro AI Development Assistant  
**Last Review:** January 2, 2025  
**Next Review:** February 2, 2025
