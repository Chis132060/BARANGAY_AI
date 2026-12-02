# PWA UI/UX Migration Guide

**Purpose:** Step-by-step guide to migrate existing components to the new design system  
**Timeline:** Recommended completion within 1-2 sprints  
**Priority:** High - affects all user-facing components

---

## Phase 1: Foundation Setup ✅ COMPLETED

### 1.1 Tailwind Configuration
- [x] Updated `tailwind.config.js` with design tokens
- [x] Added consistent font sizes and spacing
- [x] Defined touch target minimum sizes
- [x] Added safe area CSS variables

### 1.2 Global Styles
- [x] Updated `globals.css` with better mobile optimizations
- [x] Added font smoothing for iOS
- [x] Prevented zoom on input focus
- [x] Improved safe area handling

### 1.3 Component Library
- [x] Created `Button` component
- [x] Created `Card` component
- [x] Created `Input` component
- [x] Created `Badge` component
- [x] Created `Modal` component
- [x] Created `PageContainer` component
- [x] Created utility function `cn()` for className merging

---

## Phase 2: Component Migration (IN PROGRESS)

### 2.1 Layout Components ✅ COMPLETED

#### BottomNav.tsx
**Changes Made:**
- Updated to use CSS variables for safe areas
- Standardized icon sizes to `h-5 w-5`
- Consistent font sizing (`text-xs` for labels)
- Improved touch targets (`min-h-touch`)
- Updated focus colors to use `brand-` scale

**Testing Required:**
- [ ] Test on iPhone SE (small screen)
- [ ] Test on iPhone 14 Pro (notch + dynamic island)
- [ ] Test on Android devices
- [ ] Verify badge positioning
- [ ] Check active state styling

#### TopBar.tsx
**Changes Made:**
- Consistent focus outline colors
- Standardized spacing

**Testing Required:**
- [ ] Logo visibility on all screen sizes
- [ ] Connection indicator readability
- [ ] Focus states

### 2.2 Page Components (TODO)

#### Home Page (`app/(app)/home/page.tsx`)
**Current Issues:**
- Inconsistent padding: `px-3 py-4 pb-7 min-[375px]:px-4`
- Custom button styles instead of Button component
- Mixed font sizes: `text-xl`, `text-sm`, `text-xs`, `text-[10px]`
- Card components with inline styles

**Migration Steps:**
1. Replace page wrapper with `PageContainer`:
   ```tsx
   // Before
   <div className="resident-screen space-y-6 px-3 py-4 pb-7 min-[375px]:px-4">
   
   // After
   <PageContainer spacing="normal">
   ```

2. Replace custom buttons with `Button` component:
   ```tsx
   // Before
   <Link className="inline-flex min-h-11 items-center rounded-full border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700">
   
   // After
   <Button variant="outline" size="sm" asChild>
     <Link href="...">
   ```

3. Replace card divs with `Card` component:
   ```tsx
   // Before
   <Link className="flex min-h-[132px] min-w-0 flex-col items-start gap-2 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
   
   // After
   <Card interactive padding="md" className="min-h-[132px]">
   ```

4. Standardize font sizes:
   - Page title: `text-2xl`
   - Section headings: `text-lg`
   - Body text: `text-base`
   - Helper text: `text-sm`
   - Fine print: `text-xs`

**Testing Checklist:**
- [ ] Layout on iPhone SE (375px)
- [ ] Layout on larger Android (412px+)
- [ ] Touch targets all 44px+
- [ ] Safe area padding at bottom
- [ ] All interactive elements accessible

---

#### Requests Page (`app/(app)/requests/page.tsx`)
**Current Issues:**
- Very long component with inline styles
- Inconsistent modal implementations
- Multiple font size variations
- Custom button and input styling

**Migration Steps:**
1. Extract modals to separate components using `Modal`:
   ```tsx
   <Modal
     open={payingRequest !== null}
     onClose={() => setPayingRequest(null)}
     title="Confirm Payment"
     size="md"
   >
     {/* Modal content */}
   </Modal>
   ```

2. Replace payment input with `Input` component
3. Replace status badges with `Badge` component
4. Use `PageContainer` for main wrapper
5. Create `RequestCard` subcomponent for reusability

**Priority:** HIGH - most complex page

---

#### Profile Page (`app/(app)/profile/page.tsx`)
**Current Issues:**
- Mixed button sizes
- Inconsistent modal styling
- Custom input fields

**Migration Steps:**
1. Replace page wrapper with `PageContainer`
2. Update all buttons to use `Button` component
3. Replace modals with `Modal` component
4. Update inputs to use `Input` component

**Priority:** MEDIUM

---

#### Chat Page (`app/(app)/chat/page.tsx`)
**Current Issues:**
- Complex component with custom styling
- Needs careful migration to avoid breaking AI interactions

**Migration Steps:**
1. Keep existing structure initially
2. Gradually introduce design system components
3. Test thoroughly after each change

**Priority:** LOW - functional, defer non-critical changes

---

#### Announcements Page (`app/(app)/announcements/page.tsx`)
**Current Issues:**
- Very long file (truncated)
- Multiple tab systems
- Complex card layouts

**Migration Steps:**
1. Use `PageContainer`
2. Extract program/announcement cards to separate components
3. Use `Badge` for status indicators
4. Use `Modal` for details views

**Priority:** MEDIUM

---

## Phase 3: Testing & Validation

### 3.1 Device Testing Matrix

| Device | Screen Size | Test Status |
|--------|-------------|-------------|
| iPhone SE | 375x667 | ⏳ Pending |
| iPhone 14 | 390x844 | ⏳ Pending |
| iPhone 14 Pro | 393x852 | ⏳ Pending |
| iPhone 14 Pro Max | 430x932 | ⏳ Pending |
| Galaxy S21 | 360x800 | ⏳ Pending |
| Pixel 7 | 412x915 | ⏳ Pending |
| iPad Mini | 744x1133 | ⏳ Pending |

### 3.2 Browser Testing

| Browser | Version | Test Status |
|---------|---------|-------------|
| iOS Safari | 16+ | ⏳ Pending |
| Android Chrome | 110+ | ⏳ Pending |
| Samsung Internet | Latest | ⏳ Pending |
| Firefox Mobile | Latest | ⏳ Pending |

### 3.3 Accessibility Testing

- [ ] VoiceOver (iOS) navigation
- [ ] TalkBack (Android) navigation
- [ ] Keyboard-only navigation
- [ ] Color contrast validation
- [ ] Touch target size validation
- [ ] Large text mode testing
- [ ] High contrast mode

### 3.4 Performance Testing

- [ ] Lighthouse mobile score > 90
- [ ] First Contentful Paint < 1.8s
- [ ] Time to Interactive < 3.8s
- [ ] Cumulative Layout Shift < 0.1

---

## Phase 4: Documentation

### 4.1 Component Documentation
- [x] Design system overview
- [x] Component API documentation
- [x] Usage examples
- [ ] Storybook setup (optional)

### 4.2 Developer Guidelines
- [x] Migration guide (this document)
- [x] Design tokens reference
- [ ] Contribution guidelines
- [ ] Code review checklist

---

## Common Migration Patterns

### Pattern 1: Page Wrapper
```tsx
// Before
export default function Page() {
  return (
    <div className="resident-screen space-y-6 px-3 py-4 pb-7 min-[375px]:px-4">
      {/* content */}
    </div>
  );
}

// After
import { PageContainer } from "@/components/ui";

export default function Page() {
  return (
    <PageContainer spacing="normal">
      {/* content */}
    </PageContainer>
  );
}
```

### Pattern 2: Buttons
```tsx
// Before
<button className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl">
  Submit
</button>

// After
<Button variant="primary" fullWidth>
  Submit
</Button>
```

### Pattern 3: Cards
```tsx
// Before
<div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-2xs">
  <h3 className="text-sm font-bold">Title</h3>
  <p className="text-xs text-gray-600">Content</p>
</div>

// After
<Card padding="md">
  <h3 className="text-sm font-bold">Title</h3>
  <p className="text-xs text-slate-600">Content</p>
</Card>
```

### Pattern 4: Modals
```tsx
// Before
{showModal && (
  <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40">
    <div className="mobile-sheet w-full max-w-sm rounded-t-3xl bg-white p-5">
      <h3>Modal Title</h3>
      <button onClick={() => setShowModal(false)}>Close</button>
      {/* content */}
    </div>
  </div>
)}

// After
<Modal
  open={showModal}
  onClose={() => setShowModal(false)}
  title="Modal Title"
  size="md"
>
  {/* content */}
</Modal>
```

---

## Rollback Plan

If critical issues arise during migration:

1. **Identify Issue:** Document the specific problem
2. **Assess Impact:** Determine if it's blocking or minor
3. **Quick Fix:** If possible, patch immediately
4. **Revert If Needed:** Git revert to last stable version
5. **Root Cause:** Investigate and document
6. **Re-migrate:** Apply fix and retry

**Note:** Each page migration should be a separate commit for easy rollback.

---

## Success Metrics

### Before Migration
- Inconsistent touch targets (< 44px in places)
- Mixed font sizes (8+ different sizes)
- Varied padding patterns
- No centralized component library

### After Migration
- All touch targets ≥ 44px (iOS) / 48px (Android)
- Consistent 6-tier font scale
- Standardized spacing system
- Reusable component library

### Quantifiable Goals
- **Accessibility Score:** Increase from ~85 to 95+
- **Code Duplication:** Reduce by 40%
- **Component Reusability:** 80%+ pages use shared components
- **Cross-Platform Consistency:** 100% parity iOS/Android

---

## Support & Questions

**Primary Contact:** Development Team Lead  
**Documentation:** See `DESIGN_SYSTEM.md`  
**Component Reference:** `/components/ui/`  
**Issues:** GitHub Issues with label `ui-migration`

---

## Timeline

| Phase | Duration | Status |
|-------|----------|--------|
| Phase 1: Foundation | 2 days | ✅ Complete |
| Phase 2: Migration | 5-7 days | 🟡 In Progress |
| Phase 3: Testing | 2-3 days | ⏳ Pending |
| Phase 4: Documentation | 1 day | 🟡 In Progress |

**Total Estimated Time:** 10-13 days  
**Start Date:** 2025-01-02  
**Target Completion:** 2025-01-15
