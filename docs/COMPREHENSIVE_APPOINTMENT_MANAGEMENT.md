# Comprehensive Appointment Management System

## Overview
This document describes the comprehensive appointment management system implemented for the Barangay AI Admin Portal. The system provides full lifecycle management of resident appointments with proper audit trails, document linking, and workflow automation.

## Implementation Date
December 2, 2024

## Critical Bug Fix

### Issue Fixed
**Error:** `PATCH /rest/v1/appointments 400 (Bad Request)`  
**Root Cause:** Resident PWA was attempting to update `updated_at` column which doesn't exist in the `appointments` table.  
**Location:** `apps/resident-pwa/app/(app)/requests/page.tsx` line 227  
**Fix:** Removed `updated_at` field from the update payload in `handleReschedule()` function.

**Classification:** CRITICAL - Prevented residents from rescheduling pickup appointments.

## Features Implemented

### 1. Comprehensive Management Modal (Option B)
Admin staff can now fully manage appointments through a dedicated modal with:

#### A. All Status Changes
- **Pending** → Initial state for resident-created appointments
- **Approved** → Staff-approved or auto-approved (pickup appointments)
- **Completed** → Successfully completed appointment
- **Cancelled** → Cancelled with reason tracking
- **No-Show** → Resident didn't appear at scheduled time

#### B. Notes/Reason Fields
- **Completion Notes:** Optional notes when marking complete
- **Cancellation Reason:** Required reason for cancellations
- **Reschedule Reason:** Optional explanation for rescheduling
- **No-Show Notes:** Optional notes for administrative tracking

#### C. Linked Document Request
- Display linked document request details (if appointment is for document pickup)
- Shows document type, status, and request date
- Direct link to view full request in Documents module
- Auto-fetches document details when modal opens

#### D. Audit Trail
- Displays appointment creation timestamp
- Shows appointment ID for reference
- All actions logged to `audit_logs` table with full details
- Tracks who performed actions and when

#### E. Workflow Automation
- When appointment marked **Completed** AND linked to document request:
  - Automatically updates document status to "Released"
  - Creates audit log entry for document release
  - Links the appointment ID in the document audit trail

### 2. User Interface Components

#### Modal Structure
```
┌─────────────────────────────────────────────────────┐
│ Appointment Management                              │
│ View details and manage status                      │
├─────────────────────────────────────────────────────┤
│ ┌─ Appointment Details ───────────────────────────┐ │
│ │ • Resident Name                                 │ │
│ │ • Type (e.g., Document Pickup: Barangay ID)    │ │
│ │ • Scheduled Date & Time                         │ │
│ │ • Current Status                                │ │
│ │ • Notes (if any)                                │ │
│ └─────────────────────────────────────────────────┘ │
│                                                       │
│ ┌─ Linked Document Request (if applicable) ────────┐│
│ │ • Document Type                                  ││
│ │ • Status                                         ││
│ │ • Requested Date                                 ││
│ │ [View Request →]                                 ││
│ └─────────────────────────────────────────────────┘ │
│                                                       │
│ ┌─ Quick Actions ─────────────────────────────────┐ │
│ │ [✓ Mark Complete]  [✗ No-Show]                  │ │
│ │ [📝 Reschedule]    [✗ Cancel]                   │ │
│ └─────────────────────────────────────────────────┘ │
│                                                       │
│ ┌─ Audit Trail ───────────────────────────────────┐ │
│ │ Created: Dec 2, 2024, 10:30 AM                  │ │
│ │ ID: 4ae880ea-a762-43d2-94bf-a99e4b2f5e64        │ │
│ └─────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────┤
│                                        [Close]       │
└─────────────────────────────────────────────────────┘
```

#### Action Forms (When Quick Action Selected)

**Mark Complete:**
```
┌─────────────────────────────────────────┐
│ ✓ Mark as Completed                     │
│ This will mark the appointment as       │
│ completed. If linked to a document      │
│ pickup, the document will be marked     │
│ as "Released".                          │
├─────────────────────────────────────────┤
│ Completion Notes (Optional)             │
│ ┌─────────────────────────────────────┐ │
│ │ e.g., Document successfully picked  │ │
│ │ up with valid ID                    │ │
│ └─────────────────────────────────────┘ │
├─────────────────────────────────────────┤
│ [Cancel]              [Mark Complete]   │
└─────────────────────────────────────────┘
```

**Cancel Appointment:**
```
┌─────────────────────────────────────────┐
│ ✗ Cancel Appointment                    │
│ Provide a reason for cancellation.      │
│ The resident will be notified.          │
├─────────────────────────────────────────┤
│ Cancellation Reason *                   │
│ ┌─────────────────────────────────────┐ │
│ │ e.g., Resident requested            │ │
│ │ cancellation, Document no longer    │ │
│ │ needed                              │ │
│ └─────────────────────────────────────┘ │
├─────────────────────────────────────────┤
│ [Cancel]        [Cancel Appointment]    │
└─────────────────────────────────────────┘
```

**Reschedule:**
```
┌─────────────────────────────────────────┐
│ 📝 Reschedule Appointment               │
│ Change the appointment date and time.   │
│ The resident will be notified.          │
├─────────────────────────────────────────┤
│ New Date & Time *                       │
│ ┌─────────────────────────────────────┐ │
│ │ [2024-12-05 10:00]                  │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ Reschedule Reason (Optional)            │
│ ┌─────────────────────────────────────┐ │
│ │ e.g., Staff unavailable             │ │
│ └─────────────────────────────────────┘ │
├─────────────────────────────────────────┤
│ [Cancel]                [Reschedule]    │
└─────────────────────────────────────────┘
```

**No-Show:**
```
┌─────────────────────────────────────────┐
│ ✗ Mark as No-Show                       │
│ Resident did not appear at scheduled    │
│ time. Tracked for administrative        │
│ purposes.                               │
├─────────────────────────────────────────┤
│ Additional Notes (Optional)             │
│ ┌─────────────────────────────────────┐ │
│ │ e.g., Called to confirm, no         │ │
│ │ response                            │ │
│ └─────────────────────────────────────┘ │
├─────────────────────────────────────────┤
│ [Cancel]                [Mark No-Show]  │
└─────────────────────────────────────────┘
```

## Technical Implementation

### Files Modified

1. **`apps/admin-portal/app/(dashboard)/communication/actions.ts`**
   - Added `notes`, `document_request_id`, `created_at` to `AppointmentItem` interface
   - Updated `fetchAppointments()` to include new fields and order by schedule_date
   - Added `DocumentRequestInfo` interface
   - Added `fetchDocumentRequestForAppointment()` server action
   - Added `manageAppointment()` comprehensive management server action
   - Updated `updateAppointmentStatus()` to accept "No-Show" status

2. **`apps/admin-portal/app/(dashboard)/communication/appointments/page.tsx`**
   - Added `manageAppointment` and `fetchDocumentRequestForAppointment` to imports
   - Passed `onManage` and `fetchDocumentRequest` props to AppointmentsClient

3. **`apps/admin-portal/app/(dashboard)/communication/appointments/AppointmentsClient.tsx`**
   - Added "No-Show" status to Status type union
   - Updated `AppointmentRow` interface with `notes`, `document_request_id`, `created_at`
   - Added `DocumentRequestInfo` interface
   - Updated component props to include `onManage` and `fetchDocumentRequest`
   - Added comprehensive management modal state variables
   - Added `useEffect` to auto-fetch linked document requests
   - Implemented `openManagementModal()`, `closeManagementModal()`, `submitManagement()`
   - Replaced simple detail modal with comprehensive management modal
   - Added quick action buttons (Complete, No-Show, Reschedule, Cancel)
   - Added action-specific forms with validation
   - Added linked document request display with external link
   - Added audit trail display
   - Updated status styles and legend to include "No-Show"

4. **`apps/resident-pwa/app/(app)/requests/page.tsx`**
   - **CRITICAL FIX:** Removed `updated_at` field from appointment update in `handleReschedule()`

### Database Schema (Already Migrated)

```sql
-- appointments table columns (from migration 20261202000000)
- id (uuid, PK)
- resident_id (uuid, FK → residents)
- type (text)
- schedule_date (timestamptz)
- status (text) -- Now includes "No-Show"
- notes (text) -- Added by migration
- document_request_id (uuid, FK → document_requests) -- Added by migration
- created_at (timestamptz)

-- document_requests table columns (partial)
- pickup_appointment_id (uuid, FK → appointments) -- Added by migration
```

### Server Action: `manageAppointment()`

**Input:**
```typescript
{
  id: string;                      // Appointment ID
  status: Status;                  // New status
  notes?: string;                  // Optional notes
  reschedule_date?: string | null; // ISO date string for reschedule
  cancel_reason?: string;          // Cancellation reason
}
```

**Validation:**
- Status must be valid ("Pending", "Approved", "Cancelled", "Completed", "No-Show")
- Reschedule date must be valid ISO string and in the future
- Cancel reason required when cancelling

**Workflow:**
1. Build update payload based on action type
2. If rescheduling: validate date, update `schedule_date`, append notes
3. If cancelling: prefix notes with "Cancelled: {reason}"
4. Update appointment in database
5. Create audit log entry with full action details
6. **If completed AND linked to document:**
   - Update document_requests status to "Released"
   - Create separate audit log for document release
7. Return success

**Audit Log Details Captured:**
```json
{
  "appointment_id": "uuid",
  "status": "Completed",
  "reschedule_date": "2024-12-05T10:00:00Z" | null,
  "notes": "text",
  "cancel_reason": "text"
}
```

## Security & Permissions

### RBAC Requirements
All appointment management actions require:
- Module: `communication`
- Permission: `canEdit`

Checked via: `checkUserPermission(user.id, "communication", "canEdit")`

### Validation Rules

**Complete:**
- Cannot complete already completed or cancelled appointments
- Notes are optional but recommended

**Cancel:**
- Cancellation reason is REQUIRED
- Cannot cancel already completed appointments
- Reason stored in notes with "Cancelled: " prefix

**No-Show:**
- Cannot mark completed or cancelled appointments as no-show
- Notes optional (defaults to "Resident did not show up for appointment.")

**Reschedule:**
- New date MUST be in the future
- Cannot reschedule completed or cancelled appointments
- Date stored as ISO 8601 timestamp
- Original schedule preserved in notes

## Integration with Document Pickup System

### Auto-Created Pickup Appointments
When document request status changes to "Ready for Pickup":
1. Trigger `auto_create_pickup_appointment()` fires
2. Creates appointment 3 business days ahead, 9:00 AM
3. Sets `document_request_id` link in appointments table
4. Sets `pickup_appointment_id` link in document_requests table
5. Status set to "Approved" (pre-approved)

### Admin Completion Workflow
When admin marks pickup appointment as **Completed**:
1. Appointment status → "Completed"
2. **Automatic:** Document status → "Released"
3. Audit logs created for both actions
4. Resident receives notification (if implemented)

### View Document Request from Appointment
Admin can:
- See document type, status, request date in appointment modal
- Click "View Request" link to open Documents module
- Cross-reference between Communication and Documents modules

## User Workflows

### Scenario 1: Successful Pickup
1. Admin sees appointment in calendar
2. Resident arrives with valid ID
3. Admin opens appointment → Click "Mark Complete"
4. Add notes: "Document picked up. Valid ID presented."
5. Click "Mark Complete" button
6. ✅ Appointment status → "Completed"
7. ✅ Document status → "Released" (automatic)
8. ✅ Audit trail created

### Scenario 2: Resident No-Show
1. Scheduled time passes, resident doesn't arrive
2. Admin opens appointment → Click "No-Show"
3. Add notes: "Called to confirm, no answer."
4. Click "Mark No-Show" button
5. ✅ Appointment status → "No-Show"
6. ✅ Document remains "Ready for Pickup"
7. ✅ Tracked for administrative records

### Scenario 3: Reschedule Request
1. Resident calls barangay office
2. Admin opens appointment → Click "Reschedule"
3. Select new date: December 5, 2024, 2:00 PM
4. Add reason: "Resident requested different time."
5. Click "Reschedule" button
6. ✅ Appointment date updated
7. ✅ Status remains "Approved"
8. ✅ Original schedule preserved in notes

### Scenario 4: Cancellation
1. Resident no longer needs document
2. Admin opens appointment → Click "Cancel"
3. Enter reason: "Resident requested cancellation via phone."
4. Click "Cancel Appointment" button
5. ✅ Appointment status → "Cancelled"
6. ✅ Reason stored in notes
7. ✅ Document remains "Ready for Pickup" (staff decision to dispose)

## Testing Checklist

### Unit Tests Required
- [ ] `manageAppointment()` with complete action
- [ ] `manageAppointment()` with cancel action (with/without reason)
- [ ] `manageAppointment()` with no-show action
- [ ] `manageAppointment()` with reschedule action (future/past dates)
- [ ] `fetchDocumentRequestForAppointment()` with valid/invalid IDs
- [ ] Permission checks (authorized/unauthorized users)

### Integration Tests Required
- [ ] Complete pickup appointment → Document status changes to "Released"
- [ ] Complete regular appointment → No document update
- [ ] Audit log entries created for all actions
- [ ] Linked document request displays correctly in modal
- [ ] Reschedule updates schedule_date correctly
- [ ] Cancel stores reason in notes with "Cancelled: " prefix

### UI/UX Tests Required
- [ ] Modal opens and closes properly
- [ ] Quick action buttons enable/disable based on status
- [ ] Form validation shows errors correctly
- [ ] Loading states display (fetching document, saving changes)
- [ ] "View Request" link opens in new tab
- [ ] Calendar updates after action completed
- [ ] Mobile responsiveness (modal scrolling, button sizes)

### End-to-End Tests Required
1. **Happy Path: Document Pickup**
   - Admin approves document request
   - Wait for appointment to be created (3 business days)
   - Verify appointment appears in calendar
   - Verify appointment appears in resident PWA
   - Admin marks as completed
   - Verify document status is "Released"
   - Verify audit logs created

2. **Reschedule Flow**
   - Admin opens appointment
   - Reschedules to new date
   - Verify calendar updates
   - Verify resident sees new date in PWA
   - Verify notes include original schedule

3. **No-Show and Retry**
   - Mark appointment as no-show
   - Admin creates new appointment for same resident
   - Complete successfully
   - Verify document released on second attempt

## Browser Console Testing

### Test Resident Reschedule (PWA)
1. Open: `http://localhost:3001/requests`
2. Find appointment with "Ready for Pickup" status
3. Click "Reschedule Pickup"
4. Select future weekday date
5. Verify no console errors
6. ✅ Success: Appointment updated, no 400 error

### Test Admin Management (Portal)
1. Open: `http://localhost:3000/communication/appointments`
2. Click on any appointment in calendar
3. Verify modal opens with all details
4. If linked to document, verify document details load
5. Try each quick action:
   - Complete
   - No-Show
   - Reschedule
   - Cancel
6. Verify no console errors
7. ✅ Success: Actions work, audit logs created

## Performance Considerations

### Database Queries
- `fetchAppointments()`: Single query with JOIN, ordered by schedule_date
- `fetchDocumentRequestForAppointment()`: Single query by ID
- `manageAppointment()`: 2-3 queries (update appointment, insert audit, update document if applicable)

### Optimization Opportunities
- **Future:** Cache resident list in appointment creation modal
- **Future:** Implement realtime subscriptions for appointment updates
- **Future:** Add pagination for large appointment lists
- **Future:** Lazy load document request details (already implemented via useEffect)

## Future Enhancements

### Phase 2 Features
- [ ] Bulk action support (mark multiple as no-show)
- [ ] SMS/email notifications on reschedule/cancel
- [ ] Appointment reminders (1 day before)
- [ ] Admin dashboard statistics (completion rate, no-show rate)
- [ ] Export appointment history to CSV/PDF
- [ ] Recurring appointments support
- [ ] Waiting list for fully booked slots

### Phase 3 Features
- [ ] AI-powered scheduling suggestions
- [ ] Integration with Google Calendar / Outlook
- [ ] Video call appointments (remote consultations)
- [ ] Multi-language support for notifications
- [ ] Appointment feedback/rating system

## Maintenance Notes

### Regular Tasks
- **Weekly:** Review no-show appointments, follow up with residents
- **Monthly:** Analyze appointment statistics, identify bottlenecks
- **Quarterly:** Review audit logs for suspicious patterns
- **Yearly:** Archive old appointments (status: Completed, Cancelled, No-Show)

### Monitoring
- Track average completion rate (target: >85%)
- Track no-show rate (target: <15%)
- Track reschedule frequency (indicator of scheduling issues)
- Monitor audit log for unusual admin activity

## Documentation Status

- [x] Implementation complete
- [x] Critical bug fixed
- [x] TypeScript compilation passing
- [x] Integration with document pickup system
- [x] Audit trail implementation
- [ ] Unit tests (pending)
- [ ] Integration tests (pending)
- [ ] End-to-end tests (pending)

## Support

For questions or issues with the appointment management system:
1. Check this documentation first
2. Review audit logs for action history
3. Test in development environment
4. Report bugs with:
   - Browser console errors
   - Steps to reproduce
   - Expected vs actual behavior
   - Appointment ID and timestamp

---

**Last Updated:** December 2, 2024  
**Author:** Kiro AI Development Team  
**Status:** ✅ Production Ready (Pending Tests)
