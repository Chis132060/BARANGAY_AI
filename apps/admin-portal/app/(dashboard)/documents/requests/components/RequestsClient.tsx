"use client";

import { useState, useEffect, useMemo } from "react";
import { FileText, AlertCircle, X, Search } from "lucide-react";
import { RequestsTable } from "./RequestsTable";
import type { DocumentRequestItem } from "../../actions";
import type { DocumentTemplateSettings } from "@/lib/template-settings-schema";
import { formatRequestReference } from "@/lib/request-receipt";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/ui/PageHeader";

interface RequestsClientProps {
  initialRequests: DocumentRequestItem[];
  initialTemplateSettings?: DocumentTemplateSettings;
  onRefresh: (status: string) => Promise<DocumentRequestItem[]>;
  onUpdateStatus: (
    id: string,
    status: string,
    remarks?: string,
    customFee?: number,
    paymentStatus?: "Unpaid" | "Paid" | "Waived" | "Free",
    pickupInstructions?: string,
    paymentDueDate?: string,
    paymentReference?: string,
    paymentNotes?: string
  ) => Promise<{ success: boolean }>;
  onVerifyPayment: (
    paymentId: string,
    requestId: string,
    status: "Paid" | "Rejected",
    remarks?: string
  ) => Promise<{ success: boolean }>;
  onRecordPayment: (
    requestId: string,
    input: { payment_status: "Paid" | "Waived" | "Unpaid"; reference?: string; notes?: string }
  ) => Promise<{ success: boolean }>;
}

const STATUS_TABS = ["All", "Pending", "Approved", "Ready for Pickup", "Released", "Completed", "Rejected"] as const;

export function RequestsClient({ initialRequests, initialTemplateSettings, onRefresh, onUpdateStatus, onVerifyPayment, onRecordPayment }: RequestsClientProps) {
  const [requests, setRequests] = useState<DocumentRequestItem[]>(initialRequests);
  const [filter, setFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live counts per status from all requests (always use "All" base for counts)
  const [allRequests, setAllRequests] = useState<DocumentRequestItem[]>(initialRequests);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("admin-document-requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "document_requests" }, async () => {
        const [filtered, all] = await Promise.all([onRefresh(filter), onRefresh("All")]);
        setRequests(filtered);
        setAllRequests(all);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [filter, onRefresh]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const req of allRequests) {
      counts[req.status] = (counts[req.status] ?? 0) + 1;
    }
    return counts;
  }, [allRequests]);

  const displayedRequests = useMemo(() => {
    const activeSearch = searchQuery.trim();
    if (!activeSearch) return requests;
    const q = activeSearch.toLowerCase();
    const compact = activeSearch.replace(/\s/g, "").toLowerCase();
    return requests.filter((req) => {
      const residentName = req.resident ? `${req.resident.first_name} ${req.resident.last_name}`.toLowerCase() : "";
      const docName = (req.document_type?.name || "").toLowerCase();
      return (
        formatRequestReference(req.id).toLowerCase().includes(compact) ||
        req.id.toLowerCase().includes(q) ||
        residentName.includes(q) ||
        docName.includes(q)
      );
    });
  }, [requests, searchQuery]);

  async function handleFilterChange(newFilter: string) {
    setFilter(newFilter);
    setErrorMsg(null);
    const updated = await onRefresh(newFilter);
    setRequests(updated);
  }

  useEffect(() => {
    if (!errorMsg) return;
    const timer = window.setTimeout(() => setErrorMsg(null), 10000);
    return () => window.clearTimeout(timer);
  }, [errorMsg]);

  async function handleAction(
    requestId: string,
    status: string,
    remarks = "",
    customFee?: number,
    paymentStatus?: "Unpaid" | "Paid" | "Waived" | "Free",
    pickupInstructions?: string,
    paymentDueDate?: string,
    paymentReference?: string,
    paymentNotes?: string
  ) {
    setErrorMsg(null);
    try {
      await onUpdateStatus(requestId, status, remarks, customFee, paymentStatus, pickupInstructions, paymentDueDate, paymentReference, paymentNotes);
      const [filtered, all] = await Promise.all([onRefresh(filter), onRefresh("All")]);
      setRequests(filtered);
      setAllRequests(all);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to update request status. Please confirm database setup.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Requests Queue"
        subtitle="Review, generate printable certificates, and notify residents for pickup."
        icon={FileText}
      />

      {/* Error toast — fixed so it is visible wherever the user has scrolled */}
      {errorMsg && (
        <div role="alert" className="fixed bottom-6 right-6 z-[60] flex max-w-sm items-start gap-3 rounded-xl border border-destructive/30 bg-white p-3.5 text-xs font-medium text-destructive shadow-xl">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} aria-label="Dismiss" className="shrink-0 hover:opacity-70 transition-opacity">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Clean Single-Row Search & Status Dropdown Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search document requests"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search resident name, TS12-..., or document..."
              autoComplete="off"
              className="w-full rounded-xl border border-border bg-card pl-9 pr-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <select
            aria-label="Filter requests by status"
            value={filter}
            onChange={(e) => void handleFilterChange(e.target.value)}
            className="rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {STATUS_TABS.map((tab) => {
              const count = tab === "All" ? allRequests.length : (statusCounts[tab] ?? 0);
              return (
                <option key={tab} value={tab}>
                  {tab === "All" ? `All Requests (${count})` : `${tab} (${count})`}
                </option>
              );
            })}
          </select>
        </div>

        <p className="text-xs font-medium text-muted-foreground">
          Showing {displayedRequests.length} of {allRequests.length} request(s)
        </p>
      </div>

      <RequestsTable
        requests={displayedRequests}
        searchQuery={searchQuery}
        initialTemplateSettings={initialTemplateSettings}
        onAction={handleAction}
        onRecordPayment={async (requestId, input) => {
          setErrorMsg(null);
          try {
            await onRecordPayment(requestId, input);
            const [filtered, all] = await Promise.all([onRefresh(filter), onRefresh("All")]);
            setRequests(filtered);
            setAllRequests(all);
            return true;
          } catch (err: any) {
            setErrorMsg(err.message || "Failed to record payment.");
            return false;
          }
        }}
        onVerifyPayment={async (pid, rid, stat, rem) => {
          setErrorMsg(null);
          try {
            await onVerifyPayment(pid, rid, stat, rem);
            const updated = await onRefresh(filter);
            setRequests(updated);
          } catch (err: any) {
            setErrorMsg("Failed to verify payment: " + err.message);
          }
        }}
      />
    </div>
  );
}

