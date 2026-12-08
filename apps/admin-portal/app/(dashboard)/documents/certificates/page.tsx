import { fetchDocumentRequests, type DocumentRequestItem } from "../actions";
import { readTemplateSettings } from "@/lib/template-settings";
import { DEFAULT_TEMPLATE_SETTINGS, type DocumentTemplateSettings } from "@/lib/template-settings-schema";
import { CertificatesClient } from "./components/CertificatesClient";

export const metadata = { title: "Certificates & ID Issuance | Admin" };

export default async function CertificatesPage() {
  let requests: DocumentRequestItem[] = [];
  let initialTemplateSettings: DocumentTemplateSettings = DEFAULT_TEMPLATE_SETTINGS;
  let error = "";

  try {
    const [reqs, tplSettings] = await Promise.all([
      fetchDocumentRequests(),
      readTemplateSettings().catch(() => DEFAULT_TEMPLATE_SETTINGS),
    ]);
    requests = reqs;
    initialTemplateSettings = tplSettings;
  } catch (err: any) {
    error = err.message || "Unable to load certificate records.";
  }

  const certificates = requests.filter((item) =>
    ["Approved", "Ready for Pickup", "Released", "Completed"].includes(item.status)
  );

  return (
    <CertificatesClient
      certificates={certificates}
      initialTemplateSettings={initialTemplateSettings}
      loadError={error}
    />
  );
}
