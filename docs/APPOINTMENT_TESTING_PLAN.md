# Appointment Management System - Testing Plan

## Date: December 2, 2024
## Version: 1.0

---

## 🎯 Testing Objectives

1. Verify critical 400 Bad Request error is resolved
2. Validate all appointment management actions work correctly
3. Ensure document integration workflow functions properly
4. Confirm resident notifications are sent
5. Verify audit trails are created accurately

---

## 🔴 CRITICAL: Bug Fix Verification

### Test Case 1.1: Resident Reschedule (PWA)
**Priority:** CRITICAL  
**Bug Fixed:** PATCH /appointments 400 Bad Request

**Steps:**
1. Navigate to `http://localhost:3001/requests`
2. Login as a resident with pending document pickup
3. Find request with "Ready for Pickup" status showing appointment
4. Click "Reschedule Pickup" button
5. Select a future weekday date (within 7 days)
6. Click "Reschedule" button

**Expected Result:**
- ✅ Success message appears
- ✅ New date displayed on screen
- ✅ Browser console shows 200 OK response (NOT 400)
- ✅ No errors in console

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 📋 Admin Management Actions

### Test Case 2.1: Mark Appointment Complete (Without Document)
**Priority:** HIGH

**Prerequisites:**
- Create a regular appointment (not document pickup)
- Status should be "Approved"

**Steps:**
1. Navigate to `http://localhost:3000/communication/appointments`
2. Click on the appointment in calendar
3. Verify modal opens with appointment details
4. Click "Mark Complete" quick action button
5. Enter completion notes (optional): "Appointment successful"
6. Click "Mark Complete" button

**Expected Result:**
- ✅ Success message or page reload
- ✅ Appointment status changes to "Completed"
- ✅ Notes saved in appointment record
- ✅ Audit log created
- ✅ Resident receives "Appointment Completed" notification

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 2.2: Mark Appointment Complete (With Document Pickup)
**Priority:** CRITICAL  
**Integration:** Documents Module

**Prerequisites:**
- Create a document request
- Admin approves it → Status "Ready for Pickup"
- Wait for auto-generated pickup appointment (3 business days)

**Steps:**
1. Navigate to `http://localhost:3000/communication/appointments`
2. Find the pickup appointment in calendar
3. Click appointment to open modal
4. Verify "Linked Document Request" section shows:
   - Document type name
   - Current status
   - Request date
   - "View Request" link
5. Click "Mark Complete" button
6. Enter notes: "Document picked up. Valid ID presented."
7. Click "Mark Complete"
8. Navigate to Documents → Requests
9. Find the original document request

**Expected Result:**
- ✅ Appointment status → "Completed"
- ✅ Document status → "Released" (automatic)
- ✅ Resident receives TWO notifications:
  - "Appointment Completed"
  - "Document Released"
- ✅ Audit log for appointment completion
- ✅ Audit log for document release (via_appointment: [id])
- ✅ Notes saved correctly

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 2.3: Mark Appointment as No-Show
**Priority:** HIGH

**Prerequisites:**
- Appointment should be "Approved" and scheduled time passed

**Steps:**
1. Navigate to appointments calendar
2. Click on past appointment
3. Click "No-Show" quick action
4. Enter notes: "Called resident, no answer"
5. Click "Mark No-Show" button

**Expected Result:**
- ✅ Appointment status → "No-Show"
- ✅ Notes saved
- ✅ Resident receives "Missed Appointment" notification
- ✅ Audit log created
- ✅ If document pickup: Document remains "Ready for Pickup"

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 2.4: Reschedule Appointment (Admin)
**Priority:** HIGH

**Prerequisites:**
- Appointment should be "Approved"

**Steps:**
1. Open appointment modal
2. Click "Reschedule" quick action
3. Select new date: 3 days from now, 2:00 PM
4. Enter reason: "Staff unavailable at original time"
5. Click "Reschedule" button

**Expected Result:**
- ✅ Appointment schedule_date updated to new date
- ✅ Status remains "Approved"
- ✅ Notes include original schedule information
- ✅ Resident receives "Appointment Rescheduled" notification with new date
- ✅ Calendar shows appointment on new date
- ✅ Audit log created

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 2.5: Cancel Appointment
**Priority:** HIGH

**Prerequisites:**
- Appointment should be "Approved" or "Pending"

**Steps:**
1. Open appointment modal
2. Click "Cancel" quick action
3. Leave cancellation reason empty
4. Click "Cancel Appointment" button
5. Verify error message appears: "Please provide a cancellation reason."
6. Enter reason: "Resident requested cancellation via phone"
7. Click "Cancel Appointment" button again

**Expected Result:**
- ✅ Validation error on empty reason
- ✅ Appointment status → "Cancelled" after providing reason
- ✅ Reason stored in notes with "Cancelled: " prefix
- ✅ Resident receives "Appointment Cancelled" notification with reason
- ✅ Audit log created

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🔗 Integration Tests

### Test Case 3.1: Linked Document Request Display
**Priority:** HIGH

**Prerequisites:**
- Appointment linked to document request (document_request_id not null)

**Steps:**
1. Open appointment modal
2. Scroll to "Linked Document Request" section

**Expected Result:**
- ✅ Document type name displayed correctly
- ✅ Document status displayed (e.g., "Ready for Pickup")
- ✅ Request date displayed
- ✅ "View Request" link present
- ✅ No loading spinner (or brief loading then data)

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 3.2: View Request Link Navigation
**Priority:** MEDIUM

**Steps:**
1. Open appointment modal with linked document
2. Click "View Request →" link

**Expected Result:**
- ✅ Opens in new tab
- ✅ Navigates to Documents → Requests page
- ✅ Correct document request visible (can be verified by ID or details)

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 3.3: Auto-Created Pickup Appointment
**Priority:** CRITICAL  
**Integration:** Trigger + Function

**Steps:**
1. Create a new document request
2. Admin approves request → Set status to "Ready for Pickup"
3. Wait 1-2 seconds for trigger to fire
4. Navigate to Communication → Appointments
5. Check calendar 3 business days from today

**Expected Result:**
- ✅ Appointment automatically created
- ✅ Type: "Document Pickup: [Document Type Name]"
- ✅ Schedule: 3 business days ahead, 9:00 AM
- ✅ Status: "Approved"
- ✅ document_request_id linked correctly
- ✅ Notes: "Auto-scheduled pickup appointment. Please bring valid ID."
- ✅ Resident notified

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🔔 Notification Tests

### Test Case 4.1: Completion Notification
**Priority:** HIGH

**Steps:**
1. Mark any appointment as complete
2. Check resident's notifications at `/notifications` (PWA)

**Expected Result:**
- ✅ Notification title: "Appointment Completed"
- ✅ Message mentions appointment type
- ✅ Timestamp is current
- ✅ Notification is unread

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 4.2: Cancellation Notification
**Priority:** HIGH

**Steps:**
1. Cancel appointment with reason
2. Check resident's notifications

**Expected Result:**
- ✅ Notification title: "Appointment Cancelled"
- ✅ Message includes cancellation reason
- ✅ Appointment type mentioned

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 4.3: No-Show Notification
**Priority:** HIGH

**Steps:**
1. Mark appointment as no-show
2. Check resident's notifications

**Expected Result:**
- ✅ Notification title: "Missed Appointment"
- ✅ Message includes original scheduled date/time
- ✅ Message prompts resident to contact Barangay Hall

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 4.4: Reschedule Notification
**Priority:** HIGH

**Steps:**
1. Reschedule appointment to new date
2. Check resident's notifications

**Expected Result:**
- ✅ Notification title: "Appointment Rescheduled"
- ✅ Message includes new date and time (formatted: "December 5, 2024 at 2:00 PM")
- ✅ Appointment type mentioned

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 4.5: Document Released Notification
**Priority:** HIGH

**Steps:**
1. Mark document pickup appointment as complete
2. Check resident's notifications

**Expected Result:**
- ✅ TWO notifications received:
  1. "Appointment Completed"
  2. "Document Released"
- ✅ Both notifications have current timestamps

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 📊 Audit Trail Tests

### Test Case 5.1: Appointment Management Audit Log
**Priority:** HIGH

**Prerequisites:**
- Database access

**Steps:**
1. Perform any management action (complete, cancel, no-show, reschedule)
2. Query audit logs:
```sql
SELECT * FROM audit_logs 
WHERE module = 'communication' 
  AND action = 'MANAGE_APPOINTMENT'
ORDER BY created_at DESC 
LIMIT 5;
```

**Expected Result:**
- ✅ Entry created with correct user_id
- ✅ action = "MANAGE_APPOINTMENT"
- ✅ module = "communication"
- ✅ details JSON contains:
  - appointment_id
  - status (new status)
  - notes (if provided)
  - reschedule_date (if rescheduled)
  - cancel_reason (if cancelled)

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 5.2: Document Release Audit Log
**Priority:** HIGH

**Steps:**
1. Complete document pickup appointment
2. Query audit logs:
```sql
SELECT * FROM audit_logs 
WHERE module = 'documents' 
  AND action = 'MARK_DOCUMENT_RELEASED'
ORDER BY created_at DESC 
LIMIT 1;
```

**Expected Result:**
- ✅ Entry created
- ✅ action = "MARK_DOCUMENT_RELEASED"
- ✅ module = "documents"
- ✅ details contains:
  - document_request_id
  - via_appointment: [appointment_id]

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🛡️ Security Tests

### Test Case 6.1: RBAC Permission Check
**Priority:** CRITICAL

**Steps:**
1. Login as user WITHOUT `communication.canEdit` permission
2. Try to access appointment management actions

**Expected Result:**
- ✅ Actions fail with "Insufficient permissions" error
- ✅ No database changes made
- ✅ No audit logs created by unauthorized user

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 6.2: Status Validation
**Priority:** HIGH

**Steps:**
1. Try to mark already completed appointment as complete again
2. Try to reschedule cancelled appointment

**Expected Result:**
- ✅ Quick action buttons disabled for invalid transitions
- ✅ Or error message if somehow submitted

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🎨 UI/UX Tests

### Test Case 7.1: Modal Display
**Priority:** MEDIUM

**Steps:**
1. Click appointment in calendar
2. Verify modal layout

**Expected Result:**
- ✅ Modal opens centered on screen
- ✅ All sections visible (details, quick actions, audit trail)
- ✅ Scroll works if content tall
- ✅ Click outside closes modal
- ✅ X button closes modal

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 7.2: Loading States
**Priority:** LOW

**Steps:**
1. Open appointment with linked document
2. Observe linked document section

**Expected Result:**
- ✅ Shows loading spinner briefly
- ✅ Then displays document details OR "not found" message

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 7.3: Mobile Responsiveness
**Priority:** MEDIUM

**Steps:**
1. Resize browser to mobile width (375px)
2. Open appointment modal
3. Try all actions

**Expected Result:**
- ✅ Modal fits screen
- ✅ All buttons accessible
- ✅ No horizontal scroll
- ✅ Touch targets at least 44px

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🚀 Performance Tests

### Test Case 8.1: Calendar Load Time
**Priority:** MEDIUM

**Steps:**
1. Create 50+ appointments across various dates
2. Navigate to appointments page
3. Measure load time

**Expected Result:**
- ✅ Page loads in < 2 seconds
- ✅ Calendar renders all appointments
- ✅ No browser lag when navigating months

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

### Test Case 8.2: Modal Open Speed
**Priority:** LOW

**Steps:**
1. Click appointment in calendar
2. Measure time to modal fully rendered with document details

**Expected Result:**
- ✅ Modal opens in < 500ms
- ✅ Document details load in < 1 second

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 📱 Cross-Browser Tests

### Test Case 9.1: Chrome/Edge
**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

### Test Case 9.2: Firefox
**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

### Test Case 9.3: Safari (macOS/iOS)
**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 🔧 Database Migration Tests

### Test Case 10.1: No-Show Status Migration
**Priority:** HIGH

**Prerequisites:**
- Migration `20261202000001_add_no_show_status.sql` applied

**Steps:**
1. Apply migration: `supabase db push`
2. Try to insert appointment with status "No-Show"
3. Try to insert appointment with invalid status "Invalid"

**Expected Result:**
- ✅ Migration applies successfully
- ✅ "No-Show" status accepted
- ✅ Invalid status rejected with constraint error
- ✅ Indexes created (idx_appointments_status, idx_appointments_no_show)

**Actual Result:**  
_[To be filled during testing]_

**Status:** ⬜ Not Tested | ✅ Pass | ❌ Fail

---

## 📋 Test Summary

| Category | Total Tests | Passed | Failed | Not Tested |
|----------|-------------|---------|---------|------------|
| Critical Bug Fix | 1 | 0 | 0 | 1 |
| Admin Actions | 5 | 0 | 0 | 5 |
| Integration | 3 | 0 | 0 | 3 |
| Notifications | 5 | 0 | 0 | 5 |
| Audit Trail | 2 | 0 | 0 | 2 |
| Security | 2 | 0 | 0 | 2 |
| UI/UX | 3 | 0 | 0 | 3 |
| Performance | 2 | 0 | 0 | 2 |
| Cross-Browser | 3 | 0 | 0 | 3 |
| Database | 1 | 0 | 0 | 1 |
| **TOTAL** | **27** | **0** | **0** | **27** |

---

## 🐛 Bug Tracking Template

### Bug Report Format
```
Bug ID: [APPT-XXX]
Severity: Critical | High | Medium | Low
Test Case: [Test Case Number]
Description: [Brief description]
Steps to Reproduce:
1. 
2. 
3. 
Expected: [What should happen]
Actual: [What actually happened]
Browser/Environment: 
Screenshots/Logs: [Attach if available]
Assigned To: 
Status: Open | In Progress | Fixed | Won't Fix
```

---

## ✅ Sign-Off

**Tester Name:** ____________________  
**Date:** ____________________  
**Signature:** ____________________

**QA Lead:** ____________________  
**Date:** ____________________  
**Signature:** ____________________

---

**Testing Status:** ⬜ Not Started | 🟡 In Progress | ✅ Complete  
**Recommendation:** ⬜ Ready for Production | ⬜ Needs Fixes | ⬜ Major Issues

