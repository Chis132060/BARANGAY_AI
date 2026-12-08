"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Award, CreditCard, FileText, Printer, Search, Settings2 } from "lucide-react";
import { AdminTable } from "@/components/ui/AdminTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatRequestReference } from "@/lib/request-receipt";
import type { DocumentRequestItem } from "../../actions";
import type { DocumentTemplateSettings } from "@/lib/template-settings-schema";
import { CertificateTemplateModal } from "../../requests/components/CertificateTemplateModal";

interface CertificatesClientProps {
  certificates: DocumentRequestItem[];
  initialTemplateSettings: DocumentTemplateSettings;
  loadError?: string;
}

const STATUS_BADGE: Record<string, string> = {
  Approved: "bg-indigo-100 text-indigo-800 border-indigo-200",
  "Ready for Pickup": "bg-emerald-100 text-emerald-800 border-emerald-200",
  Released: "bg-purple-100 text-purple-800 border-purple-200",
  Completed: "bg-green-100 text-green-800 border-green-200",
};

export function CertificatesClient({
  certificates,
  initialTemplateSettings,
  loadError,
}: CertificatesClientProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [docTypeFilter, setDocTypeFilter] = useState("All");
  const [selectedCert, setSelectedCert] = useState<DocumentRequestItem | null>(null);

  const docTypes = useMemo(() => {
    const names = new Set<string>();
    for (const item of certificates) {
      names.add(item.document_type?.name || "Barangay Certificate");
    }
    return ["All", ...Array.from(names).sort((a, b) => a.localeCompare(b))];
  }, [certificates]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const compact = searchQuery.replace(/\s/g, "").toLowerCase();
    return certificates.filter((item) => {
      const docName = item.document_type?.name || "Barangay Certificate";
      if (docTypeFilter !== "All" && docName !== docTypeFilter) return false;
      if (!q) return true;
      const recipient = item.resident
        ? `${item.resident.first_name} ${item.resident.last_name}`.toLowerCase()
        : "";
      return (
        recipient.includes(q) ||
        docName.toLowerCase().includes(q) ||
        formatRequestReference(item.id).toLowerCase().includes(compact)
      );
    });
  }, [certificates, searchQuery, docTypeFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Certificates & ID Issuance"
          subtitle="Print official certificates and Barangay IDs for approved requests, or customize document templates."
          icon={Award}
        />
        <Link
          href="/administration/settings"
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          <Settings2 className="h-4 w-4" />
          Edit Certificate Templates
        </Link>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {loadError}
        </div>
      )}

      {/* Single-Row Search & Type Dropdown Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search issued certificates"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipient name, TS12-..., or type..."
              className="w-full rounded-xl border border-border bg-card pl-9 pr-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <select
            aria-label="Filter by certificate type"
            value={docTypeFilter}
            onChange={(e) => setDocTypeFilter(e.target.value)}
            className="rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {docTypes.map((dt) => (
              <option key={dt} value={dt}>
                {dt === "All" ? `All Document Types (${certificates.length})` : dt}
              </option>
            ))}
          </select>
        </div>

        <p className="text-xs font-medium text-muted-foreground">
          Showing {filtered.length} of {certificates.length} record(s)
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <AdminTable className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-6 py-4">Recipient &amp; Reference</th>
                <th className="px-6 py-4">Certificate / Document</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Date</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-sm text-muted-foreground">
                    No approved or issued certificates match this filter yet.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const docName = item.document_type?.name || "Barangay Certificate";
                  const isIdCard = /\b(?:BARANGAY\s+ID|RESIDENT\s+CERTIFICATE|IDENTIFICATION)\b/i.test(docName);
                  const recipient = item.resident
                    ? `${item.resident.first_name} ${item.resident.last_name}`
                    : "Applicant";
                  const refCode = formatRequestReference(item.id);
                  const badgeStyle = STATUS_BADGE[item.status] || "bg-slate-100 text-slate-700 border-slate-200";
                  const displayDate = item.released_date || item.requested_date;

                  return (
                    <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-foreground">{recipient}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-blue-700">{refCode}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                          {isIdCard ? (
                            <CreditCard className="h-4 w-4 text-indigo-600 shrink-0" />
                          ) : (
                            <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                          )}
                          {docName}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-muted-foreground">
                        {new Date(displayDate).toLocaleDateString("en-PH", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedCert(item)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {isIdCard ? "Print ID Card" : "Print Certificate"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </AdminTable>
        </div>
      </div>

      {selectedCert && (
        <CertificateTemplateModal
          request={selectedCert}
          initialTemplateSettings={initialTemplateSettings}
          isOpen={!!selectedCert}
          onClose={() => setSelectedCert(null)}
        />
      )}
    </div>
  );
}
