# Admin Quick Guide: Appointment Management

## 🚀 Quick Start

### Access
Navigate to: **Communication → Appointments**  
URL: `http://localhost:3000/communication/appointments`

---

## 📋 Common Tasks

### ✅ Mark Appointment Complete
**When to use:** Resident showed up, appointment was successful

1. Click appointment in calendar
2. Click **"Mark Complete"** button
3. Add optional notes (e.g., "Document picked up with valid ID")
4. Click **"Mark Complete"** to confirm

**Result:**
- ✅ Appointment status → Completed
- ✅ If document pickup: Document status → Released (automatic)

---

### ⚠️ Mark as No-Show
**When to use:** Resident didn't show up at scheduled time

1. Click appointment in calendar
2. Click **"No-Show"** button
3. Add optional notes (e.g., "Called to confirm, no answer")
4. Click **"Mark No-Show"** to confirm

**Result:**
- ✅ Appointment status → No-Show
- ✅ Tracked for records

---

### 📅 Reschedule Appointment
**When to use:** Resident requests different date/time

1. Click appointment in calendar
2. Click **"Reschedule"** button
3. Select new date and time
4. Add optional reason (e.g., "Resident called to request change")
5. Click **"Reschedule"** to confirm

**Result:**
- ✅ Appointment moved to new date
- ✅ Calendar updates immediately
- ✅ Original schedule saved in notes

---

### ❌ Cancel Appointment
**When to use:** Appointment needs to be cancelled

1. Click appointment in calendar
2. Click **"Cancel"** button
3. **Enter cancellation reason** (required)
4. Click **"Cancel Appointment"** to confirm

**Result:**
- ✅ Appointment status → Cancelled
- ✅ Reason recorded for audit

---

## 🔍 View Document Details

If appointment is for document pickup:
- **Document info** shows automatically in appointment modal
- Click **"View Request →"** to open full document request
- See document type, status, and request date

---

## 📊 Status Meanings

| Status | Color | Meaning |
|--------|-------|---------|
| **Pending** | 🟡 Amber | Waiting for approval |
| **Approved** | 🟢 Green | Confirmed and scheduled |
| **Completed** | 🔵 Blue | Successfully completed |
| **Cancelled** | ⚪ Gray | Cancelled by admin or resident |
| **No-Show** | 🔴 Red | Resident didn't appear |

---

## ⚡ Quick Actions Summary

```
┌─────────────────────────────────────────────────┐
│ Appointment for: Juan Dela Cruz                 │
│ Type: Document Pickup: Barangay Clearance       │
│ Scheduled: Dec 5, 2024, 9:00 AM                 │
├─────────────────────────────────────────────────┤
│ Quick Actions:                                  │
│                                                 │
│  [✓ Mark Complete]    [✗ No-Show]              │
│  [📝 Reschedule]      [✗ Cancel]               │
└─────────────────────────────────────────────────┘
```

---

## 🚨 Important Notes

### ✅ DO:
- Mark complete when resident picks up document
- Add notes for clarity (optional but helpful)
- Use no-show for tracking purposes
- Provide cancellation reason always

### ❌ DON'T:
- Mark complete if resident didn't show up (use No-Show)
- Cancel without providing reason
- Reschedule to past dates
- Forget to verify ID for document pickups

---

## 🆘 Troubleshooting

### "Cannot mark complete"
**Reason:** Appointment already completed or cancelled  
**Solution:** Check current status in modal

### "Document not released after completion"
**Reason:** Appointment not linked to document request  
**Solution:** Verify in Documents module, may need manual update

### "Reschedule button disabled"
**Reason:** Appointment already completed or cancelled  
**Solution:** Create new appointment instead

---

## 📞 Need Help?

1. Check appointment ID in modal (bottom of details)
2. Review audit logs for action history
3. Contact IT support with appointment ID
4. Report any errors or issues

---

## 🎓 Training Tips

### New Staff
1. Practice marking test appointments as complete
2. Try rescheduling to future dates
3. Test cancel with reason
4. Review linked document requests

### Best Practices
- Always add notes when completing document pickups
- Call residents before marking no-show
- Provide clear cancellation reasons
- Double-check date when rescheduling

---

**Last Updated:** December 2, 2024  
**Version:** 1.0  
**For Questions:** Contact IT Department
