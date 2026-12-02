# Visual Testing Checklist - PWA UI/UX Optimization

**Purpose:** Ensure consistent visual appearance across all supported devices  
**Test Date:** _____________  
**Tester:** _____________  
**Build Version:** _____________

---

## Testing Instructions

For each page and device combination:
1. Open the page in the specified browser
2. Take a screenshot
3. Verify all checklist items
4. Mark ✅ if passing, ❌ if issues found
5. Document any issues in the "Notes" column

---

## Device Configuration

### iOS Devices
- iPhone SE (2022) - 375x667 - iOS 16+
- iPhone 14 - 390x844 - iOS 16+
- iPhone 14 Pro - 393x852 (with dynamic island) - iOS 16+
- iPhone 14 Pro Max - 430x932 - iOS 16+

### Android Devices
- Samsung Galaxy S21 - 360x800 - Chrome 110+
- Google Pixel 7 - 412x915 - Chrome 110+
- Samsung Galaxy A52 - 360x800 - Samsung Internet

---

## Home Page (`/home`)

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Greeting banner fully visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Quick action cards (2x2 grid) | ⬜ | ⬜ | ⬜ | ⬜ | |
| Cards not truncated | ⬜ | ⬜ | ⬜ | ⬜ | |
| Latest announcement visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Typography** |
| Page title readable | ⬜ | ⬜ | ⬜ | ⬜ | |
| All text at least 12px | ⬜ | ⬜ | ⬜ | ⬜ | |
| No text overflow/cut-off | ⬜ | ⬜ | ⬜ | ⬜ | |
| Font weights consistent | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Touch Targets** |
| All buttons ≥ 44px tall | ⬜ | ⬜ | ⬜ | ⬜ | |
| Links adequately spaced | ⬜ | ⬜ | ⬜ | ⬜ | |
| Cards tappable area clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Spacing** |
| Bottom padding above nav | ⬜ | ⬜ | ⬜ | ⬜ | |
| Consistent card spacing | ⬜ | ⬜ | ⬜ | ⬜ | |
| No horizontal overflow | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Safe Areas** |
| Content not behind notch | N/A | ⬜ | N/A | N/A | iPhone 14 Pro only |
| Content above bottom nav | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Requests Page (`/requests`)

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Request cards stack properly | ⬜ | ⬜ | ⬜ | ⬜ | |
| Filter tabs visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Status badges clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Modals** |
| Payment modal bottom sheet | ⬜ | ⬜ | ⬜ | ⬜ | |
| Details modal scrollable | ⬜ | ⬜ | ⬜ | ⬜ | |
| Close buttons accessible | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Touch Targets** |
| View details button ≥ 44px | ⬜ | ⬜ | ⬜ | ⬜ | |
| Pay button adequate | ⬜ | ⬜ | ⬜ | ⬜ | |
| Filter tabs tappable | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Typography** |
| Reference numbers readable | ⬜ | ⬜ | ⬜ | ⬜ | |
| Status text clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| Fee amounts prominent | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Profile Page (`/profile`)

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Avatar centered | ⬜ | ⬜ | ⬜ | ⬜ | |
| Email not truncated | ⬜ | ⬜ | ⬜ | ⬜ | |
| Menu items list properly | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Modals** |
| Settings modals fit screen | ⬜ | ⬜ | ⬜ | ⬜ | |
| Form inputs visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Toggle switches work | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Touch Targets** |
| Menu items ≥ 44px tall | ⬜ | ⬜ | ⬜ | ⬜ | |
| Edit button accessible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Sign out button clear | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Chat Page (`/chat`)

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Chat fills viewport height | ⬜ | ⬜ | ⬜ | ⬜ | |
| Input composer at bottom | ⬜ | ⬜ | ⬜ | ⬜ | |
| Messages scrollable | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Typography** |
| Message text readable | ⬜ | ⬜ | ⬜ | ⬜ | |
| Timestamps visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Suggested questions clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Touch Targets** |
| Send button ≥ 44px | ⬜ | ⬜ | ⬜ | ⬜ | |
| Voice buttons adequate | ⬜ | ⬜ | ⬜ | ⬜ | |
| Suggestion chips tappable | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Announcements Page (`/announcements`)

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Tab navigation visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Cards stack without overlap | ⬜ | ⬜ | ⬜ | ⬜ | |
| Images load and scale | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Touch Targets** |
| Tab buttons ≥ 44px | ⬜ | ⬜ | ⬜ | ⬜ | |
| Apply buttons adequate | ⬜ | ⬜ | ⬜ | ⬜ | |
| Category filters tappable | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Typography** |
| Program names clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| Dates readable | ⬜ | ⬜ | ⬜ | ⬜ | |
| Requirements legible | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Bottom Navigation

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| All 5 tabs visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Icons not cut off | ⬜ | ⬜ | ⬜ | ⬜ | |
| Labels readable | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Safe Areas** |
| Nav above iOS home indicator | N/A | ⬜ | N/A | N/A | |
| Nav above Android gestures | N/A | N/A | ⬜ | ⬜ | |
| **Touch Targets** |
| Each tab ≥ 44px | ⬜ | ⬜ | ⬜ | ⬜ | |
| Active state clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| Badges visible | ⬜ | ⬜ | ⬜ | ⬜ | |

---

## Top Bar

### Visual Elements to Verify

| Element | iPhone SE | iPhone 14 Pro | Galaxy S21 | Pixel 7 | Notes |
|---------|-----------|---------------|------------|---------|-------|
| **Layout** |
| Logo visible | ⬜ | ⬜ | ⬜ | ⬜ | |
| Title not truncated | ⬜ | ⬜ | ⬜ | ⬜ | |
| Connection badge clear | ⬜ | ⬜ | ⬜ | ⬜ | |
| **Safe Areas** |
| Content below status bar | ⬜ | ⬜ | ⬜ | ⬜ | |
| Not behind dynamic island | N/A | ⬜ | N/A | N/A | |

---

## Cross-Page Consistency

### Visual Elements to Verify

| Element | Pass/Fail | Notes |
|---------|-----------|-------|
| **Typography** |
| Headings use same font sizes | ⬜ | |
| Body text consistent | ⬜ | |
| Minimum 12px everywhere | ⬜ | |
| **Colors** |
| Primary blue consistent | ⬜ | |
| Success green consistent | ⬜ | |
| Warning amber consistent | ⬜ | |
| Error red consistent | ⬜ | |
| **Spacing** |
| Page padding consistent | ⬜ | |
| Card spacing consistent | ⬜ | |
| Button spacing consistent | ⬜ | |
| **Touch Targets** |
| All buttons ≥ 44px | ⬜ | |
| All links ≥ 44px or padded | ⬜ | |
| Form inputs ≥ 48px | ⬜ | |

---

## Orientation Testing

### Portrait to Landscape Transition

| Page | iPhone 14 Pro | Galaxy S21 | Notes |
|------|---------------|------------|-------|
| Home | ⬜ | ⬜ | |
| Requests | ⬜ | ⬜ | |
| Profile | ⬜ | ⬜ | |
| Chat | ⬜ | ⬜ | |
| Announcements | ⬜ | ⬜ | |

**Verify:**
- No content cut off
- Bottom nav remains visible
- Modals adapt properly
- No layout shifts

---

## Accessibility Testing

### Screen Reader Navigation

| Page | VoiceOver (iOS) | TalkBack (Android) | Notes |
|------|-----------------|-------------------|-------|
| Home | ⬜ | ⬜ | |
| Requests | ⬜ | ⬜ | |
| Profile | ⬜ | ⬜ | |
| Chat | ⬜ | ⬜ | |
| Announcements | ⬜ | ⬜ | |

**Verify:**
- All elements announced correctly
- Proper reading order
- Buttons have descriptive labels
- Form inputs have labels

### Keyboard Navigation

| Feature | Pass/Fail | Notes |
|---------|-----------|-------|
| Tab through all pages | ⬜ | |
| Focus indicators visible | ⬜ | |
| No keyboard traps | ⬜ | |
| Modal focus management | ⬜ | |

---

## Performance Testing

### Page Load Times (3G Network)

| Page | Load Time (seconds) | Pass (<3s) | Notes |
|------|-------------------|------------|-------|
| Home | _____ | ⬜ | |
| Requests | _____ | ⬜ | |
| Profile | _____ | ⬜ | |
| Chat | _____ | ⬜ | |
| Announcements | _____ | ⬜ | |

### Interaction Responsiveness

| Interaction | Response Time | Pass (<100ms) | Notes |
|-------------|---------------|---------------|-------|
| Button tap | _____ ms | ⬜ | |
| Navigation | _____ ms | ⬜ | |
| Modal open | _____ ms | ⬜ | |
| Form input | _____ ms | ⬜ | |

---

## Issue Log

### Critical Issues ❌
1. _______________________________________________
2. _______________________________________________
3. _______________________________________________

### Warnings ⚠️
1. _______________________________________________
2. _______________________________________________
3. _______________________________________________

### Minor Issues 📝
1. _______________________________________________
2. _______________________________________________
3. _______________________________________________

---

## Sign-Off

**Testing Complete:** ⬜ Yes ⬜ No  
**All Critical Issues Resolved:** ⬜ Yes ⬜ No  
**Ready for Production:** ⬜ Yes ⬜ No

**Tester Signature:** ___________________  
**Date:** ___________________  
**Technical Lead Approval:** ___________________  
**Date:** ___________________

---

## Appendix: Screenshot Naming Convention

Save screenshots with the following naming pattern:
```
{page}_{device}_{orientation}_{status}.png

Examples:
home_iphoneSE_portrait_pass.png
requests_pixel7_landscape_issue.png
profile_iphone14pro_portrait_pass.png
```

**Upload screenshots to:** `/testing/screenshots/ui-ux-optimization/`
