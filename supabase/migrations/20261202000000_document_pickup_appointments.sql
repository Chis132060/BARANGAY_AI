-- Migration: Link document requests to pickup appointments
-- Purpose: Auto-create pickup appointments when documents are approved

-- Add appointment reference to document_requests
ALTER TABLE document_requests 
ADD COLUMN IF NOT EXISTS pickup_appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL;

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_document_requests_pickup_appointment 
ON document_requests(pickup_appointment_id) WHERE pickup_appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_document_requests_status_ready 
ON document_requests(status, requested_date) WHERE status = 'Ready for Pickup';

CREATE INDEX IF NOT EXISTS idx_appointments_resident_schedule 
ON appointments(resident_id, schedule_date, status);

-- Add document_request_id to appointments for reverse lookup
ALTER TABLE appointments 
ADD COLUMN IF NOT EXISTS document_request_id UUID REFERENCES document_requests(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS notes TEXT;

-- Function to calculate next business day pickup
CREATE OR REPLACE FUNCTION calculate_pickup_date(approval_date TIMESTAMPTZ, days_ahead INTEGER DEFAULT 3)
RETURNS TIMESTAMPTZ AS $$
DECLARE
  pickup_date TIMESTAMPTZ;
  business_days_added INTEGER := 0;
  current_check_date TIMESTAMPTZ;
BEGIN
  current_check_date := approval_date;
  
  -- Add business days (skip weekends)
  WHILE business_days_added < days_ahead LOOP
    current_check_date := current_check_date + INTERVAL '1 day';
    
    -- Skip Saturday (6) and Sunday (0)
    IF EXTRACT(DOW FROM current_check_date) NOT IN (0, 6) THEN
      business_days_added := business_days_added + 1;
    END IF;
  END LOOP;
  
  -- Set time to 9:00 AM local time
  pickup_date := date_trunc('day', current_check_date) + INTERVAL '9 hours';
  
  RETURN pickup_date;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to auto-create pickup appointment when document is approved
CREATE OR REPLACE FUNCTION auto_create_pickup_appointment()
RETURNS TRIGGER AS $$
DECLARE
  pickup_schedule TIMESTAMPTZ;
  appointment_id UUID;
  doc_type_name TEXT;
BEGIN
  -- Only trigger when status changes to 'Ready for Pickup'
  IF NEW.status = 'Ready for Pickup' AND (OLD.status IS NULL OR OLD.status != 'Ready for Pickup') THEN
    
    -- Skip if appointment already exists
    IF NEW.pickup_appointment_id IS NOT NULL THEN
      RETURN NEW;
    END IF;
    
    -- Calculate pickup date (3 business days from now)
    pickup_schedule := calculate_pickup_date(now(), 3);
    
    -- Get document type name for appointment description
    SELECT name INTO doc_type_name 
    FROM document_types 
    WHERE id = NEW.document_type_id;
    
    -- Create appointment
    INSERT INTO appointments (
      resident_id,
      type,
      schedule_date,
      status,
      document_request_id,
      notes,
      created_at
    ) VALUES (
      NEW.resident_id,
      'Document Pickup: ' || COALESCE(doc_type_name, 'Document'),
      pickup_schedule,
      'Approved', -- Auto-approved pickup appointments
      NEW.id,
      'Auto-scheduled pickup appointment. Please bring valid ID.',
      now()
    )
    RETURNING id INTO appointment_id;
    
    -- Link appointment to document request
    NEW.pickup_appointment_id := appointment_id;
    NEW.pickup_date := pickup_schedule;
    NEW.pickup_instructions := 'Please proceed to Window 2 with 1 Valid ID during office hours (Mon-Fri, 8 AM - 5 PM).';
    
    -- Create notification for resident
    INSERT INTO notifications (
      user_id,
      title,
      message,
      created_at
    )
    SELECT 
      r.user_id,
      'Document Ready for Pickup',
      'Your ' || COALESCE(doc_type_name, 'document') || ' is ready! Pickup scheduled for ' || 
      to_char(pickup_schedule, 'FMDay, FMDD FMMonth YYYY at FMHH12:MI AM') || 
      '. You can reschedule if needed.',
      now()
    FROM residents r
    WHERE r.id = NEW.resident_id AND r.user_id IS NOT NULL;
    
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger
DROP TRIGGER IF EXISTS trigger_auto_create_pickup_appointment ON document_requests;
CREATE TRIGGER trigger_auto_create_pickup_appointment
  BEFORE UPDATE ON document_requests
  FOR EACH ROW
  EXECUTE FUNCTION auto_create_pickup_appointment();

-- Add helpful comments
COMMENT ON COLUMN document_requests.pickup_appointment_id IS 
'Links to the auto-generated pickup appointment when status is Ready for Pickup';

COMMENT ON COLUMN appointments.document_request_id IS 
'Links appointment to document request for pickup tracking';

COMMENT ON FUNCTION calculate_pickup_date IS 
'Calculates next available pickup date, skipping weekends, default 3 business days ahead';

COMMENT ON FUNCTION auto_create_pickup_appointment IS 
'Automatically creates pickup appointment when document request status changes to Ready for Pickup';

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION calculate_pickup_date TO authenticated;
GRANT EXECUTE ON FUNCTION auto_create_pickup_appointment TO authenticated;
