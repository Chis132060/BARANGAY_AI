"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../administration/rbac-actions";

export interface AnnouncementItem {
  id: string;
  title: string;
  description: string;
  image_url?: string | null;
  category: string;
  status: "Draft" | "Published" | "Archived";
  published_date?: string;
  author?: {
    name: string;
  };
}

export interface AppointmentItem {
  id: string;
  resident_id: string;
  type: string;
  schedule_date: string;
  status: "Pending" | "Approved" | "Cancelled" | "Completed";
  notes?: string | null;
  document_request_id?: string | null;
  created_at: string;
  resident: {
    first_name: string;
    last_name: string;
  };
}

export interface TransactionLogItem {
  id: string;
  module: string;
  action: string;
  description?: string;
  created_at: string;
  operator?: {
    name: string;
  };
}

// Resolve only names attached to rows the authenticated session has already
// read. Do not grant staff broad access to the private identity table.
async function resolveVisibleUserNames(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (!uniqueIds.length) return names;
  try {
    const admin = createAdminClient();
    for (let offset = 0; offset < uniqueIds.length; offset += 100) {
      const { data, error } = await admin.from("users").select("id,name")
        .in("id", uniqueIds.slice(offset, offset + 100));
      if (error) throw error;
      for (const row of data || []) if (row.name) names.set(row.id, row.name);
    }
  } catch {
    console.warn("Unable to resolve communication record author names.");
  }
  return names;
}

export async function fetchAnnouncements(): Promise<AnnouncementItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canView"))) throw new Error("Unauthorized.");
  
  const { data, error } = await supabase
    .from("announcements")
    .select(`
      id,
      title,
      description,
      category,
      status,
      published_date,
      image_url,
      published_by
    `)
    .order("published_date", { ascending: false, nullsFirst: false });

  if (error) {
    console.error("Error fetching announcements:", error.message);
    throw new Error(error.message);
  }

  const rows = data || [];
  const names = await resolveVisibleUserNames(rows.map(row => row.published_by));
  return rows.map(({ published_by, ...row }) => {
    const name = published_by ? names.get(published_by) : undefined;
    return { ...row, author: name ? { name } : undefined } as AnnouncementItem;
  });
}

export async function updateAnnouncementStatus(id: string, status: "Published" | "Archived") {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canEdit"))) {
    throw new Error("Insufficient permissions to update announcement visibility");
  }
  const updates: Record<string, any> = { status };
  if (status === "Published") {
    updates.published_date = new Date().toISOString();
  }
  const { error } = await supabase.from("announcements").update(updates).eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: status === "Published" ? "PUBLISH_ANNOUNCEMENT" : "ARCHIVE_ANNOUNCEMENT",
    module: "communication",
    details: { announcement_id: id, status },
  });
  return { success: true };
}

export async function createAnnouncement(formData: {
  title: string;
  description: string;
  category: string;
}) {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canCreate"))) throw new Error("Insufficient permissions to create an announcement");

  const { error } = await supabase
    .from("announcements")
    .insert({
      title: formData.title,
      description: formData.description,
      category: formData.category,
      published_by: user?.id || null,
      status: "Published",
      published_date: new Date().toISOString(),
    });

  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "CREATE_ANNOUNCEMENT", module: "communication", details: { title: formData.title, category: formData.category } });
  return { success: true };
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  read_status: boolean;
  created_at: string;
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canView"))) throw new Error("Insufficient permissions: view on communication required");
  const { data, error } = await supabase.from("notifications").select("id, user_id, title, message, read_status, created_at").order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data || []) as NotificationItem[];
}

export async function fetchAppointments(): Promise<AppointmentItem[]> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("appointments")
    .select(`
      id,
      resident_id,
      type,
      schedule_date,
      status,
      notes,
      document_request_id,
      created_at,
      resident:residents (
        first_name,
        last_name
      )
    `)
    .order("schedule_date", { ascending: true });

  if (error) {
    console.error("Error fetching appointments:", error.message);
    throw new Error(error.message);
  }

  return (data || []) as any[] as AppointmentItem[];
}

export async function fetchTransactionLogs(): Promise<TransactionLogItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canView"))) throw new Error("Unauthorized.");

  const { data, error } = await supabase
    .from("transactions")
    .select(`
      id,
      module,
      action,
      description,
      created_at,
      user_id
    `);

  if (error) {
    console.error("Error fetching transaction logs:", error.message);
    throw new Error(error.message);
  }

  const rows = data || [];
  const names = await resolveVisibleUserNames(rows.map(row => row.user_id));
  return rows.map(({ user_id, ...row }) => {
    const name = user_id ? names.get(user_id) : undefined;
    return { ...row, operator: name ? { name } : undefined } as TransactionLogItem;
  });
}


// ─── Staff-created appointments (walk-in / assisted booking) ─────────────────

export interface ResidentOption {
  id: string;
  first_name: string;
  last_name: string;
}

/** Verified residents that staff can book on behalf of. */
export async function fetchBookableResidents(): Promise<ResidentOption[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canView"))) throw new Error("Insufficient permissions");
  const { data, error } = await supabase
    .from("residents")
    .select("id, first_name, last_name")
    .eq("verification_status", "Verified")
    .order("last_name");
  if (error) throw new Error(error.message);
  return (data || []) as ResidentOption[];
}

export async function createAppointmentForResident(input: {
  resident_id: string;
  type: string;
  schedule_date: string; // ISO string
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canCreate"))) throw new Error("Insufficient permissions to schedule appointments");

  const type = input.type.trim();
  if (!input.resident_id) throw new Error("Select a resident.");
  if (!type || type.length > 50) throw new Error("Appointment purpose is required (max 50 characters).");
  const when = new Date(input.schedule_date);
  if (Number.isNaN(when.getTime())) throw new Error("Enter a valid date and time.");
  if (when.getFullYear() < 2000 || when.getFullYear() > 2100) throw new Error("Please enter a valid year (2000–2100).");
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  if (when < startOfToday) throw new Error("Appointment date cannot be in the past.");

  // Staff have no INSERT policy on appointments (only residents book their own),
  // so write with the service client — after the permission check above.
  const admin = createAdminClient();
  const { data: resident, error: residentError } = await admin
    .from("residents")
    .select("id, user_id, verification_status")
    .eq("id", input.resident_id)
    .maybeSingle();
  if (residentError) throw new Error(residentError.message);
  if (!resident || resident.verification_status !== "Verified") throw new Error("Only verified residents can be scheduled.");

  const { data: duplicate } = await admin
    .from("appointments")
    .select("id")
    .eq("resident_id", input.resident_id)
    .eq("type", type)
    .eq("schedule_date", when.toISOString())
    .in("status", ["Pending", "Approved"])
    .limit(1);
  if (duplicate?.length) throw new Error("This resident already has the same appointment at that time.");

  const { data: created, error } = await admin
    .from("appointments")
    .insert({ resident_id: input.resident_id, type, schedule_date: when.toISOString(), status: "Approved" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  // Best-effort: let the resident know if they have a portal account.
  if (resident.user_id) {
    await admin.from("notifications").insert({
      user_id: resident.user_id,
      title: "Appointment scheduled",
      message: `The Barangay Hall scheduled your ${type} appointment on ${when.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}.`,
    });
  }

  await supabase.from("audit_logs").insert({ user_id: user.id, action: "CREATE_APPOINTMENT", module: "communication", details: { id: created.id, resident_id: input.resident_id, type, schedule_date: when.toISOString(), created_by_staff: true } });
  return { success: true };
}

export async function updateAppointmentStatus(id: string, status: "Pending" | "Approved" | "Cancelled" | "Completed" | "No-Show") {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canEdit"))) throw new Error("Insufficient permissions to update appointments");
  if (!["Pending", "Approved", "Cancelled", "Completed", "No-Show"].includes(status)) throw new Error("Invalid status.");
  const { error } = await supabase.from("appointments").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "UPDATE_APPOINTMENT_STATUS", module: "communication", details: { id, status } });
  return { success: true };
}

// ─── Comprehensive Appointment Management ─────────────────────────────────────

export interface DocumentRequestInfo {
  id: string;
  document_type: { name: string };
  status: string;
  requested_date: string;
}

export async function fetchDocumentRequestForAppointment(documentRequestId: string): Promise<DocumentRequestInfo | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canView"))) throw new Error("Insufficient permissions");

  const { data, error } = await supabase
    .from("document_requests")
    .select(`
      id,
      status,
      requested_date,
      document_type:document_types (
        name
      )
    `)
    .eq("id", documentRequestId)
    .single();

  if (error) {
    console.error("Error fetching document request:", error.message);
    return null;
  }

  return data as any as DocumentRequestInfo;
}

export async function manageAppointment(input: {
  id: string;
  status: "Pending" | "Approved" | "Cancelled" | "Completed" | "No-Show";
  notes?: string;
  reschedule_date?: string | null;
  cancel_reason?: string;
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "communication", "canEdit"))) throw new Error("Insufficient permissions to manage appointments");

  const validStatuses = ["Pending", "Approved", "Cancelled", "Completed", "No-Show"];
  if (!validStatuses.includes(input.status)) throw new Error("Invalid status.");

  // Build update payload
  const updatePayload: any = { status: input.status };

  // Handle reschedule
  if (input.reschedule_date) {
    const newDate = new Date(input.reschedule_date);
    if (Number.isNaN(newDate.getTime())) throw new Error("Invalid reschedule date.");
    if (newDate < new Date()) throw new Error("Cannot reschedule to a past date.");
    updatePayload.schedule_date = newDate.toISOString();
  }

  // Handle notes/reasons
  if (input.notes) {
    updatePayload.notes = input.notes.trim();
  } else if (input.cancel_reason) {
    updatePayload.notes = `Cancelled: ${input.cancel_reason.trim()}`;
  }

  // Update appointment
  const { error } = await supabase
    .from("appointments")
    .update(updatePayload)
    .eq("id", input.id);

  if (error) throw new Error(error.message);

  // Audit trail
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "MANAGE_APPOINTMENT",
    module: "communication",
    details: {
      appointment_id: input.id,
      status: input.status,
      reschedule_date: input.reschedule_date,
      notes: input.notes,
      cancel_reason: input.cancel_reason,
    },
  });

  // Get appointment details for notifications
  const { data: appointmentData } = await supabase
    .from("appointments")
    .select(`
      resident_id,
      type,
      schedule_date,
      document_request_id,
      resident:residents (
        user_id,
        first_name
      )
    `)
    .eq("id", input.id)
    .single();

  // Send notification to resident
  if (appointmentData?.resident && Array.isArray(appointmentData.resident) && appointmentData.resident[0]?.user_id) {
    const residentInfo = appointmentData.resident[0];
    let notificationTitle = "";
    let notificationMessage = "";

    switch (input.status) {
      case "Completed":
        notificationTitle = "Appointment Completed";
        notificationMessage = `Your ${appointmentData.type} appointment has been completed. Thank you for visiting the Barangay Hall.`;
        break;
      case "Cancelled":
        notificationTitle = "Appointment Cancelled";
        notificationMessage = `Your ${appointmentData.type} appointment has been cancelled. ${input.cancel_reason ? `Reason: ${input.cancel_reason}` : ""}`;
        break;
      case "No-Show":
        notificationTitle = "Missed Appointment";
        notificationMessage = `You missed your ${appointmentData.type} appointment scheduled for ${new Date(appointmentData.schedule_date).toLocaleString("en-PH")}. Please contact the Barangay Hall to reschedule.`;
        break;
      case "Approved":
        if (input.reschedule_date) {
          notificationTitle = "Appointment Rescheduled";
          notificationMessage = `Your ${appointmentData.type} appointment has been rescheduled to ${new Date(input.reschedule_date).toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short" })}.`;
        }
        break;
    }

    if (notificationTitle) {
      await supabase.from("notifications").insert({
        user_id: residentInfo.user_id,
        title: notificationTitle,
        message: notificationMessage,
      });
    }
  }

  // If completed and linked to document request, optionally update document status
  if (input.status === "Completed") {
    if (appointmentData?.document_request_id) {
      // Mark document as released/picked up
      await supabase
        .from("document_requests")
        .update({ status: "Released" })
        .eq("id", appointmentData.document_request_id);

      await supabase.from("audit_logs").insert({
        user_id: user.id,
        action: "MARK_DOCUMENT_RELEASED",
        module: "documents",
        details: { document_request_id: appointmentData.document_request_id, via_appointment: input.id },
      });

      // Additional notification for document release
      if (appointmentData.resident && Array.isArray(appointmentData.resident) && appointmentData.resident[0]?.user_id) {
        await supabase.from("notifications").insert({
          user_id: appointmentData.resident[0].user_id,
          title: "Document Released",
          message: "Your document has been successfully released. Thank you for picking it up!",
        });
      }
    }
  }

  return { success: true };
}
