"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../administration/rbac-actions";

export interface ResidentListItem {
  id: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  birth_date: string;
  gender: string;
  civil_status: string;
  contact_number?: string;
  email?: string | null;
  user_id?: string | null;
  resident_code?: string | null;
  created_at?: string;
  updated_at?: string;
  senior_status: boolean;
  pwd_status: boolean;
  four_ps_status: boolean;
  verification_status?: "Pending" | "Verified" | "Rejected";
  id_type?: string;
  id_photo_url?: string;
  avatar_url?: string | null;
  address?: {
    house_number?: string;
    street?: string;
    purok?: string;
  };
}

export async function fetchResidents(search = "", filter = "All"): Promise<ResidentListItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "residents", "canView"))) throw new Error("Insufficient permissions to view residents");
  
  let query = supabase
    .from("residents")
    // Approved portal registrations and staff-created records belong in the registry.\n    // Pending accounts linked to a login must stay in the verification queue.
    .select(`
      id,
      first_name,
      middle_name,
      last_name,
      birth_date,
      gender,
      civil_status,
      contact_number,
      email,
      user_id,
      resident_code,
      created_at,
      updated_at,
      senior_status,
      pwd_status,
      four_ps_status,
      verification_status,
      id_type,
      id_photo_url,
      address:addresses (
        house_number,
        street,
        purok
      )
    `)
    .eq("verification_status", "Verified");

  // Some server-side Supabase adapters expose a limited query builder.
  // Apply registry filters after fetching so these pages do not depend on
  // optional .eq() chaining methods on the select result.
  const { data, error } = await query;
  if (error) {
    console.error("Error fetching residents from database:", error.message);
    throw new Error(error.message);
  }

  const term = search.trim().toLocaleLowerCase();
  const filtered = (data || []).filter((resident: any) => {
    const matchesSearch = !term || `${resident.first_name || ""} ${resident.last_name || ""}`
      .toLocaleLowerCase().includes(term);
    const matchesCategory =
      filter === "Senior" ? resident.senior_status === true :
      filter === "PWD" ? resident.pwd_status === true :
      filter === "4Ps" ? resident.four_ps_status === true : true;
    return matchesSearch && matchesCategory;
  });

  // Avatar enrichment is optional; it must not block the registry indefinitely.
  const linkedUserIds = new Set<string>(filtered.map((resident: any) => resident.user_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0));
  const avatarByUserId = new Map<string, string>();
  let avatarDeadline: ReturnType<typeof setTimeout> | undefined;
  let avatarExpired = false;
  try {
    const admin = createAdminClient();
    const ids = Array.from(linkedUserIds);
    const enrich = async () => {
      for (let offset = 0; offset < ids.length && !avatarExpired; offset += 10) {
        await Promise.all(ids.slice(offset, offset + 10).map(async (id) => {
          try {
            const { data, error } = await admin.auth.admin.getUserById(id);
            if (error || avatarExpired) return;
            const avatar = data?.user?.user_metadata?.avatar_url;
            if (typeof avatar === "string" && avatar.startsWith("https://")) avatarByUserId.set(id, avatar);
          } catch { /* initials remain available */ }
        }));
      }
    };
    await Promise.race([enrich(), new Promise<void>(resolve => { avatarDeadline = setTimeout(resolve, 1200); })]);
  } catch { /* registry data remains available */ }
  finally {
    avatarExpired = true;
    if (avatarDeadline !== undefined) clearTimeout(avatarDeadline);
  }

  // Cast address relation response object safely
  return filtered.sort((a: any,b: any) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")) || String(b.created_at || "").localeCompare(String(a.created_at || "")) || String(a.id).localeCompare(String(b.id))).map((res: any) => ({
    ...res,
    avatar_url: res.user_id ? (avatarByUserId.get(res.user_id) ?? null) : null,
    address: Array.isArray(res.address) ? res.address[0] : res.address,
  })) as ResidentListItem[];
}

export interface HouseholdListItem {
  id: string;
  household_number: string;
  monthly_income?: number;
  housing_type?: string;
  member_count?: number;
  head?: { first_name: string; last_name: string };
}

export async function fetchHouseholds(): Promise<HouseholdListItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const allowed = await checkUserPermission(user.id, "residents", "canView");
  if (!allowed) throw new Error("Insufficient permissions: view on residents required");

  const { data, error } = await supabase.from("households").select(`
    id, household_number, monthly_income, housing_type, member_count,
    head:residents!households_household_head_id_fkey(first_name, last_name)
  `).order("household_number");
  if (error) throw new Error(error.message);
  return (data || []).map((row: any) => ({
    ...row,
    head: Array.isArray(row.head) ? row.head[0] ?? undefined : row.head,
  })) as HouseholdListItem[];
}

export async function createResident(formData: Omit<ResidentListItem, "id">) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "residents", "canCreate"))) throw new Error("Insufficient permissions to create residents");

  const { data: resData, error: resError } = await supabase
    .from("residents")
    .insert({
      first_name: formData.first_name,
      middle_name: formData.middle_name,
      last_name: formData.last_name,
      birth_date: formData.birth_date,
      gender: formData.gender,
      civil_status: formData.civil_status,
      contact_number: formData.contact_number,
      senior_status: formData.senior_status,
      pwd_status: formData.pwd_status,
      four_ps_status: formData.four_ps_status,
      verification_status: "Verified",
    })
    .select("id")
    .single();

  if (resError) throw new Error(resError.message);

  if (formData.address && resData) {
    const { error: addrError } = await supabase
      .from("addresses")
      .insert({
        resident_id: resData.id,
        house_number: formData.address.house_number,
        street: formData.address.street,
        purok: formData.address.purok,
      });
      
    if (addrError) {
      // Avoid leaving a resident without their submitted address when creation fails.
      const { error: rollbackError } = await supabase
        .from("residents")
        .delete()
        .eq("id", resData.id);
      if (rollbackError) {
        throw new Error(`Address creation failed: ${addrError.message}. Resident cleanup also failed: ${rollbackError.message}`);
      }
      throw new Error(`Address creation failed: ${addrError.message}. Resident creation was rolled back.`);
    }
  }

  return { success: true, id: resData.id };
}

// ─── Verification Queue Actions ─────────────────────────────────────────────

export interface PendingResident {
  id: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  email?: string;
  birth_date: string;
  gender: string;
  contact_number?: string;
  id_type?: string;
  id_photo_url?: string;
  verification_status: string;
  created_at: string;
  address?: {
    house_number?: string;
    street?: string;
    purok?: string;
  };
}

export async function fetchPendingVerifications(): Promise<PendingResident[]> {
  const supabase = createClient();

  // Server-side RBAC check
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const [canView, canApprove] = await Promise.all([
    checkUserPermission(user.id, "residents", "canView"),
    checkUserPermission(user.id, "residents", "canApprove"),
  ]);
  if (!canView && !canApprove) throw new Error("Insufficient permissions: residents view permission required");

  const { data, error } = await supabase
    .from("residents")
    .select(`
      id,
      user_id,
      first_name,
      middle_name,
      last_name,
      email,
      birth_date,
      gender,
      contact_number,
      id_type,
      id_photo_url,
      verification_status,
      created_at,
      address:addresses (
        house_number,
        street,
        purok
      )
    `)
    .eq("verification_status", "Pending")
    .not("user_id", "is", null)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return (data || []).map((res: any) => ({
    ...res,
    address: Array.isArray(res.address) ? res.address[0] : res.address,
  })) as PendingResident[];
}

async function resolveResidentIdPhotoUrl(supabase: any, photo: string): Promise<string | null> {
  let storagePath = photo;
  if (/^https?:\/\//i.test(photo)) {
    // Older rows may contain a public Supabase Storage URL. Convert only URLs
    // from this project and this bucket back to a path before signing them.
    try {
      const legacyUrl = new URL(photo);
      const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!configuredUrl) return null;
      const projectUrl = new URL(configuredUrl);
      const match = legacyUrl.pathname.match(/^\/storage\/v1\/object\/(?:public|sign)\/resident-ids\/(.+)$/);
      if (legacyUrl.origin !== projectUrl.origin || !match) return null;
      storagePath = decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  if (!storagePath || storagePath.includes("..") || storagePath.startsWith("/") || storagePath.includes("\\")) return null;
  const { data, error } = await supabase.storage.from("resident-ids").createSignedUrl(storagePath, 300);
  if (error) {
    console.warn("Unable to sign resident ID photo; the storage object may be missing or inaccessible.");
    return null;
  }
  return data?.signedUrl ?? null;
}

/** Resolve a private ID image only when a reviewer opens the applicant. */
export async function fetchResidentIdPhotoUrl(residentId: string): Promise<string | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const [canView, canApprove] = await Promise.all([
    checkUserPermission(user.id, "residents", "canView"),
    checkUserPermission(user.id, "residents", "canApprove"),
  ]);
  if (!canView && !canApprove) throw new Error("Insufficient permissions");
  const { data: resident, error } = await supabase.from("residents")
    .select("id_photo_url").eq("id", residentId).eq("verification_status", "Pending")
    .not("user_id", "is", null).maybeSingle();
  if (error) throw new Error(error.message);
  const photo = resident?.id_photo_url;
  if (!photo) return null;
  return resolveResidentIdPhotoUrl(supabase, photo);
}

/** Generate a short-lived signed URL for a verified resident's ID photo. */
export async function fetchVerifiedResidentPhoto(residentId: string): Promise<string | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const canView = await checkUserPermission(user.id, "residents", "canView");
  if (!canView) throw new Error("Insufficient permissions");
  const { data: resident, error } = await supabase
    .from("residents")
    .select("id_photo_url")
    .eq("id", residentId)
    .eq("verification_status", "Verified")
    .maybeSingle();
  if (error) throw new Error(error.message);
  const photo = resident?.id_photo_url;
  if (!photo) return null;
  return resolveResidentIdPhotoUrl(supabase, photo);
}

export async function approveResident(residentId: string): Promise<{ success: boolean }> {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const allowed = await checkUserPermission(user.id, "residents", "canApprove");
  if (!allowed) throw new Error("Insufficient permissions: canApprove on residents required");

  const { data: target } = await supabase
    .from("residents")
    .select("user_id, first_name, last_name, email, verification_status")
    .eq("id", residentId)
    .maybeSingle();

  if (!target || target.user_id === user.id) throw new Error("Cannot review your own account or an unknown resident");

  if (!target.user_id || !["Pending", "Verified"].includes(target.verification_status)) {
    throw new Error("Only linked pending or verified residents can be activated.");
  }

  const adminClient = createAdminClient();
  const { data: authAccount, error: lookupError } = await adminClient.auth.admin.getUserById(target.user_id);
  if (lookupError || !authAccount?.user) {
    console.warn("Resident approval Auth lookup failed", {stage:"linked-auth",status:lookupError?.status ?? null,code:lookupError?.code?.match(/^[a-zA-Z0-9_]{1,50}$/)?.[0] ?? "not-found"});
    throw new Error("Unable to locate the linked authentication account.");
  }
  if (!target.email || authAccount.user.email?.trim().toLowerCase() !== target.email.trim().toLowerCase()) {
    throw new Error("Resident email does not match the linked authentication account.");
  }

  // Verified accounts may need Auth recovery, but only Pending records transition.
  if (target.verification_status === "Pending") {
    const { data: updatedResident, error } = await supabase
      .from("residents")
      .update({ verification_status: "Verified" })
      .eq("id", residentId)
      .eq("verification_status", "Pending")
      .eq("user_id", target.user_id)
      .not("user_id", "is", null)
      .select("id, verification_status")
      .maybeSingle();
  
    if (error) throw new Error(error.message);
    if (!updatedResident) throw new Error("Resident approval did not update a record. Check the resident ID and RLS permissions.");
  }

  // Do not report approval success unless Auth activation is confirmed.
  try {
    if (!authAccount.user.email_confirmed_at) {
      const { data: activated, error: activationError } = await adminClient.auth.admin.updateUserById(target.user_id, { email_confirm: true });
      if (activationError || !activated?.user?.email_confirmed_at) {
        throw new Error(activationError?.message || "Auth confirmation was not returned.");
      }
    }
  } catch (activationError) {
    console.error("Resident Auth activation failed:", activationError);
    if (target.verification_status === "Pending") {
      const { data: reverted, error: revertError } = await supabase
        .from("residents")
        .update({ verification_status: "Pending" })
        .eq("id", residentId)
        .eq("user_id", target.user_id)
        .eq("verification_status", "Verified")
        .select("id")
        .maybeSingle();
      if (revertError || !reverted) {
        console.error("Resident approval rollback failed:", revertError);
        throw new Error("Account activation failed and approval could not be reverted. Contact an administrator.");
      }
    }
    throw new Error("Account activation failed. Please retry approval or contact an administrator.");
  }

  // Send resident notification
  if (target.verification_status === "Pending" && target.user_id) {
    await supabase.from("notifications").insert({
      user_id: target.user_id,
      title: "Resident Account Verified",
      message: "Your Barangay resident registration has been approved by the Barangay Office. You can now submit online requests for Clearances and Certificates.",
      read_status: false,
    });
  }

  // Audit log
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "VERIFY_RESIDENT",
    module: "residents",
    details: {
      resident_id: residentId,
      resident_name: target ? `${target.first_name} ${target.last_name}`.trim() : undefined,
      resident_email: target?.email ?? undefined,
      approved_at: new Date().toISOString(),
    },
  });

  return { success: true };
}

export async function approveResidentWithResult(residentId: string) {
  try {
    const result = await approveResident(residentId);
    return {ok:result.success as boolean,error:result.success ? null : "Resident approval did not complete."};
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = ["Unable to locate the linked authentication account.","Resident email does not match the linked authentication account.","Only linked pending or verified residents can be activated.","Cannot review your own account or an unknown resident","Account activation failed. Please retry approval or contact an administrator.","Account activation failed and approval could not be reverted. Contact an administrator.","Insufficient permissions: canApprove on residents required","Not authenticated"].includes(message) ? message : "Resident approval could not be completed. Contact the system administrator.";
    return {ok:false,error:safe};
  }
}

export async function rejectResident(residentId: string, reason?: string): Promise<{ success: boolean }> {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const allowed = await checkUserPermission(user.id, "residents", "canApprove");
  if (!allowed) throw new Error("Insufficient permissions: canApprove on residents required");

  if (!reason || !reason.trim()) {
    throw new Error("A rejection reason is required.");
  }

  const { data: target } = await supabase
    .from("residents")
    .select("user_id, first_name, last_name, email")
    .eq("id", residentId)
    .maybeSingle();

  if (reason.trim().length < 10 || reason.trim().length > 500) throw new Error("Rejection reason must be 10–500 characters");

  const updateData: Record<string, any> = {
    verification_status: "Rejected",
    rejection_reason: reason.trim(),
  };

  if (!target?.user_id || target.user_id === user.id) throw new Error("Cannot review your own account or an unknown resident");

  const { data: updatedResident, error } = await supabase
    .from("residents")
    .update(updateData)
    .eq("id", residentId)
    .eq("verification_status", "Pending")
    .eq("user_id", target.user_id)
    .not("user_id", "is", null)
    .select("id, verification_status")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!updatedResident) throw new Error("Resident rejection did not update a record. Check the resident ID and RLS permissions.");

  // Send resident notification
  if (target?.user_id) {
    await supabase.from("notifications").insert({
      user_id: target.user_id,
      title: "Registration Verification Update",
      message: `Your resident account verification could not be approved: ${reason.trim()}. Please visit the Barangay Hall or re-upload clear ID documents.`,
      read_status: false,
    });
  }

  // Audit log
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "REJECT_RESIDENT",
    module: "residents",
    details: {
      resident_id: residentId,
      resident_name: target ? `${target.first_name} ${target.last_name}`.trim() : undefined,
      resident_email: target?.email ?? undefined,
      rejection_reason: reason.trim(),
      rejected_at: new Date().toISOString(),
    },
  });

  return { success: true };
}
