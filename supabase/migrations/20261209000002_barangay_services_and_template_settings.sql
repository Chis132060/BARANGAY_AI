-- Expand dynamic barangay services catalog, make self-service fee guards DB-driven,
-- and create configurable non-hardcoded document & Barangay ID template settings.

ALTER TABLE public.document_types
  ADD COLUMN IF NOT EXISTS default_fee numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS template_type text NOT NULL DEFAULT 'certificate',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.document_types
  DROP CONSTRAINT IF EXISTS document_types_template_type_check;
ALTER TABLE public.document_types
  ADD CONSTRAINT document_types_template_type_check CHECK (template_type IN ('certificate', 'id_card'));

-- Official Philippine Barangay Services & Documents Catalog (RA 7160, RA 11261, RA 8972/11861)
INSERT INTO public.document_types (name, description, requirements, requirements_json, default_fee, template_type, is_active)
VALUES
  (
    'Barangay Clearance',
    'Clearance for employment, ID application, police/NBI clearance, and government transactions.',
    'One valid government ID; proof of residency if required',
    '["One valid government ID","Proof of residency if required"]'::jsonb,
    50, 'certificate', true
  ),
  (
    'Certificate of Indigency',
    'Certification for financial, medical (AICS/DSWD/PCSO), scholarship, burial, or legal assistance.',
    'Purpose and household income information; supporting proof if required',
    '["Valid ID or Barangay record","Supporting proof of purpose if required"]'::jsonb,
    0, 'certificate', true
  ),
  (
    'Certificate of Residency',
    'Official certification of physical residency in the Barangay for school, banking, and government filings.',
    'Proof of address such as utility bill, lease, or landlord certification',
    '["Valid government ID","Proof of residency such as utility bill or lease"]'::jsonb,
    30, 'certificate', true
  ),
  (
    'Business Clearance',
    'Mandatory barangay clearance under RA 7160 Sec. 152(c) prior to city Mayor''s Permit / business renewal.',
    'DTI/SEC/CDA registration; owner ID/TIN; proof of business address; applicable clearances',
    '["DTI, SEC, or CDA registration","Owner valid ID and proof of business address"]'::jsonb,
    500, 'certificate', true
  ),
  (
    'Barangay ID',
    'Official Barangay Identification Card featuring resident portrait photo, official seals, and verified local address.',
    'One valid ID or proof of residency; recent 1x1 or 2x2 resident portrait photo',
    '["Valid government ID or proof of residency","Recent 1x1 or 2x2 resident portrait photo"]'::jsonb,
    50, 'id_card', true
  ),
  (
    'Resident Certificate',
    'Barangay Resident Certificate / ID card with verified resident portrait photo, barangay logo, and municipal seal.',
    'Proof of residency in the Barangay; recent resident portrait photo',
    '["Proof of residency in the Barangay","Recent resident portrait photo"]'::jsonb,
    30, 'id_card', true
  ),
  (
    'First-Time Jobseeker Certification (RA 11261)',
    'Fee-exempt Barangay Certification and Oath of Undertaking under RA 11261 waiving pre-employment government document fees for residents living 6+ months in the barangay.',
    'Valid ID or school ID; completed Oath of Undertaking before a barangay official (free of charge)',
    '["Valid ID or School ID","Proof of at least 6 months residency"]'::jsonb,
    0, 'certificate', true
  ),
  (
    'Certificate of Good Moral Character',
    'Certification of good community standing and no derogatory barangay or Lupong Tagapamayapa record for employment, scholarship, or school enrollment.',
    'Valid government or school ID',
    '["Valid government or school ID"]'::jsonb,
    50, 'certificate', true
  ),
  (
    'Solo Parent Barangay Certification',
    'Barangay certification confirming residency and solo-parent household status required for City Social Welfare (CSWDD) Solo Parent ID under RA 8972 / RA 11861.',
    'Valid government ID; child PSA birth certificate or supporting solo-parent proof',
    '["Valid government ID","Child PSA Birth Certificate or supporting proof"]'::jsonb,
    0, 'certificate', true
  ),
  (
    'Certificate of Low Income',
    'Certification of low household income for scholarships, hospital social services, or educational financial aid.',
    'Valid government ID; supporting school or hospital endorsement if available',
    '["Valid government ID"]'::jsonb,
    0, 'certificate', true
  ),
  (
    'Barangay Construction / Fencing Clearance',
    'Barangay clearance under RA 7160 for residential construction, renovation, fencing, or minor excavation within barangay boundaries.',
    'Valid government ID; proof of property ownership or authorization; simple site sketch',
    '["Valid government ID","Proof of lot ownership or owner authorization","Simple construction or fencing sketch"]'::jsonb,
    100, 'certificate', true
  ),
  (
    'Late Civil Registration Endorsement',
    'Barangay endorsement certification supporting delayed registration of birth, marriage, or death with the Local Civil Registrar.',
    'Valid government ID; hospital/baptismal record or PSA Negative Certification',
    '["Valid government ID","PSA Negative Certification or hospital/baptismal record"]'::jsonb,
    30, 'certificate', true
  )
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  requirements = EXCLUDED.requirements,
  requirements_json = EXCLUDED.requirements_json,
  default_fee = EXCLUDED.default_fee,
  template_type = EXCLUDED.template_type,
  is_active = true;

-- Replace hardcoded 4-service fee/allowlist trigger with DB-driven lookup from document_types.
CREATE OR REPLACE FUNCTION public.guard_resident_document_request_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_document_name text;
  v_default_fee numeric;
  v_is_active boolean;
  v_authoritative_fee numeric;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_barangay_staff() THEN
    IF TG_OP = 'INSERT' THEN
      SELECT lower(trim(name)), default_fee, COALESCE(is_active, true)
        INTO v_document_name, v_default_fee, v_is_active
        FROM public.document_types
       WHERE id = NEW.document_type_id;

      IF v_document_name IS NULL OR NOT v_is_active THEN
        RAISE EXCEPTION 'This document type is not available for resident self-service.' USING ERRCODE = '42501';
      END IF;

      v_authoritative_fee := COALESCE(
        v_default_fee,
        CASE v_document_name
          WHEN 'barangay clearance' THEN 50
          WHEN 'certificate of indigency' THEN 0
          WHEN 'certificate of residency' THEN 30
          WHEN 'business clearance' THEN 500
          ELSE NULL
        END
      );

      IF v_authoritative_fee IS NULL THEN
        RAISE EXCEPTION 'This document type is not available for resident self-service.' USING ERRCODE = '42501';
      END IF;

      NEW.fee_amount := v_authoritative_fee;
      NEW.payment_status := CASE WHEN v_authoritative_fee = 0 THEN 'Free' ELSE 'Unpaid' END;
      NEW.status := 'Pending';

      IF NEW.transaction_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.request_transactions rt
        WHERE rt.id = NEW.transaction_id AND rt.user_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'Request transaction does not belong to the signed-in resident.' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;

    IF NEW.fee_amount IS DISTINCT FROM OLD.fee_amount
      OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.resident_id IS DISTINCT FROM OLD.resident_id
      OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id THEN
      RAISE EXCEPTION 'Document fees, payment, status, and ownership are controlled by the barangay.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Configurable Certificate, Barangay ID, and Office Header Template Settings
CREATE TABLE IF NOT EXISTS public.document_template_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  country_header text NOT NULL DEFAULT 'Republic of the Philippines',
  province text NOT NULL DEFAULT 'Province of Agusan del Norte',
  city_municipality text NOT NULL DEFAULT 'City of Butuan',
  barangay_name text NOT NULL DEFAULT 'BARANGAY TANDANG SORA',
  office_title text NOT NULL DEFAULT 'Office of the Punong Barangay',
  office_address text NOT NULL DEFAULT 'Barangay Hall, Tandang Sora, Butuan City',
  contact_number text NOT NULL DEFAULT '(085) 815-0000',
  captain_name text NOT NULL DEFAULT 'HON. ROBERTO M. SANTOS',
  secretary_name text NOT NULL DEFAULT 'MARIA ELENA C. CRUZ',
  primary_color text NOT NULL DEFAULT '#1e3a8a',
  accent_color text NOT NULL DEFAULT '#2563eb',
  left_seal_url text NOT NULL DEFAULT '/city-seal.png',
  right_seal_url text NOT NULL DEFAULT '/logo.png',
  watermark_enabled boolean NOT NULL DEFAULT true,
  id_card_validity_months integer NOT NULL DEFAULT 24 CHECK (id_card_validity_months BETWEEN 1 AND 120),
  footer_note text NOT NULL DEFAULT 'Not valid without official Barangay Dry Seal.',
  ai_chatbot_enabled boolean NOT NULL DEFAULT true,
  service_templates jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.document_template_settings
  ADD COLUMN IF NOT EXISTS service_templates jsonb NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO public.document_template_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.document_template_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.document_template_settings TO authenticated;
GRANT INSERT, UPDATE ON public.document_template_settings TO authenticated;

DROP POLICY IF EXISTS "Document template settings readable by authenticated" ON public.document_template_settings;
CREATE POLICY "Document template settings readable by authenticated"
  ON public.document_template_settings FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Document template settings editable by staff" ON public.document_template_settings;
CREATE POLICY "Document template settings editable by staff"
  ON public.document_template_settings FOR ALL TO authenticated
  USING (public.is_barangay_staff())
  WITH CHECK (public.is_barangay_staff());
