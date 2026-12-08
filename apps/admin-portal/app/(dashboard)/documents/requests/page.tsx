import { fetchDocumentRequests, updateRequestStatus, verifyPayment, recordOfficePayment, DocumentRequestItem } from "../actions";
import { readTemplateSettings } from "@/lib/template-settings";
import { DEFAULT_TEMPLATE_SETTINGS, type DocumentTemplateSettings } from "@/lib/template-settings-schema";
import { RequestsClient } from "./components/RequestsClient";

export const metadata = {
  title: "Document Requests Queue | Smart Barangay Admin",
  description: "Barangay document requests tracking queue and certificate generator.",
};

export default async function DocumentRequestsPage() {
  let initialRequests: DocumentRequestItem[] = [];
  let initialTemplateSettings: DocumentTemplateSettings = DEFAULT_TEMPLATE_SETTINGS;
  let loadError = false;

  try {
    const [reqs, tplSettings] = await Promise.all([
      fetchDocumentRequests(),
      readTemplateSettings().catch(() => DEFAULT_TEMPLATE_SETTINGS),
    ]);
    initialRequests = reqs;
    initialTemplateSettings = tplSettings;
  } catch (err: any) {
    console.error("Unable to load document requests:", err);
    loadError = true;
    // Never display fabricated resident requests when the database is unavailable.
    initialRequests = [];
  }

  return (
    <div>
      {loadError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          Document requests could not be loaded. The queue below may be incomplete. Please refresh the page or contact an administrator before processing requests.
        </div>
      )}
      <RequestsClient
        initialRequests={initialRequests}
        initialTemplateSettings={initialTemplateSettings}
        onRefresh={fetchDocumentRequests}
        onUpdateStatus={updateRequestStatus}
        onVerifyPayment={verifyPayment}
        onRecordPayment={recordOfficePayment}
      />
    </div>
  );
}
