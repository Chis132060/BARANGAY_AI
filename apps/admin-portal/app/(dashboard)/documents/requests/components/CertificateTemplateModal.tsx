"use client";

import { useEffect, useState } from "react";
import { Printer, X, FileCheck, CreditCard, FileText, ImagePlus, UserCheck } from "lucide-react";
import type { DocumentRequestItem } from "../../actions";
import { resolveRequestResidentPhotoUrl } from "../../actions";
import { createClient } from "@/lib/supabase/client";
import { fetchDocumentTemplateSettingsAction } from "../../../administration/settings/actions";
import {
  DEFAULT_TEMPLATE_SETTINGS,
  getDefaultTemplateForService,
  interpolateTemplateBody,
  normalizeServiceKey,
  type DocumentTemplateSettings,
} from "@/lib/template-settings-schema";

interface CertificateTemplateModalProps {
  request: DocumentRequestItem | null;
  initialTemplateSettings?: DocumentTemplateSettings;
  isOpen: boolean;
  onClose: () => void;
}

function isIdCardDocument(title: string) {
  return /\b(?:BARANGAY\s+ID|RESIDENT\s+CERTIFICATE|IDENTIFICATION)\b/i.test(title);
}

export function CertificateTemplateModal({ request, initialTemplateSettings, isOpen, onClose }: CertificateTemplateModalProps) {
  const [settings, setSettings] = useState<DocumentTemplateSettings>(initialTemplateSettings || DEFAULT_TEMPLATE_SETTINGS);
  const [certNumber] = useState(() => `CERT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
  const [generating, setGenerating] = useState(false);
  const [generatedId, setGeneratedId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<"certificate" | "id_card">("certificate");
  const [residentPhotoUrl, setResidentPhotoUrl] = useState<string | null>(null);
  const [photoSourceNote, setPhotoSourceNote] = useState<string>("");
  const [photoLoading, setPhotoLoading] = useState(false);
  const [customPhotoPreview, setCustomPhotoPreview] = useState<string | null>(null);
  const supabase = createClient();

  const rawServiceName = request?.document_type?.name || "Barangay Clearance";
  const serviceKey = normalizeServiceKey(rawServiceName);
  const serviceOverride = settings.service_templates?.[serviceKey] || getDefaultTemplateForService(rawServiceName);
  const docTitle = (serviceOverride.title_override || rawServiceName).toUpperCase();

  useEffect(() => {
    if (!isOpen || !request) return;
    const reqName = request.document_type?.name || "";
    const baseSettings = initialTemplateSettings || DEFAULT_TEMPLATE_SETTINGS;
    setSettings(baseSettings);
    const initialKey = normalizeServiceKey(reqName);
    const configuredInitial = baseSettings.service_templates?.[initialKey]?.layout_mode;
    const defaultMode =
      configuredInitial === "id_card" || configuredInitial === "certificate"
        ? configuredInitial
        : isIdCardDocument(reqName)
          ? "id_card"
          : "certificate";
    setLayoutMode(defaultMode);
    setGeneratedId(null);
    setCustomPhotoPreview(null);
    setResidentPhotoUrl(null);
    setPhotoSourceNote("");
    setPhotoLoading(true);

    let active = true;
    void fetchDocumentTemplateSettingsAction()
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        const key = normalizeServiceKey(reqName);
        const configuredLayout = loaded.service_templates?.[key]?.layout_mode;
        if (configuredLayout === "id_card" || configuredLayout === "certificate") {
          setLayoutMode(configuredLayout);
        }
      })
      .catch(() => {});

    void resolveRequestResidentPhotoUrl(request.id)
      .then((res) => {
        if (!active) return;
        setResidentPhotoUrl(res.signedUrl);
        setPhotoSourceNote(res.sourceLabel || "");
      })
      .catch((err) => {
        console.warn("Unable to resolve resident photo for template:", err);
      })
      .finally(() => {
        if (active) setPhotoLoading(false);
      });

    return () => { active = false; };
  }, [isOpen, request]);

  if (!isOpen || !request) return null;

  const residentName = request.resident
    ? `${request.resident.first_name} ${request.resident.middle_name ? request.resident.middle_name + " " : ""}${request.resident.last_name}`.toUpperCase()
    : "RESIDENT NAME";

  const rawAddresses = request.resident?.addresses as
    | { house_number?: string; street?: string; purok?: string }
    | { house_number?: string; street?: string; purok?: string }[]
    | undefined;
  const addrObj = Array.isArray(rawAddresses) ? rawAddresses[0] : rawAddresses;
  const address = addrObj
    ? `${addrObj.house_number ? addrObj.house_number + ", " : ""}${addrObj.street ? addrObj.street + ", " : ""}${addrObj.purok || "Purok 1"}, ${settings.barangay_name}`
    : `Purok 1, ${settings.barangay_name}`;

  const purpose = request.form_data?.purpose || request.remarks || "General official transactions";
  const civilStatus = request.resident?.civil_status || "Single";
  const birthDateLabel = request.resident?.birth_date
    ? new Date(request.resident.birth_date).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
    : "On File";
  const currentDate = new Date().toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const validUntilDate = new Date(
    Date.now() + settings.id_card_validity_months * 30 * 24 * 60 * 60 * 1000
  ).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

  const idCardNumber =
    request.resident?.resident_code ||
    `BRY-ID-${request.resident_id.slice(0, 8).toUpperCase()}`;
  const effectivePhotoUrl = customPhotoPreview || residentPhotoUrl;

  const handlePrint = async () => {
    setGenerating(true);
    const printable = document.getElementById("printable-certificate");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !printable) {
      alert("Please sign in as an authorized Barangay staff member before generating a document.");
      setGenerating(false);
      return;
    }

    const contentHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${docTitle}</title></head><body>${printable.outerHTML}</body></html>`;
    const { data, error } = await supabase.from("documents").insert({
      request_id: request.id,
      file_url: `generated://${request.id}/${certNumber}.html`,
      generated_by: user.id,
      uploaded_by: user.id,
      document_kind: "generated",
      template_key: layoutMode === "id_card" ? "barangay-id-card-v1" : "barangay-certificate-v1",
      document_number: layoutMode === "id_card" ? idCardNumber : certNumber,
      content_html: contentHtml,
      field_snapshot: {
        request_id: request.id,
        document_type: docTitle,
        layout_mode: layoutMode,
        resident_name: residentName,
        purpose,
        fee_amount: request.fee_amount,
        payment_status: request.payment_status,
      },
      generated_at: new Date().toISOString(),
    }).select("id").single();

    setGenerating(false);
    if (error) {
      alert(`Unable to save generated document: ${error.message}`);
      return;
    }
    setGeneratedId(data?.id || null);
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full max-h-[94vh] flex flex-col overflow-hidden border border-gray-100">
        {/* Modal Toolbar */}
        <div className="print:hidden px-5 py-3.5 bg-white border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-1.5 bg-blue-50 rounded-lg border border-blue-100">
              <FileCheck className="h-4 w-4 text-blue-600" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900 leading-tight">Official Document &amp; ID Generator</h2>
              <p className="text-[11px] text-gray-500 leading-tight">
                Request #{request.id.slice(0, 8).toUpperCase()} · Using live template settings
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Template Layout Switcher */}
            <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLayoutMode("certificate")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
                  layoutMode === "certificate" ? "bg-white text-blue-700 shadow-2xs" : "text-gray-600"
                }`}
              >
                <FileText className="h-3.5 w-3.5" /> Certificate
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("id_card")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
                  layoutMode === "id_card" ? "bg-white text-blue-700 shadow-2xs" : "text-gray-600"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" /> Barangay ID Card
              </button>
            </div>

            {layoutMode === "id_card" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{effectivePhotoUrl ? "Replace Photo" : "Upload Photo"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setCustomPhotoPreview(URL.createObjectURL(file));
                      setPhotoSourceNote("Uploaded staff capture");
                    }
                  }}
                />
              </label>
            )}

            <button
              type="button"
              onClick={handlePrint}
              disabled={generating}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-all disabled:opacity-60"
            >
              <Printer className="h-3.5 w-3.5" /> {generating ? "Saving..." : generatedId ? "Print Again" : "Generate & Print"}
            </button>
            <button
              type="button"
              aria-label="Close document generator"
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-50 rounded-lg transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Preview Body */}
        <div className="flex-1 overflow-y-auto px-6 py-8 bg-gray-100/70 flex justify-center">
          {layoutMode === "id_card" ? (
            /* ── Barangay ID / Resident Certificate Card Layout (Front & Back) ── */
            <div id="printable-certificate" className="w-full max-w-2xl space-y-6 print:space-y-6">
              {photoSourceNote && (
                <p className="print:hidden flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700">
                  <UserCheck className="h-3.5 w-3.5" /> Photo source: {photoSourceNote}
                </p>
              )}

              {/* ID FRONT */}
              <div
                className="relative mx-auto w-full max-w-[460px] overflow-hidden rounded-2xl border-2 bg-white shadow-lg print:shadow-none"
                style={{ borderColor: settings.primary_color }}
              >
                {settings.watermark_enabled && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.07]">
                    <img src={settings.right_seal_url} alt="" className="h-44 w-44 object-contain" />
                  </div>
                )}

                {/* Official ID Header Strip matching Certificate */}
                <div
                  className="relative flex items-center justify-between gap-2 px-4 py-2.5 text-white"
                  style={{ backgroundColor: settings.primary_color }}
                >
                  <img
                    src={settings.left_seal_url}
                    alt="Republic / City Seal"
                    className="h-11 w-11 rounded-full bg-white p-0.5 object-contain shrink-0"
                  />
                  <div className="text-center leading-tight min-w-0">
                    <p className="text-[9px] uppercase tracking-widest text-white/90">{settings.country_header}</p>
                    <p className="text-[9px] uppercase tracking-wider text-white/90">
                      {settings.province} · {settings.city_municipality}
                    </p>
                    <p className="text-xs font-extrabold uppercase tracking-wider">{settings.barangay_name}</p>
                    <p className="text-[9px] font-bold uppercase tracking-widest text-amber-200">{docTitle}</p>
                  </div>
                  <img
                    src={settings.right_seal_url}
                    alt="Barangay Seal"
                    className="h-11 w-11 rounded-full bg-white p-0.5 object-contain shrink-0"
                  />
                </div>

                {/* ID Front Body: Photo + Resident Identity */}
                <div className="relative grid grid-cols-[118px_1fr] gap-4 p-4 items-center">
                  <div className="space-y-1.5 text-center">
                    <div
                      className="h-32 w-28 mx-auto overflow-hidden rounded-xl border-2 bg-slate-100 flex items-center justify-center"
                      style={{ borderColor: settings.primary_color }}
                    >
                      {effectivePhotoUrl ? (
                        <img
                          src={effectivePhotoUrl}
                          alt={residentName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="px-2 text-[10px] font-semibold uppercase text-slate-400">
                          {photoLoading ? "Loading photo..." : "Resident Photo"}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[10px] font-extrabold tracking-tight" style={{ color: settings.primary_color }}>
                      {idCardNumber}
                    </p>
                  </div>

                  <div className="space-y-2 text-xs text-slate-800 min-w-0">
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Full Name</p>
                      <p className="text-sm font-extrabold leading-snug text-slate-900 break-words">{residentName}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Residential Address</p>
                      <p className="text-[11px] font-semibold leading-snug text-slate-800 break-words">{address}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Birth Date</p>
                        <p className="text-[11px] font-bold">{birthDateLabel}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Civil Status</p>
                        <p className="text-[11px] font-bold">{civilStatus}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Date Issued</p>
                        <p className="text-[11px] font-semibold">{currentDate}</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Valid Until</p>
                        <p className="text-[11px] font-bold" style={{ color: settings.accent_color }}>{validUntilDate}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ID Front Footer */}
                <div className="relative flex items-end justify-between border-t border-slate-200 bg-slate-50/90 px-4 py-2.5 text-center">
                  <div className="w-36">
                    <div className="border-b border-slate-400 h-5" />
                    <p className="mt-1 text-[9px] font-semibold uppercase text-slate-500">Bearer Signature</p>
                  </div>
                  <div className="w-44">
                    <p className="text-[11px] font-extrabold uppercase" style={{ color: settings.primary_color }}>
                      {settings.captain_name}
                    </p>
                    <p className="text-[9px] font-semibold text-slate-600">Punong Barangay</p>
                  </div>
                </div>
              </div>

              {/* ID BACK */}
              <div
                className="relative mx-auto w-full max-w-[460px] overflow-hidden rounded-2xl border-2 bg-white p-4 shadow-lg print:shadow-none"
                style={{ borderColor: settings.primary_color }}
              >
                <div className="flex items-center justify-between border-b pb-2 mb-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: settings.primary_color }}>
                    Official Resident Identification Card
                  </p>
                  <p className="font-mono text-[10px] font-bold text-slate-500">{idCardNumber}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-slate-400">Contact No.</p>
                    <p className="font-bold text-slate-800">{request.resident?.contact_number || settings.contact_number}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-slate-400">Gender</p>
                    <p className="font-bold text-slate-800">{request.resident?.gender || "Specified on record"}</p>
                  </div>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-slate-700 text-justify">
                  This certifies that the bearer whose photo and signature appear on the front is a bonafide registered resident of{" "}
                  <strong>{settings.barangay_name}</strong>, {settings.city_municipality}. If found, please return to{" "}
                  <strong>{settings.office_address}</strong> or call {settings.contact_number}.
                </p>
                <div className="mt-4 flex items-center justify-between border-t pt-2.5 text-[10px] text-slate-500">
                  <span>{settings.footer_note}</span>
                  <span className="font-mono font-semibold">Ref: {request.id.slice(0, 8).toUpperCase()}</span>
                </div>
              </div>
            </div>
          ) : (
            /* ── Configurable Printable Certificate Layout ── */
            <div
              id="printable-certificate"
              className="w-full max-w-[210mm] min-h-[280mm] bg-white text-gray-900 p-8 md:p-12 shadow-sm ring-1 ring-gray-200/80 relative flex flex-col justify-between print:shadow-none print:ring-0 print:p-8 print:m-0"
              style={{ fontFamily: "'Times New Roman', Times, serif" }}
            >
              {settings.watermark_enabled && (
                <div className="absolute inset-0 flex items-center justify-center opacity-[0.06] pointer-events-none">
                  <img src={settings.right_seal_url} alt="" className="h-96 w-96 object-contain" />
                </div>
              )}

              {/* Header / Letterhead */}
              <div className="border-b-4 border-double pb-4 text-center relative" style={{ borderColor: settings.primary_color }}>
                <div className="flex items-center justify-between">
                  <img
                    src={settings.left_seal_url}
                    alt="City Official Seal"
                    className="h-16 w-16 rounded-full object-contain"
                  />
                  <div className="text-center space-y-0.5">
                    <p className="text-xs font-serif uppercase tracking-widest text-gray-700">{settings.country_header}</p>
                    <p className="text-xs font-serif uppercase tracking-wider text-gray-700">
                      {settings.province} • {settings.city_municipality}
                    </p>
                    <p className="text-sm font-bold font-serif uppercase tracking-wider" style={{ color: settings.primary_color }}>
                      {settings.barangay_name}
                    </p>
                    <p className="text-[11px] font-serif italic text-gray-600">{settings.office_title}</p>
                  </div>
                  <img
                    src={settings.right_seal_url}
                    alt="Barangay Seal"
                    className="h-16 w-16 rounded-full object-contain"
                  />
                </div>
              </div>

              {/* Certificate Title */}
              <div className="text-center my-6">
                <h1
                  className="text-2xl md:text-3xl font-extrabold uppercase tracking-widest font-serif underline decoration-2 underline-offset-8"
                  style={{ color: settings.primary_color, textDecorationColor: settings.primary_color }}
                >
                  {docTitle}
                </h1>
                <p className="text-xs text-gray-500 mt-2 font-sans uppercase tracking-wider">
                  Control No: <span className="font-mono font-bold text-gray-800">{certNumber}</span>
                </p>
              </div>

              {/* Main Certificate Content */}
              <div className="space-y-5 text-sm md:text-base leading-relaxed text-justify text-gray-800 flex-1 px-4">
                <p className="font-bold text-sm tracking-wide">TO WHOM IT MAY CONCERN:</p>

                {interpolateTemplateBody(serviceOverride.body_template, {
                  resident_name: residentName,
                  civil_status: civilStatus.toLowerCase(),
                  address,
                  purpose,
                  date_issued: currentDate,
                  barangay_name: settings.barangay_name,
                  city_municipality: settings.city_municipality,
                  years_residing: String(request.form_data?.yearsResiding || "more than 1 year"),
                  business_name: String(request.form_data?.businessName || `${residentName} COMMERCIAL ENTERPRISE`),
                  business_nature: String(request.form_data?.businessNature || "Commercial Activity"),
                }).map((paragraph, idx) => (
                  <p key={idx} className="indent-8">
                    {paragraph}
                  </p>
                ))}

                <p className="indent-8">
                  This certification is issued upon the request of the aforementioned individual for the purpose of:
                </p>
                <div
                  className="p-3 bg-gray-50 border-l-4 font-bold text-sm uppercase tracking-wide"
                  style={{ borderColor: settings.primary_color, color: settings.primary_color }}
                >
                  {purpose}
                </div>

                <p className="indent-8">
                  Issued this <strong>{currentDate}</strong> at the {settings.office_title}, {settings.barangay_name}, {settings.city_municipality}, Philippines.
                </p>
              </div>

              {/* Signature & Seal Block */}
              <div className="mt-8 pt-6 border-t border-gray-300">
                <div className="grid grid-cols-2 gap-8 items-end">
                  <div className="space-y-4 text-center">
                    <div className="mx-auto border-2 border-gray-400 h-20 w-28 rounded-md bg-gray-50/50 p-1 flex items-center justify-center text-[10px] text-gray-400 uppercase">
                      Right Thumbmark
                    </div>
                    <div>
                      <div className="w-48 mx-auto border-b border-gray-800"></div>
                      <p className="text-xs font-bold uppercase mt-1">{residentName}</p>
                      <p className="text-[10px] text-gray-500">Applicant Signature</p>
                    </div>
                  </div>

                  <div className="text-center space-y-6">
                    <div>
                      <p className="text-xs text-gray-600 mb-6">Prepared by:</p>
                      <p className="text-xs font-bold uppercase text-gray-900">{settings.secretary_name}</p>
                      <p className="text-[10px] text-gray-500">Barangay Secretary</p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-600 mb-6">Approved &amp; Issued by:</p>
                      <p className="text-sm font-extrabold uppercase tracking-wider" style={{ color: settings.primary_color }}>
                        {settings.captain_name}
                      </p>
                      <p className="text-xs font-semibold text-gray-700">Punong Barangay</p>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-3 border-t border-dashed border-gray-200 flex justify-between items-center text-[10px] text-gray-500 font-sans">
                  <span>{settings.footer_note}</span>
                  <span>Fee Paid: ₱{request.fee_amount?.toFixed(2) || "0.00"} • {request.payment_status}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
