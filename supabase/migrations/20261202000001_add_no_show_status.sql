-- Migration: Add "No-Show" status support for appointments
-- Purpose: Ensure database accepts "No-Show" status and maintains data integrity
-- Date: December 2, 2024

-- Drop existing constraint if it exists
ALTER TABLE appointments 
DROP CONSTRAINT IF EXISTS appointments_status_check;

-- Add updated constraint including "No-Show"
ALTER TABLE appointments 
ADD CONSTRAINT appointments_status_check 
CHECK (status IN ('Pending', 'Approved', 'Cancelled', 'Completed', 'No-Show'));

-- Add helpful comment
COMMENT ON CONSTRAINT appointments_status_check ON appointments IS 
'Valid appointment statuses: Pending (resident created), Approved (staff confirmed), Completed (successful), Cancelled (terminated), No-Show (resident did not appear)';

-- Create index for appointment status queries (if not exists)
CREATE INDEX IF NOT EXISTS idx_appointments_status 
ON appointments(status) 
WHERE status IN ('Pending', 'Approved');

-- Add index for no-show tracking and analytics
CREATE INDEX IF NOT EXISTS idx_appointments_no_show 
ON appointments(resident_id, schedule_date) 
WHERE status = 'No-Show';

COMMENT ON INDEX idx_appointments_no_show IS 
'Supports no-show rate analytics and resident appointment history queries';
