"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface RoleRecord {
  id: string;
  name: string;
}

export interface PermissionRecord {
  id: string;
  role_id: string;
  module: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
}

export interface PermissionSet {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export interface RoleWithPermissions extends RoleRecord {
  permissions: PermissionRecord[];
  user_count?: number;
}

export interface SystemUser {
  avatar_url?: string | null;
  id: string;
  name: string;
  email: string;
  role_id: string;
  created_at: string;
  updated_at: string;
  role?: { name: string };
}

async function requireIdentitySuperAdmin(): Promise<void> {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Unauthorized.");
  const { data: account, error: accountError } = await supabase.from("users")
    .select("role:roles(name)").eq("id", user.id).maybeSingle();
  const role = Array.isArray(account?.role) ? account.role[0] : account?.role;
  if (accountError || role?.name !== "Super Admin") throw new Error("Super Admin required for access management.");
}

// ─── Role CRUD ──────────────────────────────────────────────────────────────

export async function fetchRoles(): Promise<RoleRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("roles")
    .select("id, name")
    .order("name");

  if (error) throw new Error(error.message);
  return (data || []) as RoleRecord[];
}

export async function fetchRolesWithPermissions(): Promise<RoleWithPermissions[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canView"))) throw new Error("Unauthorized.");

  const { data: roles, error: rolesErr } = await supabase
    .from("roles")
    .select("id, name")
    .order("name");

  if (rolesErr) throw new Error(rolesErr.message);

  const { data: permissions, error: permsErr } = await supabase
    .from("permissions")
    .select("*");

  if (permsErr) throw new Error(permsErr.message);

  // Count users per role
  const { data: users } = await supabase
    .from("users")
    .select("role_id");

  const userCounts: Record<string, number> = {};
  if (users) {
    for (const u of users as any[]) {
      if (u.role_id) {
        userCounts[u.role_id] = (userCounts[u.role_id] || 0) + 1;
      }
    }
  }

  const permMap: Record<string, PermissionRecord[]> = {};
  for (const p of (permissions || []) as PermissionRecord[]) {
    if (!permMap[p.role_id]) permMap[p.role_id] = [];
    permMap[p.role_id].push(p);
  }

  return ((roles || []) as RoleRecord[]).map((r) => ({
    ...r,
    permissions: permMap[r.id] || [],
    user_count: userCounts[r.id] || 0,
  }));
}

export async function createRole(name: string): Promise<RoleRecord> {
  await requireIdentitySuperAdmin();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canCreate"))) throw new Error("Unauthorized.");
  const { data, error } = await supabase
    .from("roles")
    .insert({ name })
    .select("id, name")
    .single();

  if (error) throw new Error(error.message);

  // Write audit log
  await writeAuditLog("CREATE", "administration", `Created role: ${name}`);

  return data as RoleRecord;
}

export async function updateRole(id: string, name: string): Promise<void> {
  await requireIdentitySuperAdmin();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) throw new Error("Unauthorized.");
  const { error } = await supabase
    .from("roles")
    .update({ name })
    .eq("id", id);

  if (error) throw new Error(error.message);
  await writeAuditLog("UPDATE", "administration", `Updated role: ${name}`);
}

export async function deleteRole(id: string): Promise<void> {
  await requireIdentitySuperAdmin();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canDelete"))) throw new Error("Unauthorized.");
  // Delete associated permissions first
  const { error: permissionsError } = await supabase.from("permissions").delete().eq("role_id", id);
  if (permissionsError) throw new Error("Unable to delete role permissions.");
  const { error } = await supabase.from("roles").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await writeAuditLog("DELETE", "administration", `Deleted role ${id}`);
}

// ─── Permission CRUD ────────────────────────────────────────────────────────

export async function fetchPermissionsByRole(roleId: string): Promise<PermissionRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("permissions")
    .select("*")
    .eq("role_id", roleId);

  if (error) throw new Error(error.message);
  return (data || []) as PermissionRecord[];
}

export async function upsertPermissions(roleId: string, permissions: Omit<PermissionRecord, "id" | "role_id">[]): Promise<void> {
  await requireIdentitySuperAdmin();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) throw new Error("Unauthorized.");

  if (!Array.isArray(permissions) || permissions.length > 100 ||
      permissions.some(p => !p || typeof p.module !== "string" || !p.module.trim() ||
        ["can_view", "can_create", "can_edit", "can_delete", "can_approve"].some(k => typeof p[k as keyof typeof p] !== "boolean"))) {
    throw new Error("Invalid permission set.");
  }
  const { error } = await supabase.rpc("replace_role_permissions", {
    p_role_id: roleId,
    p_permissions: permissions,
  });
  if (error) throw new Error("Unable to update role permissions.");

  await writeAuditLog("UPDATE", "administration", `Updated permissions for role ${roleId}`);
}

// ─── User CRUD ──────────────────────────────────────────────────────────────

export async function fetchSystemUsers(): Promise<SystemUser[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canView"))) throw new Error("Unauthorized.");
  const { data, error } = await supabase
    .from("users")
    .select(`
      id,
      name,
      email,
      role_id,
      created_at,
      updated_at,
      role:roles(name)
    `)
    .order("name");

  if (error) throw new Error(error.message);
  const linkedUserIds = new Set<string>((data || []).map((row: any) => row.id));
  const avatarByUserId = new Map<string, string>();
  try {
    const admin = createAdminClient();
    const ids = Array.from(linkedUserIds);
    for (let offset = 0; offset < ids.length; offset += 10) {
      await Promise.all(ids.slice(offset, offset + 10).map(async (id) => {
        try {
          const { data, error } = await admin.auth.admin.getUserById(id);
          if (error) { console.warn("Avatar lookup failed:", error.message); return; }
          const avatar = data?.user?.user_metadata?.avatar_url;
          if (typeof avatar === "string" && avatar.startsWith("https://")) avatarByUserId.set(id, avatar);
        } catch { console.warn("Avatar lookup failed"); }
      }));
    }
  } catch { console.warn("Avatar client unavailable"); }
  return (data || []).map((row: any) => ({
    ...row,
    avatar_url: avatarByUserId.get(row.id) ?? null,
    role: Array.isArray(row.role) ? row.role[0] ?? undefined : row.role,
  })) as SystemUser[];
}

export async function fetchSystemUser(id: string): Promise<SystemUser | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || (user.id !== id && !(await checkUserPermission(user.id, "administration", "canView")))) return null;
  const { data, error } = await supabase
    .from("users")
    .select(`
      id,
      name,
      email,
      role_id,
      created_at,
      updated_at,
      role:roles(name)
    `)
    .eq("id", id)
    .single();

  if (error) return null;
  return { ...data, role: Array.isArray(data.role) ? data.role[0] : data.role } as SystemUser;
}

export async function updateSystemUser(id: string, updates: { name?: string; email?: string; role_id?: string }): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) throw new Error("Unauthorized.");
  if (updates.role_id !== undefined) await requireIdentitySuperAdmin();
  // Profile email is not the Auth email. Never let the admin UI desynchronize them.
  if (updates.email !== undefined) {
    throw new Error("Email changes must use the authenticated account email-change flow.");
  }
  const { error } = await supabase
    .from("users")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw new Error(error.message);
  await writeAuditLog("UPDATE", "administration", `Updated user ${id}`);
}

export async function deleteSystemUser(id: string): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canDelete"))) throw new Error("Unauthorized.");
  const { error } = await supabase.from("users").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await writeAuditLog("DELETE", "administration", `Deleted user ${id}`);
}

export async function resetUserPassword(targetUserId: string, newPassword: string): Promise<void> {
  await requireIdentitySuperAdmin();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) {
    throw new Error("Unauthorized.");
  }

  const trimmedId = targetUserId?.trim();
  if (!trimmedId) {
    throw new Error("Target user is required.");
  }

  if (typeof newPassword !== "string" || newPassword.trim().length < 8 || newPassword.length > 128) {
    throw new Error("Password must be between 8 and 128 characters.");
  }

  const { data: targetRow, error: targetError } = await supabase
    .from("users")
    .select("id")
    .eq("id", trimmedId)
    .maybeSingle();

  if (targetError || !targetRow) {
    throw new Error("User account not found.");
  }

  const adminClient = createAdminClient();
  const { error } = await adminClient.auth.admin.updateUserById(trimmedId, {
    password: newPassword,
    email_confirm: true,
  });

  if (error) {
    throw new Error(error.message || "Unable to update user password.");
  }

  await writeAuditLog("RESET_PASSWORD", "administration", `Reset password for user ${trimmedId}`);
}

// ─── Permission Check (server-side) ─────────────────────────────────────────

export async function getPermissionsForUser(userId: string): Promise<Record<string, PermissionSet>> {
  const supabase = createClient();

  const { data: user, error: userErr } = await supabase
    .from("users")
    .select("role_id")
    .eq("id", userId)
    .single();

  if (userErr || !user?.role_id) return {};

  const { data: permissions } = await supabase
    .from("permissions")
    .select("*")
    .eq("role_id", user.role_id);

  if (!permissions) return {};

  const result: Record<string, PermissionSet> = {};
  for (const p of permissions as PermissionRecord[]) {
    result[p.module] = {
      canView: p.can_view,
      canCreate: p.can_create,
      canEdit: p.can_edit,
      canDelete: p.can_delete,
      canApprove: p.can_approve,
    };
  }
  return result;
}

export async function checkUserPermission(
  userId: string,
  module: string,
  action: keyof PermissionSet
): Promise<boolean> {
  const supabase = createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || user.id !== userId) return false;
  const actions: Record<keyof PermissionSet, string> = {
    canView: "view", canCreate: "create", canEdit: "edit", canDelete: "delete", canApprove: "approve",
  };
  const { data, error } = await supabase.rpc("has_module_permission", {
    p_module: module, p_action: actions[action],
  });
  return !error && data === true;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

async function writeAuditLog(action: string, module: string, description?: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    await supabase.from("audit_logs").insert({
      user_id: user.id,
      action,
      module,
    });
  }
}
