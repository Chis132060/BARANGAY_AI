"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function updateOwnDisplayName(fullName: string) {
  const trimmed = typeof fullName === "string" ? fullName.trim() : "";
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw new Error("Full name must be between 2 and 120 characters.");
  }

  const supabase = createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error("Please sign in again before updating your profile.");
  }

  const admin = createAdminClient();
  const { error: updateRowError } = await admin
    .from("users")
    .update({ name: trimmed, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (updateRowError) {
    throw new Error("Unable to save profile name.");
  }

  return { success: true, name: trimmed };
}

const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function uploadOwnProfileAvatar(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new Error("Please select an image file.");
  }
  const ext = ALLOWED_AVATAR_TYPES[file.type];
  if (!ext) {
    throw new Error("Use JPG, PNG, or WebP images only.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Profile photo must be 5 MB or smaller.");
  }

  const supabase = createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error("Please sign in again before updating your profile photo.");
  }

  const admin = createAdminClient();
  const { data: existingFiles } = await admin.storage.from("resident-avatars").list(user.id);
  if (Array.isArray(existingFiles) && existingFiles.length > 0) {
    const paths = existingFiles.map((f: { name: string }) => `${user.id}/${f.name}`);
    await admin.storage.from("resident-avatars").remove(paths).catch(() => {});
  }

  const objectPath = `${user.id}/avatar-${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadErr } = await admin.storage
    .from("resident-avatars")
    .upload(objectPath, buffer, { contentType: file.type, upsert: true });
  if (uploadErr) {
    throw new Error(uploadErr.message || "Failed to upload profile photo.");
  }

  const { data: publicUrlData } = admin.storage.from("resident-avatars").getPublicUrl(objectPath);
  const avatarUrl = publicUrlData.publicUrl;

  const { error: metaErr } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: { ...(user.user_metadata || {}), avatar_url: avatarUrl },
  });
  if (metaErr) {
    throw new Error(metaErr.message || "Unable to save profile photo.");
  }

  return { success: true, avatarUrl };
}

export async function removeOwnProfileAvatar() {
  const supabase = createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error("Please sign in again before updating your profile photo.");
  }

  const admin = createAdminClient();
  const { data: existingFiles } = await admin.storage.from("resident-avatars").list(user.id);
  if (Array.isArray(existingFiles) && existingFiles.length > 0) {
    const paths = existingFiles.map((f: { name: string }) => `${user.id}/${f.name}`);
    await admin.storage.from("resident-avatars").remove(paths).catch(() => {});
  }

  const { error: metaErr } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: { ...(user.user_metadata || {}), avatar_url: null },
  });
  if (metaErr) {
    throw new Error(metaErr.message || "Unable to remove profile photo.");
  }

  return { success: true };
}
