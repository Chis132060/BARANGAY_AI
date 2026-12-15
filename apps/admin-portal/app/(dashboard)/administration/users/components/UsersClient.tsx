"use client";

import { useAuth } from "@/components/auth-provider";

import { AdminTable } from "@/components/ui/AdminTable";
import { useState, useMemo } from "react";
import { Loader2, Search, Pencil, Trash2, X, ShieldCheck, Users as UsersIcon, KeyRound, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { updateSystemUser, deleteSystemUser, resetUserPassword } from "../../rbac-actions";
import type { SystemUser, RoleRecord } from "../../rbac-actions";

interface UsersClientProps {
  initialUsers: SystemUser[];
  initialRoles: RoleRecord[];
}

const ROLE_PRIORITY: Record<string, number> = {
  "Super Admin": 0,
  "Barangay Captain": 1,
  Secretary: 2,
  Treasurer: 3,
  Staff: 4,
  Resident: 99,
};

const ROLE_BADGE_STYLES: Record<string, string> = {
  "Super Admin": "bg-purple-100 text-purple-800 border-purple-200",
  "Barangay Captain": "bg-amber-100 text-amber-900 border-amber-200",
  Secretary: "bg-indigo-100 text-indigo-800 border-indigo-200",
  Treasurer: "bg-teal-100 text-teal-800 border-teal-200",
  Staff: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Resident: "bg-slate-100 text-slate-700 border-slate-200",
};

export function UsersClient({ initialUsers, initialRoles }: UsersClientProps) {
  const { role, hasPermission } = useAuth();
  const canEdit = hasPermission("administration", "canEdit");
  const canDelete = hasPermission("administration", "canDelete");
  const canManageAccess = role === "Super Admin" && canEdit;
  const [users, setUsers] = useState<SystemUser[]>(initialUsers);
  const [roles] = useState<RoleRecord[]>(initialRoles);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", email: "", role_id: "" });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resettingUser, setResettingUser] = useState<SystemUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resetSaving, setResetSaving] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = { All: users.length, "Officials & Staff": 0 };
    for (const u of users) {
      const rName = u.role?.name || "Unknown";
      counts[rName] = (counts[rName] || 0) + 1;
      if (rName !== "Resident") counts["Officials & Staff"] += 1;
    }
    return counts;
  }, [users]);

  const filterTabs = useMemo(() => {
    const base = ["All", "Officials & Staff", "Super Admin", "Barangay Captain", "Secretary", "Treasurer", "Staff", "Resident"];
    const extra = roles.map((r) => r.name).filter((n) => !base.includes(n));
    return [...base, ...extra];
  }, [roles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => {
        const rName = u.role?.name || "Unknown";
        const matchesRole =
          roleFilter === "All"
            ? true
            : roleFilter === "Officials & Staff"
            ? rName !== "Resident"
            : rName === roleFilter;
        const matchesQuery =
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          rName.toLowerCase().includes(q);
        return matchesRole && matchesQuery;
      })
      .sort((a, b) => {
        const pa = ROLE_PRIORITY[a.role?.name || ""] ?? 50;
        const pb = ROLE_PRIORITY[b.role?.name || ""] ?? 50;
        if (pa !== pb) return pa - pb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || a.name.localeCompare(b.name);
      });
  }, [users, search, roleFilter]);

  function handleEdit(user: SystemUser) {
    if (!canEdit) return;
    setActionError(null);
    setEditingUser(user);
    setEditForm({ name: user.name, email: user.email, role_id: user.role_id });
    setShowEditModal(true);
  }

  async function handleSave() {
    if (!canEdit || !editingUser) return;
    setSaving(true);
    setActionError(null);
    try {
      await updateSystemUser(editingUser.id, { name: editForm.name, ...(canManageAccess ? { role_id: editForm.role_id } : {}) });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUser.id
            ? {
                ...u,
                name: editForm.name,
                role_id: editForm.role_id,
                role: { name: roles.find((r) => r.id === editForm.role_id)?.name || "" },
              }
            : u
        )
      );
      setShowEditModal(false);
      setEditingUser(null);
    } catch (err: any) {
      setActionError(err?.message || "Failed to update user.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!canDelete) return;
    setDeleting(id);
    setActionError(null);
    try {
      await deleteSystemUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err: any) {
      setActionError(err?.message || "Failed to delete user.");
    } finally {
      setDeleting(null);
    }
  }

  function openResetModal(user: SystemUser) {
    if (!canManageAccess) return;
    setResettingUser(user);
    setNewPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setResetError(null);
    setResetSuccess(null);
  }

  function generateTempPassword() {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let token = "";
    for (let i = 0; i < 4; i++) {
      token += chars[Math.floor(Math.random() * chars.length)];
    }
    const generated = `Brgy#${token}${suffix}`;
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setResetError(null);
  }

  async function handlePasswordReset() {
    if (!canManageAccess || !resettingUser) return;
    if (newPassword.trim().length < 8) {
      setResetError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError("Passwords do not match.");
      return;
    }
    setResetSaving(true);
    setResetError(null);
    setResetSuccess(null);
    try {
      await resetUserPassword(resettingUser.id, newPassword);
      setResetSuccess(`Password updated for ${resettingUser.name}. Share the new password with them securely.`);
    } catch (err: any) {
      setResetError(err?.message || "Failed to reset password.");
    } finally {
      setResetSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <UsersIcon className="h-6 w-6 text-primary" />
            System Users
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">Manage admin roles and system operators.</p>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {actionError}
        </div>
      )}

      {/* Search & Role Dropdown */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by name, email, or role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
            />
          </div>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full sm:w-56 rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium text-foreground outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
          >
            {filterTabs.map((tab) => {
              const label = tab === "All" ? "All Roles" : tab;
              return (
                <option key={tab} value={tab}>
                  {label} ({roleCounts[tab] || 0})
                </option>
              );
            })}
          </select>
        </div>
        <span className="text-xs text-muted-foreground font-medium">
          Showing {filtered.length} of {users.length} user(s)
        </span>
      </div>

      {/* Table */}
      <div className="bg-card rounded-2xl border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <AdminTable className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <th className="px-6 py-4">User</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Created</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-muted-foreground font-medium">
                    No users found.
                  </td>
                </tr>
              ) : (
                filtered.map((user) => (
                  <tr key={user.id} className="hover:bg-muted/10 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs">
                          {user.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover" onError={() => setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, avatar_url: null } : u))} />
                          ) : (user.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase())}
                        </div>
                        <div>
                          <p className="font-semibold text-foreground">{user.name}</p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {(() => {
                        const roleName = user.role?.name || "Unknown";
                        const badgeCls = ROLE_BADGE_STYLES[roleName] || "bg-primary/10 text-primary border-primary/20";
                        return (
                          <div className="flex flex-col items-start gap-1">
                            <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                              <ShieldCheck className="h-3 w-3" />
                              {roleName}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {roleName === "Resident" ? "Resident Portal" : "Barangay Staff / Admin"}
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-6 py-4 text-xs text-muted-foreground">
                      {new Date(user.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={!canManageAccess}
                          onClick={() => openResetModal(user)}
                          className="p-1.5 rounded-lg hover:bg-amber-50 text-muted-foreground hover:text-amber-700 transition-colors"
                          title="Change password"
                          aria-label={`Change password for ${user.name}`}
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleEdit(user)}
                          className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                          title="Edit user"
                          aria-label={`Edit ${user.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(user.id)}
                          disabled={!canDelete || deleting === user.id}
                          className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
                          title="Delete user"
                        >
                          {deleting === user.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </AdminTable>
        </div>
      </div>

      {/* Edit Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 font-bold text-base text-foreground">
                <Pencil className="h-5 w-5 text-primary" />
                Edit User
              </div>
              <button
                onClick={() => { setShowEditModal(false); setEditingUser(null); }}
                className="p-1.5 hover:bg-accent rounded-full text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Name</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Email (read-only)</label>
                <input
                  type="email"
                  value={editForm.email}
                  disabled
                  className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-sm text-muted-foreground cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Role</label>
                <select
                  disabled={!canManageAccess}
                  value={editForm.role_id}
                  onChange={(e) => setEditForm((f) => ({ ...f, role_id: e.target.value }))}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => { setShowEditModal(false); setEditingUser(null); }}
                className="px-4 py-2 text-sm font-semibold rounded-lg hover:bg-accent border border-border text-muted-foreground"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!canEdit || saving}
                className="flex items-center gap-2 bg-primary hover:bg-primary/95 text-primary-foreground font-bold px-4 py-2 rounded-xl text-xs transition-all shadow-md shadow-primary/20 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {resettingUser && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="bg-card w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl border">
            <div className="flex items-center justify-between border-b pb-3">
              <div id="reset-password-title" className="flex items-center gap-2 font-bold text-base text-foreground">
                <KeyRound className="h-5 w-5 text-amber-600" />
                Change User Password
              </div>
              <button
                type="button"
                aria-label="Close password reset dialog"
                onClick={() => setResettingUser(null)}
                className="p-1.5 hover:bg-accent rounded-full text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border bg-muted/40 p-3 text-xs space-y-0.5">
              <p className="font-bold text-foreground">{resettingUser.name}</p>
              <p className="text-muted-foreground">{resettingUser.email}</p>
              <p className="text-[11px] text-muted-foreground">Role: {resettingUser.role?.name || "Unknown"}</p>
            </div>

            {resetError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                {resetError}
              </div>
            )}

            {resetSuccess && (
              <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{resetSuccess}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="reset-new-password" className="block text-xs font-semibold text-muted-foreground uppercase">New Password</label>
                  <button
                    type="button"
                    onClick={generateTempPassword}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Generate temporary password
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-lg border border-input bg-background pl-3 pr-10 py-2 text-sm outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Confirm Password</label>
                <input
                  id="reset-confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResettingUser(null)}
                className="px-4 py-2 text-sm font-semibold rounded-lg hover:bg-accent border border-border text-muted-foreground"
              >
                {resetSuccess ? "Done" : "Cancel"}
              </button>
              {!resetSuccess && (
                <button
                  type="button"
                  onClick={handlePasswordReset}
                  disabled={!canManageAccess || resetSaving}
                  className="flex items-center gap-2 bg-primary hover:bg-primary/95 text-primary-foreground font-bold px-4 py-2 rounded-xl text-xs transition-all shadow-md shadow-primary/20 disabled:opacity-50"
                >
                  {resetSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Update Password
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
