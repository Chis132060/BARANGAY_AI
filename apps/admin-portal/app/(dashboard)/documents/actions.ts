"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../administration/rbac-actions";

export interface DocumentRequestItem {
  id: string;
  resident_id: string;
  resident?: {
    first_name: string;
    middle_name?: string;
    last_name: string;
    birth_date?: string;
    gender?: string;
    civil_status?: string;
    contact_number?: string;
    resident_code?: string;
    id_photo_url?: string;
    user_id?: string;
    addresses?: {
      house_number?: string;
      street?: string;
      purok?: string;
    }[];
  };
  document_type?: {
    name: string;
    description?: string;
  };
  status: "Pending" | "Under Review" | "Approved" | "Ready for Pickup" | "Released" | "Completed" | "Rejected";
  fee_amount: number;
  payment_status: "Unpaid" | "Pending" | "Paid" | "Waived" | "Free" | "Rejected";
  session_id?: string;
  payments?: {
    id: string;
    amount: number;
    provider: string;
    reference_number: string;
    status: string;
  }[];
  form_data?: Record<string, any>;
  remarks?: string;
  pickup_date?: string;
  pickup_instructions?: string;
  payment_due_date?: string;
  payment_reference?: string;
  payment_notes?: string;
  requested_date: string;
  released_date?: string;
}

export async function fetchDocumentRequests(statusFilter = "All"): Promise<DocumentRequestItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  if (!(await checkUserPermission(user.id, "documents", "canView"))) {
    throw new Error("Insufficient permissions: view on documents required");
  }

  let query = supabase
    .from("document_requests")
    .select(`
      id,
      resident_id,
      status,
      fee_amount,
      payment_status,
      payment_due_date,
      payment_reference,
      payment_received_at,
      payment_notes,
      requirements_status,
      transaction_id,
      session_id,
      form_data,
      pickup_date,
      pickup_instructions,
      remarks,
      requested_date,
      released_date,
      resident:residents (
        first_name,
        middle_name,
        last_name,
        birth_date,
        gender,
        civil_status,
        contact_number,
        resident_code,
        id_photo_url,
        user_id,
        addresses (
          house_number,
          street,
          purok
        )
      ),
      document_type:document_types (
        name,
        description
      ),
      payments (
        id,
        amount,
        provider,
        reference_number,
        status
      )
    `)
    .order("requested_date", { ascending: false });

  if (statusFilter !== "All") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error fetching document requests:", error.message);
    throw new Error(error.message);
  }

  return (data || []) as any[] as DocumentRequestItem[];
}

function generateAutoReceiptReference(requestId: string): string {
  return `OR-${new Date().getFullYear()}-${requestId.slice(0, 8).toUpperCase()}`;
}

export async function updateRequestStatus(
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
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const [canEdit, canApprove] = await Promise.all([
    checkUserPermission(user.id, "documents", "canEdit"),
    checkUserPermission(user.id, "documents", "canApprove"),
  ]);
  if (!canEdit && !canApprove) throw new Error("Insufficient permissions to process document requests");

  // Fetch current request details to get resident and document info
  const { data: existingReq } = await supabase
    .from("document_requests")
    .select(`
      id,
      resident_id,
      payment_reference,
      document_type:document_types(name),
      resident:residents(user_id, first_name, last_name)
    `)
    .eq("id", requestId)
    .single();

  const validStatuses = ["Pending", "Under Review", "Approved", "Ready for Pickup", "Released", "Completed", "Rejected"];
  if (!validStatuses.includes(status)) throw new Error("Invalid document request status");
  if (["Approved", "Ready for Pickup", "Released", "Completed", "Rejected"].includes(status) && !canApprove) {
    throw new Error("Approval permission is required for this status");
  }
  if (customFee !== undefined && (!Number.isFinite(customFee) || customFee < 0)) {
    throw new Error("Invalid document fee");
  }
  if (paymentStatus && !canApprove) throw new Error("Approval permission is required to change payment status");

  const updateFields: any = {
    status,
    remarks: remarks || undefined,
  };

  if (customFee !== undefined) {
    updateFields.fee_amount = customFee;
  }
  if (paymentStatus) {
    updateFields.payment_status = paymentStatus;
    if (paymentStatus === "Paid") updateFields.payment_received_at = new Date().toISOString();
  }
  if (paymentDueDate) updateFields.payment_due_date = paymentDueDate;
  const resolvedRef =
    paymentReference?.trim() ||
    (status === "Ready for Pickup" || paymentStatus === "Paid"
      ? (existingReq as any)?.payment_reference || generateAutoReceiptReference(requestId)
      : "");
  if (resolvedRef) updateFields.payment_reference = resolvedRef;
  if (paymentNotes) updateFields.payment_notes = paymentNotes;
  if (pickupInstructions) {
    updateFields.pickup_instructions = pickupInstructions;
  }

  if (status === "Approved") {
    updateFields.approved_by = user?.id || null;
  } else if (status === "Ready for Pickup") {
    updateFields.approved_by = user?.id || null;
    updateFields.pickup_date = new Date().toISOString();
  } else if (status === "Released" || status === "Completed") {
    updateFields.released_date = new Date().toISOString();
  }

  const { error } = await supabase
    .from("document_requests")
    .update(updateFields)
    .eq("id", requestId);

  if (error) throw new Error(error.message);

  const docName = (existingReq as any)?.document_type?.name || "Document";
  // Status notifications are emitted by the database trigger so direct SQL
  // updates and admin actions use the same notification path.
  const residentUserId: string | null = null;

  if (residentUserId) {
    let notifTitle = `Document Request ${status}`;
    let notifMsg = `Your request for ${docName} has been updated to "${status}".`;

    if (status === "Ready for Pickup") {
      const feeNote = customFee !== undefined && customFee > 0
        ? `Payment required: ₱${customFee.toFixed(2)} (${paymentStatus || "Unpaid"}).`
        : "Fee: FREE.";
      const instrNote = pickupInstructions || "Please proceed to Barangay Hall Frontline Window 2 with 1 Valid ID.";
      notifTitle = `Ready for Pick Up: ${docName}`;
      notifMsg = `Your ${docName} is ready for pick up at the Barangay Hall. ${instrNote} ${feeNote}`;
    } else if (status === "Approved") {
      notifTitle = `Approved: ${docName}`;
      notifMsg = `Your request for ${docName} has been approved by the Barangay Office.`;
    } else if (status === "Rejected") {
      notifTitle = `Update on ${docName}`;
      notifMsg = `Your request for ${docName} could not be processed. Reason: ${remarks || "Requirements incomplete."}`;
    }

    await supabase.from("notifications").insert({
      user_id: residentUserId,
      title: notifTitle,
      message: notifMsg,
      read_status: false,
    });
  }

  // Audit transaction log
  if (user) {
    await supabase.from("transactions").insert({
      user_id: user.id,
      module: "Documents",
      action: "Status Update",
      description: `Document request ${requestId} (${docName}) updated to ${status}.`,
    });
    await supabase.from("audit_logs").insert({
      user_id: user.id,
      action: "UPDATE_DOCUMENT_REQUEST",
      module: "documents",
      details: { request_id: requestId, document: docName, status },
    });
  }

  return { success: true };
}

export async function verifyPayment(
  paymentId: string,
  requestId: string,
  status: "Paid" | "Rejected",
  remarks?: string
) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  // Use the secure RPC to update both payments and document_requests transactionally
  const { data, error } = await supabase.rpc("verify_document_payment", {
    p_payment_id: paymentId,
    p_request_id: requestId,
    p_status: status,
    p_verified_by: user.id,
    p_remarks: remarks || null
  });

  if (error) {
    console.error("RPC verify_document_payment error:", error.message);
    throw new Error(error.message);
  }

  // Fetch request details for notification
  const { data: existingReq } = await supabase
    .from("document_requests")
    .select(`
      id,
      resident_id,
      document_type:document_types(name),
      resident:residents(user_id, first_name, last_name)
    `)
    .eq("id", requestId)
    .single();

  const residentUserId = (existingReq as any)?.resident?.user_id;
  const docName = (existingReq as any)?.document_type?.name || "Document";

  if (residentUserId) {
    let notifTitle = `Payment ${status}`;
    let notifMsg = `Your payment for ${docName} has been ${status.toLowerCase()}.`;
    
    if (status === "Rejected") {
      notifMsg += remarks ? ` Reason: ${remarks}` : " Please check your payment details.";
    }

    await supabase.from("notifications").insert({
      user_id: residentUserId,
      title: notifTitle,
      message: notifMsg,
      read_status: false,
    });
  }

  // Audit transaction log
  await supabase.from("transactions").insert({
    user_id: user.id,
    module: "Payments",
    action: "Verification",
    description: `Payment ${paymentId} for request ${requestId} marked as ${status}.`,
  });

  return { success: true };
}

/**
 * Record or correct a payment made in person at the barangay office
 * (cash / counter payment). Updates payment fields only — the request's
 * workflow status and pickup/release dates are left untouched.
 */
export async function recordOfficePayment(
  requestId: string,
  input: { payment_status: "Paid" | "Waived" | "Unpaid"; reference?: string; notes?: string }
) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  if (!(await checkUserPermission(user.id, "documents", "canApprove"))) {
    throw new Error("Approval permission is required to record payments");
  }
  if (!["Paid", "Waived", "Unpaid"].includes(input.payment_status)) throw new Error("Invalid payment status");
  const suppliedRef = input.reference?.trim() || "";
  if (suppliedRef.length > 100) throw new Error("Receipt number is too long.");

  const { data: existing, error: lookupError } = await supabase
    .from("document_requests")
    .select("id, status, fee_amount, payment_reference, document_type:document_types(name), resident:residents(user_id)")
    .eq("id", requestId)
    .single();
  if (lookupError || !existing) throw new Error(lookupError?.message || "Request not found");
  if ((existing as any).status === "Rejected") throw new Error("Payment cannot be recorded for a rejected request.");

  const reference =
    suppliedRef ||
    (input.payment_status === "Paid"
      ? (existing as any).payment_reference || generateAutoReceiptReference(requestId)
      : "");

  const fields: Record<string, unknown> = {
    payment_status: input.payment_status,
    payment_reference: input.payment_status === "Unpaid" ? null : reference || null,
    payment_notes: input.notes?.trim() || null,
    payment_received_at: input.payment_status === "Paid" ? new Date().toISOString() : null,
  };
  const { error } = await supabase.from("document_requests").update(fields).eq("id", requestId);
  if (error) throw new Error(error.message);

  const docName = (existing as any).document_type?.name || "Document";
  const residentUserId = (existing as any).resident?.user_id;
  if (residentUserId && input.payment_status !== "Unpaid") {
    await supabase.from("notifications").insert({
      user_id: residentUserId,
      title: input.payment_status === "Paid" ? `Payment received: ${docName}` : `Fee waived: ${docName}`,
      message: input.payment_status === "Paid"
        ? `The Barangay Hall received your payment for ${docName} (OR No. ${reference}). Thank you!`
        : `The fee for your ${docName} has been waived by the Barangay Office.`,
      read_status: false,
    });
  }

  await supabase.from("transactions").insert({
    user_id: user.id,
    module: "Payments",
    action: "Office Payment",
    description: `Request ${requestId} (${docName}) payment set to ${input.payment_status}${reference ? ` (OR ${reference})` : ""}.`,
  });
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "RECORD_OFFICE_PAYMENT",
    module: "documents",
    details: { request_id: requestId, document: docName, payment_status: input.payment_status, reference: reference || null },
  });
  return { success: true };
}

function sanitizeStoragePath(rawPath: string, bucketPrefix?: string): string | null {
  let path = rawPath.trim();
  if (!path) return null;
  if (bucketPrefix && path.startsWith(`${bucketPrefix}/`)) {
    path = path.slice(bucketPrefix.length + 1);
  }
  if (!path || path.includes("..") || path.startsWith("/") || path.includes("\\")) {
    return null;
  }
  return path;
}

async function signStorageObject(
  storageClient: any,
  bucket: string,
  rawPath: string
): Promise<string | null> {
  let path = rawPath.trim();
  if (/^https?:\/\//i.test(path)) {
    try {
      const legacyUrl = new URL(path);
      const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!configuredUrl) return null;
      const projectUrl = new URL(configuredUrl);
      const bucketRegex = new RegExp(`^\\/storage\\/v1\\/object\\/(?:public|sign)\\/${bucket}\\/(.+)$`);
      const match = legacyUrl.pathname.match(bucketRegex);
      if (legacyUrl.origin !== projectUrl.origin || !match) return null;
      path = decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  const safePath = sanitizeStoragePath(path, bucket);
  if (!safePath) return null;

  const { data, error } = await storageClient.storage.from(bucket).createSignedUrl(safePath, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/**
 * Resolve a signed photo URL for a document request (prioritizes image attachments
 * uploaded with the request, then falls back to the resident's registered ID photo).
 */
export async function resolveRequestResidentPhotoUrl(
  requestId: string
): Promise<{ signedUrl: string | null; sourceLabel: string }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const allowed = await checkUserPermission(user.id, "documents", "canView");
  if (!allowed) throw new Error("Insufficient permissions: canView on documents required");

  const { data: reqRow, error } = await supabase
    .from("document_requests")
    .select("id, form_data, resident:residents(id_photo_url)")
    .eq("id", requestId)
    .maybeSingle();

  if (error || !reqRow) {
    return { signedUrl: null, sourceLabel: "" };
  }

  let storageClient: any = supabase;
  try {
    storageClient = createAdminClient();
  } catch {
    storageClient = supabase;
  }

  const attachments = Array.isArray((reqRow as any).form_data?.attachments)
    ? ((reqRow as any).form_data.attachments as Array<{
        requirement?: string;
        storage_path?: string;
        mime_type?: string;
      }>)
    : [];

  const isImageAttachment = (att: { storage_path?: string; mime_type?: string }) => {
    const mime = (att.mime_type || "").toLowerCase();
    const path = (att.storage_path || "").toLowerCase();
    return mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(path);
  };

  const imageAttachments = attachments.filter((att) => att?.storage_path && isImageAttachment(att));
  const preferredAttachment =
    imageAttachments.find((att) => /photo|portrait|picture|1x1|2x2|selfie/i.test(att.requirement || "")) ||
    imageAttachments[0];

  if (preferredAttachment?.storage_path) {
    const signedUrl = await signStorageObject(
      storageClient,
      "document-requirements",
      preferredAttachment.storage_path
    );
    if (signedUrl) {
      return { signedUrl, sourceLabel: "Uploaded request photo" };
    }
  }

  const residentData = Array.isArray((reqRow as any).resident)
    ? (reqRow as any).resident[0]
    : (reqRow as any).resident;
  const residentPhotoPath = residentData?.id_photo_url;
  if (typeof residentPhotoPath === "string" && residentPhotoPath.trim()) {
    const signedUrl = await signStorageObject(storageClient, "resident-ids", residentPhotoPath);
    if (signedUrl) {
      return { signedUrl, sourceLabel: "Registered resident ID photo" };
    }
  }

  return { signedUrl: null, sourceLabel: "" };
}
