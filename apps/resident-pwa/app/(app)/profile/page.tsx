"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Languages,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { listTickets, clearTickets } from "@/lib/offline/support-outbox";
import { loadDocumentDrafts, clearDocumentDrafts } from "@/lib/offline/document-drafts";
import { clearReads } from "@/lib/offline/notification-outbox";
import { clearProgramIntents, listProgramIntents } from "@/lib/offline/program-intents";
import { clearQueuedDocuments, listQueuedDocuments } from "@/lib/offline/document-outbox";
import { OfflineStatusCenter } from "@/components/offline/OfflineStatusCenter";
import { updateOwnDisplayName, uploadOwnProfileAvatar, removeOwnProfileAvatar } from "./actions";

interface ResidentIdentity {
  verification_status: string | null;
  resident_code: string | null;
  contact_number: string | null;
  first_name: string | null;
  last_name: string | null;
}

export default function ProfilePage() {
  const [userEmail, setUserEmail] = useState<string>("");
  const [userName, setUserName] = useState<string>("Resident");
  const [residentInfo, setResidentInfo] = useState<ResidentIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [fullNameInput, setFullNameInput] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState("");
  const [savedSuccess, setSavedSuccess] = useState("");
  const [modalFeedback, setModalFeedback] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [aiLanguage, setAiLanguage] = useState<"tgl" | "ceb" | "en">("tgl");
  const [largeText, setLargeText] = useState(false);

  // Direct password change state (for signed-in residents)
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [supabase] = useState(() => createClient());

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("barangay-ai-language");
      if (stored === "tgl" || stored === "ceb" || stored === "en") setAiLanguage(stored);
      setLargeText(window.localStorage.getItem("barangay:large-text") === "true");
    } catch { /* browser storage may be disabled */ }
  }, []);

  useEffect(() => {
    setModalFeedback(null);
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
  }, [activeModal]);

  function changeAiLanguage(next: "tgl" | "ceb" | "en") {
    setAiLanguage(next);
    try {
      window.localStorage.setItem("barangay-ai-language", next);
      setModalFeedback({ kind: "success", text: "Ate Sora language preference saved." });
    } catch {
      setModalFeedback({ kind: "error", text: "Could not save language preference on this device." });
    }
  }

  function toggleLargeText() {
    const next = !largeText;
    setLargeText(next);
    try {
      window.localStorage.setItem("barangay:large-text", String(next));
      window.dispatchEvent(new Event("barangay:appearance-changed"));
      setModalFeedback({ kind: "success", text: next ? "Larger text enabled." : "Standard text size restored." });
    } catch {
      setModalFeedback({ kind: "error", text: "Could not save text-size preference on this device." });
    }
  }

  useEffect(() => {
    if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return;
    setPushSupported(true);
    navigator.serviceWorker.ready
      .then(async (registration) => {
        setPushEnabled(Boolean(await registration.pushManager.getSubscription()));
      })
      .catch(() => {});
  }, []);

  async function togglePush() {
    setBusy(true);
    setModalFeedback(null);
    try {
      if (!pushSupported) throw new Error("Browser push is not supported.");
      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        throw new Error("Push is not configured. You can still use the in-app Notification Center.");
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const response = await fetch("/api/notifications/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        if (!response.ok) throw new Error("Could not remove the subscription.");
        if (!(await existing.unsubscribe())) throw new Error("Browser unsubscribe failed.");
        setPushEnabled(false);
        setModalFeedback({ kind: "info", text: "Push notifications disabled on this device." });
      } else {
        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!key) throw new Error("Push service is not configured.");
        if ((await Notification.requestPermission()) !== "granted") {
          throw new Error("Allow notifications in browser settings.");
        }
        const padded = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
        const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        });
        const response = await fetch("/api/notifications/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(subscription),
        });
        if (!response.ok) {
          await subscription.unsubscribe();
          throw new Error("Could not save subscription.");
        }
        setPushEnabled(true);
        setModalFeedback({ kind: "success", text: "Push notifications enabled on this device." });
      }
    } catch (err) {
      setModalFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Notification settings failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setModalFeedback(null);
    if (newPassword.trim().length < 8) {
      setModalFeedback({ kind: "error", text: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setModalFeedback({ kind: "error", text: "Passwords do not match." });
      return;
    }
    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setModalFeedback({ kind: "success", text: "Your password has been updated!" });
    } catch (err) {
      setModalFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Unable to update password.",
      });
    } finally {
      setChangingPassword(false);
    }
  }

  async function sendPasswordReset() {
    setBusy(true);
    setModalFeedback(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) throw new Error("Account email unavailable.");
      if (user.email.endsWith("@smartbarangay.local")) {
        throw new Error("Use the Change Password form above — Resident Code accounts do not have a reset email inbox.");
      }
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: window.location.origin + "/auth/callback?next=/reset-password",
      });
      if (error) throw error;
      setModalFeedback({ kind: "success", text: "Password reset email requested. Check your inbox." });
    } catch (err) {
      setModalFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Password reset failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadUser() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!active) return;
        if (user) {
          setUserEmail(user.email || "");
          const [{ data: userRow }, { data: residentRow }] = await Promise.all([
            supabase.from("users").select("name").eq("id", user.id).maybeSingle(),
            supabase
              .from("residents")
              .select("verification_status, resident_code, contact_number, first_name, last_name")
              .eq("user_id", user.id)
              .maybeSingle(),
          ]);
          if (!active) return;

          const residentName = residentRow
            ? [residentRow.first_name, residentRow.last_name].filter(Boolean).join(" ").trim()
            : "";
          const resolvedName =
            user.user_metadata?.full_name ||
            userRow?.name ||
            residentName ||
            user.email?.split("@")[0] ||
            "Resident";

          setUserName(resolvedName);
          setFullNameInput(resolvedName);
          setAvatarUrl(typeof user.user_metadata?.avatar_url === "string" && user.user_metadata.avatar_url ? user.user_metadata.avatar_url : null);
          if (residentRow) {
            setResidentInfo(residentRow as ResidentIdentity);
          }
        }
      } catch (err) {
        console.error("Error loading user profile:", err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadUser();
    return () => { active = false; };
  }, [supabase]);

  async function handleSignOut() {
    const { data: { session } } = await supabase.auth.getSession();
    const ownerId = session?.user?.id;
    if (ownerId) {
      try {
        const pending = await listTickets(ownerId);
        const documentDrafts = await loadDocumentDrafts(ownerId);
        const pendingPrograms = await listProgramIntents(ownerId);
        const queuedDocuments = await listQueuedDocuments(ownerId);
        if ((pending.length || documentDrafts.length || pendingPrograms.length || queuedDocuments.length) && !window.confirm(
          "There are " + pending.length + " unsent support tickets and " + documentDrafts.length + " document drafts and " + pendingPrograms.length + " program applications and " + queuedDocuments.length + " queued document requests on this device. Signing out will delete them. Continue?"
        )) return;
        await clearTickets(ownerId);
        await clearDocumentDrafts(ownerId);
        await clearReads(ownerId);
        await clearProgramIntents(ownerId);
        await clearQueuedDocuments(ownerId);
      } catch {
        setSavedSuccess("");
        setModalFeedback({ kind: "error", text: "Cannot verify or clear offline drafts. Sign-out paused to protect locally saved information." });
        return;
      }
    }
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  async function handleAvatarChange(file: File) {
    setEditError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setEditError("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setEditError("Profile photo must be 5 MB or smaller.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await uploadOwnProfileAvatar(formData);
      await supabase.auth.refreshSession().catch(() => {});
      setAvatarUrl(result.avatarUrl);
      setSavedSuccess("Profile photo updated!");
      window.setTimeout(() => setSavedSuccess(""), 3500);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to upload profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    setEditError("");
    setUploadingAvatar(true);
    try {
      await removeOwnProfileAvatar();
      await supabase.auth.refreshSession().catch(() => {});
      setAvatarUrl(null);
      setSavedSuccess("Profile photo removed.");
      window.setTimeout(() => setSavedSuccess(""), 3500);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to remove profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = fullNameInput.trim();
    if (trimmed.length < 2) {
      setEditError("Enter your full name (at least 2 characters).");
      return;
    }
    setSavingProfile(true);
    setEditError("");
    try {
      const { error: authErr } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (authErr) throw authErr;
      await updateOwnDisplayName(trimmed);
      setUserName(trimmed);
      setIsEditing(false);
      setSavedSuccess("Profile information updated successfully!");
      window.setTimeout(() => setSavedSuccess(""), 3500);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Unable to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  const verificationLabel = residentInfo?.verification_status || "Account Active";
  const isVerified = residentInfo?.verification_status === "Verified";
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "R";

  const pushConfigured = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);

  return (
    <div className="resident-screen space-y-5 px-3 py-4 pb-8 min-[375px]:px-4">
      {savedSuccess && (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 shadow-2xs">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{savedSuccess}</span>
        </div>
      )}

      {/* Branded Profile Hero Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="h-16 bg-gradient-to-r from-blue-600 to-indigo-600" />
        <div className="-mt-10 flex flex-col items-center px-4 pb-5 text-center">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Upload profile picture"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleAvatarChange(file);
              e.currentTarget.value = "";
            }}
          />
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-blue-600 text-2xl font-extrabold uppercase text-white shadow-md">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={userName}
                  onError={() => setAvatarUrl(null)}
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <button
              type="button"
              disabled={uploadingAvatar}
              aria-label="Change profile photo"
              title="Change profile photo"
              onClick={() => avatarInputRef.current?.click()}
              className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-blue-600 disabled:opacity-60"
            >
              {uploadingAvatar ? <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" /> : <Camera className="h-3.5 w-3.5" />}
            </button>
          </div>
          <h1 className="mt-2.5 max-w-full break-words text-lg font-extrabold text-slate-900">
            {loading ? "Loading..." : userName}
          </h1>
          <p className="max-w-full break-all text-xs font-medium text-slate-500">{userEmail}</p>

          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isVerified
                  ? "bg-emerald-100 text-emerald-800"
                  : residentInfo?.verification_status === "Pending"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {isVerified ? <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
              {isVerified ? "Verified Resident" : verificationLabel}
            </span>
            {residentInfo?.resident_code && (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                {residentInfo.resident_code}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => { setEditError(""); setFullNameInput(userName); setIsEditing(true); }}
            className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-4 py-1.5 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit Profile
          </button>
        </div>
      </section>

      {/* Account Settings */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Account & Preferences
        </h2>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveModal("Notifications")}
            className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Bell className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">Notifications Settings</p>
                <p className="text-[11px] text-slate-500">Alerts & in-app notification center</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setActiveModal("Privacy & Security")}
            className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Shield className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">Privacy & Security</p>
                <p className="text-[11px] text-slate-500">Change password & data privacy</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setActiveModal("Language & Accessibility")}
            className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Languages className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">Language & Accessibility</p>
                <p className="text-[11px] text-slate-500">Ate Sora language & larger text</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Device & Support */}
      <section className="space-y-2">
        <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Device & Assistance
        </h2>
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveModal("Offline & Sync")}
            className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">Offline & Sync</p>
                <p className="text-[11px] text-slate-500">View saved drafts & sync queue</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setActiveModal("Help & Support")}
            className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">Help & Support</p>
                <p className="text-[11px] text-slate-500">Support tickets, FAQs & Ate Sora</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Sign Out Button */}
      <button
        type="button"
        onClick={handleSignOut}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white py-3 text-sm font-bold text-red-600 shadow-2xs transition-colors hover:bg-red-50"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Sign Out
      </button>

      {/* Edit Profile Modal */}
      {isEditing && (
        <div
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
          role="presentation"
          onClick={() => setIsEditing(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-profile-title"
            onClick={(e) => e.stopPropagation()}
            className="mobile-sheet w-full max-w-md space-y-4 rounded-3xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="edit-profile-title" className="text-base font-extrabold text-slate-900">Edit Profile</h3>
              <button type="button" aria-label="Close edit profile" onClick={() => setIsEditing(false)} className="rounded-full p-1.5 hover:bg-slate-100">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            {editError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                {editError}
              </p>
            )}
            <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-blue-600 text-base font-extrabold uppercase text-white shadow-xs">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={userName} className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-bold text-slate-800">Profile Photo</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-60"
                  >
                    <Camera className="h-3.5 w-3.5" /> {uploadingAvatar ? "Uploading…" : avatarUrl ? "Change Photo" : "Upload Photo"}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => void handleRemoveAvatar()}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Full Name</label>
                <input
                  type="text"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Email (Read Only)</label>
                <input
                  type="text"
                  value={userEmail}
                  disabled
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                />
              </div>
              {residentInfo?.contact_number && (
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Registered Contact</label>
                  <input
                    type="text"
                    value={residentInfo.contact_number}
                    disabled
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                  />
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-11 flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingProfile && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settings Modals */}
      {activeModal && (
        <div
          className="fixed inset-0 !mt-0 z-[60] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-4"
          role="presentation"
          onClick={() => setActiveModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="mobile-sheet w-full max-w-md space-y-4 rounded-3xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="profile-modal-title" className="text-base font-extrabold text-slate-900">{activeModal}</h3>
              <button type="button" aria-label="Close modal" onClick={() => setActiveModal(null)} className="rounded-full p-1.5 hover:bg-slate-100">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            {modalFeedback && (
              <div
                role={modalFeedback.kind === "error" ? "alert" : "status"}
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  modalFeedback.kind === "error"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : modalFeedback.kind === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-blue-200 bg-blue-50 text-blue-800"
                }`}
              >
                {modalFeedback.text}
              </div>
            )}

            {activeModal === "Notifications" && (
              <div className="space-y-3 text-sm text-slate-700">
                <p className="text-xs leading-relaxed text-slate-600">
                  Manage browser push notifications for this device. In-app notifications remain available anytime.
                </p>
                <Link
                  href="/notifications"
                  onClick={() => setActiveModal(null)}
                  className="block rounded-xl bg-blue-600 p-3 text-center text-sm font-bold text-white shadow-sm hover:bg-blue-700"
                >
                  Open Notification Center
                </Link>
                {pushConfigured && pushSupported ? (
                  <button
                    type="button"
                    onClick={togglePush}
                    disabled={busy}
                    aria-pressed={pushEnabled}
                    className="w-full rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    {busy ? "Saving..." : pushEnabled ? "Disable push notifications" : "Enable push notifications"}
                  </button>
                ) : (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    {!pushSupported
                      ? "Browser push is not supported on this device. Use the Notification Center above."
                      : "Push alerts use the in-app Notification Center on this device."}
                  </p>
                )}
              </div>
            )}

            {activeModal === "Privacy & Security" && (
              <div className="space-y-4 text-sm text-slate-700">
                <p className="text-xs leading-relaxed text-slate-600">
                  Protect your account. Never share your password or verification codes with anyone.
                </p>

                {/* Direct Password Change */}
                <form onSubmit={handleChangePassword} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                    <KeyRound className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    Change Password
                  </p>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min. 8 characters)"
                      className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      aria-label={showNewPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <input
                    type={showNewPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={changingPassword}
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-50"
                  >
                    {changingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    Update Password
                  </button>
                </form>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Data Privacy Requests</p>
                  <Link
                    href="/support?category=Privacy&subject=Request%20a%20copy%20of%20my%20personal%20data"
                    onClick={() => setActiveModal(null)}
                    className="block rounded-xl border border-blue-200 bg-white p-2.5 text-center text-xs font-bold text-blue-700 hover:bg-blue-50"
                  >
                    Request my personal data
                  </Link>
                  <Link
                    href="/support?category=Privacy&subject=Request%20account%20closure"
                    onClick={() => setActiveModal(null)}
                    className="block rounded-xl border border-blue-200 bg-white p-2.5 text-center text-xs font-bold text-blue-700 hover:bg-blue-50"
                  >
                    Request account closure
                  </Link>
                  {userEmail && !userEmail.endsWith("@smartbarangay.local") && (
                    <button
                      type="button"
                      onClick={sendPasswordReset}
                      disabled={busy}
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {busy ? "Sending..." : "Send password reset email"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeModal === "Language & Accessibility" && (
              <div className="space-y-4 text-sm text-slate-700">
                <div className="space-y-2">
                  <label htmlFor="ai-language" className="block font-bold text-slate-900">
                    Ate Sora language
                  </label>
                  <select
                    id="ai-language"
                    value={aiLanguage}
                    onChange={(event) => changeAiLanguage(event.target.value as "tgl" | "ceb" | "en")}
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <option value="tgl">Tagalog</option>
                    <option value="ceb">Bisaya / Cebuano</option>
                    <option value="en">English</option>
                  </select>
                  <p className="text-xs text-slate-500">Sets the preferred language when you open Ate Sora.</p>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
                  <div>
                    <p className="font-bold text-slate-900">Larger text</p>
                    <p className="mt-0.5 text-xs text-slate-500">Make text easier to read across the resident app.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={largeText}
                    aria-label="Use larger text"
                    onClick={toggleLargeText}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${largeText ? "bg-blue-600" : "bg-slate-300"}`}
                  >
                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${largeText ? "translate-x-6" : "translate-x-1"}`} />
                  </button>
                </div>
              </div>
            )}

            {activeModal === "Offline & Sync" && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600">
                  Your offline changes sync automatically when you reconnect. You can also inspect the queue or retry syncing here.
                </p>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <OfflineStatusCenter />
                </div>
              </div>
            )}

            {activeModal === "Help & Support" && (
              <div className="space-y-2.5 text-sm text-slate-700">
                <p className="text-xs leading-relaxed text-slate-600">
                  Need help with your account, verification, or document requests? Submit a support ticket or ask Ate Sora.
                </p>
                <Link
                  href="/support"
                  onClick={() => setActiveModal(null)}
                  className="block rounded-xl bg-blue-600 p-3 text-center text-sm font-bold text-white shadow-sm hover:bg-blue-700"
                >
                  Submit or track a support ticket
                </Link>
                <Link
                  href="/chat"
                  onClick={() => setActiveModal(null)}
                  className="block rounded-xl border border-blue-200 bg-white p-3 text-center text-xs font-bold text-blue-700 hover:bg-blue-50"
                >
                  Open AI Chat Assistant
                </Link>
                <Link
                  href="/requests"
                  onClick={() => setActiveModal(null)}
                  className="block rounded-xl border border-blue-200 bg-white p-3 text-center text-xs font-bold text-blue-700 hover:bg-blue-50"
                >
                  View document requests
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full rounded-xl border border-slate-200 bg-slate-100 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-200"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
