/** Supported document types shown by Ate Sora's in-chat application form.
 * Form creation is driven by the resident's question, never by model-generated text.
 */
export const DOCUMENT_FORMS = {
  clearance: { title: "Barangay Clearance", pattern: /\b(?:barangay|brgy)\s+clearance\b|\bclearance\s+(?:sa|ng)\s+barangay\b/i },
  indigency: { title: "Certificate of Indigency", pattern: /\bindigency\b|\bsertipiko\s+(?:sa|ng)\s+kakabus\b/i },
  residency: { title: "Certificate of Residency", pattern: /\b(?:certificate\s+of\s+residen(?:cy|ce)|residen(?:cy|ce)\s+certificate|proof\s+of\s+residen(?:cy|ce))\b/i },
  business: { title: "Business Clearance", pattern: /\bbusiness\s+(?:clearance|permit)\b|\bpermit\s+(?:sa|ng)\s+negosyo\b/i },
} as const;

export type DocumentFormId = keyof typeof DOCUMENT_FORMS;
export function isDocumentFormId(value: unknown): value is DocumentFormId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DOCUMENT_FORMS, value);
}

/** Return one unambiguous supported document; do not guess from a multi-document question. */
export function requestedDocumentForm(text: string): DocumentFormId | null {
  if (typeof text !== "string") return null;
  const matches = (Object.keys(DOCUMENT_FORMS) as DocumentFormId[]).filter((key) => DOCUMENT_FORMS[key].pattern.test(text));
  return matches.length === 1 ? matches[0] : null;
}

const CATALOG_REQUEST_INTENT =
  /\b(?:request|apply|application|kumuha|mag-?apply|kuhaon|pangayo|need|get|obtain|paano|unsaon|i want)\b/i;

/** Dynamically match any document in the live `document_types` catalog when a resident asks to request/apply for it. */
export function matchDynamicCatalogService(
  text: string,
  catalog: ReadonlyArray<{ id: string; name: string }>
): { id: string; name: string } | null {
  if (typeof text !== "string" || !CATALOG_REQUEST_INTENT.test(text) || !catalog.length) return null;
  const clean = text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const matches = catalog.filter((item) => {
    const baseName = item.name.replace(/\([^)]*\)/g, "").trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const fullName = item.name.trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (!baseName) return false;
    if (clean.includes(fullName) || clean.includes(baseName)) return true;
    const words = baseName.split(" ").filter((w) => w.length >= 3 && !["for", "and", "the", "with", "certificate", "barangay"].includes(w));
    return words.length > 0 && words.every((w) => clean.includes(w));
  });
  return matches.length === 1 ? matches[0] : null;
}
