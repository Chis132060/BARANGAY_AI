export interface ServiceTemplateOverride {
  layout_mode: "certificate" | "id_card";
  title_override?: string;
  body_template: string;
}

export interface DocumentTemplateSettings {
  country_header: string;
  province: string;
  city_municipality: string;
  barangay_name: string;
  office_title: string;
  office_address: string;
  contact_number: string;
  captain_name: string;
  secretary_name: string;
  primary_color: string;
  accent_color: string;
  left_seal_url: string;
  right_seal_url: string;
  watermark_enabled: boolean;
  id_card_validity_months: number;
  footer_note: string;
  ai_chatbot_enabled: boolean;
  service_templates: Record<string, ServiceTemplateOverride>;
}

export const TEMPLATE_PLACEHOLDERS = [
  "{{resident_name}}",
  "{{civil_status}}",
  "{{address}}",
  "{{purpose}}",
  "{{date_issued}}",
  "{{barangay_name}}",
  "{{city_municipality}}",
] as const;

export const DEFAULT_GENERAL_CERTIFICATE_BODY =
  "This is to certify that {{resident_name}}, of legal age, {{civil_status}}, Filipino, is a bonafide resident of {{address}}.\n\nThis further certifies that the subject individual has NO DEROGATORY RECORD / PENDING CASE on file with the Barangay Office or Lupong Tagapamayapa, and is known to be of good moral character and standing in the community.";

export const DEFAULT_SERVICE_TEMPLATES: Record<string, ServiceTemplateOverride> = {
  "barangay clearance": {
    layout_mode: "certificate",
    title_override: "BARANGAY CLEARANCE",
    body_template: DEFAULT_GENERAL_CERTIFICATE_BODY,
  },
  "certificate of indigency": {
    layout_mode: "certificate",
    title_override: "CERTIFICATE OF INDIGENCY",
    body_template:
      "This is to certify that {{resident_name}}, of legal age, {{civil_status}}, is a bonafide resident of {{address}}.\n\nThis further certifies that the above-named individual belongs to the Indigent / Low-Income Household bracket of this Barangay and qualifies for medical, financial, educational, or legal assistance.",
  },
  "certificate of residency": {
    layout_mode: "certificate",
    title_override: "CERTIFICATE OF RESIDENCY",
    body_template:
      "This is to certify that {{resident_name}}, of legal age, {{civil_status}}, is a permanent and registered resident of {{address}} for {{years_residing}}.\n\nBased on the records of this office, the subject individual is a law-abiding resident with no derogatory record filed in the Lupong Tagapamayapa.",
  },
  "business clearance": {
    layout_mode: "certificate",
    title_override: "BUSINESS CLEARANCE",
    body_template:
      "This is to certify that {{business_name}}, owned and operated by {{resident_name}}, located at {{address}}, has been granted this BARANGAY BUSINESS CLEARANCE pursuant to RA 7160 Section 152(c).\n\nThe said commercial establishment ({{business_nature}}) has conformed with Barangay rules and local ordinances.",
  },
  "first-time jobseeker certification (ra 11261)": {
    layout_mode: "certificate",
    title_override: "FIRST-TIME JOBSEEKER CERTIFICATION (RA 11261)",
    body_template:
      "This is to certify that {{resident_name}}, a resident of {{address}} for at least six (6) months, is a qualified First-Time Jobseeker under Republic Act No. 11261.\n\nPursuant to RA 11261, the bearer is entitled to fee-exempt issuance of eligible pre-employment government documents upon presentation of this certification and executed Oath of Undertaking.",
  },
  "certificate of good moral character": {
    layout_mode: "certificate",
    title_override: "CERTIFICATE OF GOOD MORAL CHARACTER",
    body_template:
      "This is to certify that {{resident_name}}, of legal age, {{civil_status}}, is a bonafide resident of {{address}}, is known to be of Good Moral Character, and has no derogatory record on file with the Office of the Punong Barangay or Lupong Tagapamayapa.",
  },
  "solo parent barangay certification": {
    layout_mode: "certificate",
    title_override: "SOLO PARENT BARANGAY CERTIFICATION",
    body_template:
      "This is to certify that {{resident_name}}, of legal age, is a bonafide resident of {{address}} and is recognized in Barangay records as a Solo Parent supporting dependent child/children in accordance with RA 8972 / RA 11861.",
  },
  "certificate of low income": {
    layout_mode: "certificate",
    title_override: "CERTIFICATE OF LOW INCOME",
    body_template:
      "This is to certify that {{resident_name}}, residing at {{address}}, belongs to a low-income household in need of scholarship, medical, or educational financial support.",
  },
  "barangay construction / fencing clearance": {
    layout_mode: "certificate",
    title_override: "BARANGAY CONSTRUCTION / FENCING CLEARANCE",
    body_template:
      "This is to certify that {{resident_name}} is granted this BARANGAY CONSTRUCTION / FENCING CLEARANCE for proposed residential repair or structure works at {{address}}, subject to city building regulations and local setback ordinances.",
  },
  "late civil registration endorsement": {
    layout_mode: "certificate",
    title_override: "LATE CIVIL REGISTRATION ENDORSEMENT",
    body_template:
      "This is to certify that {{resident_name}}, residing at {{address}}, is known to this Barangay and is hereby endorsed for Late Civil Registration assistance with the Local Civil Registrar.",
  },
  "barangay id": {
    layout_mode: "id_card",
    title_override: "BARANGAY ID",
    body_template:
      "This certifies that {{resident_name}}, residing at {{address}}, is a verified bonafide resident of {{barangay_name}}, {{city_municipality}}.",
  },
  "resident certificate": {
    layout_mode: "id_card",
    title_override: "RESIDENT CERTIFICATE",
    body_template:
      "This certifies that {{resident_name}}, residing at {{address}}, is a verified bonafide resident of {{barangay_name}}, {{city_municipality}}.",
  },
};

export function normalizeServiceKey(serviceName: string): string {
  return serviceName.trim().toLowerCase();
}

export function getDefaultTemplateForService(serviceName: string): ServiceTemplateOverride {
  const key = normalizeServiceKey(serviceName);
  if (DEFAULT_SERVICE_TEMPLATES[key]) {
    return DEFAULT_SERVICE_TEMPLATES[key];
  }
  const isIdCard = /\b(?:BARANGAY\s+ID|RESIDENT\s+CERTIFICATE|IDENTIFICATION)\b/i.test(serviceName);
  return {
    layout_mode: isIdCard ? "id_card" : "certificate",
    title_override: serviceName.trim().toUpperCase() || "BARANGAY CERTIFICATION",
    body_template: DEFAULT_GENERAL_CERTIFICATE_BODY,
  };
}

export function interpolateTemplateBody(
  template: string,
  vars: Record<string, string>
): string[] {
  const rendered = template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_match, rawKey) => {
    const key = String(rawKey).toLowerCase();
    return vars[key] ?? "";
  });
  return rendered
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean);
}

export const DEFAULT_TEMPLATE_SETTINGS: DocumentTemplateSettings = {
  country_header: "Republic of the Philippines",
  province: "Province of Agusan del Norte",
  city_municipality: "City of Butuan",
  barangay_name: "BARANGAY TANDANG SORA",
  office_title: "Office of the Punong Barangay",
  office_address: "Barangay Hall, Tandang Sora, Butuan City",
  contact_number: "(085) 815-0000",
  captain_name: "HON. HIGINIO S. CASTAÑARES",
  secretary_name: "MARIA ELENA C. CRUZ",
  primary_color: "#1e3a8a",
  accent_color: "#2563eb",
  left_seal_url: "/city-seal.png",
  right_seal_url: "/logo.png",
  watermark_enabled: true,
  id_card_validity_months: 24,
  footer_note: "Not valid without official Barangay Dry Seal.",
  ai_chatbot_enabled: true,
  service_templates: {},
};
