"use server";

import { createClient } from "@/lib/supabase/server";
import { checkUserPermission } from "../administration/rbac-actions";
import { writeTemplateSettings } from "@/lib/template-settings";
import { revalidatePath } from "next/cache";

export interface PurokStats {
  purok_id: string;
  name: string;
  leader_id: string | null;
  leader_name: string | null;
  president_name: string | null;
  household_count: number;
  resident_count: number;
}

export interface OfficialItem {
  id: string;
  resident_id: string;
  position: string;
  start_term: string;
  end_term?: string;
  status: "Active" | "Inactive";
  resident: {
    first_name: string;
    last_name: string;
  };
}

export interface PurokItem {
  id: string;
  name: string;
  leader_id?: string;
  leader?: {
    first_name: string;
    last_name: string;
  };
}

export interface PrecinctItem {
  id: string;
  number: string;
  location?: string;
}

export async function fetchOfficials(): Promise<OfficialItem[]> {
  const supabase = createClient();
  
  const { data, error } = await supabase
    .from("officials")
    .select(`
      id,
      resident_id,
      position,
      start_term,
      end_term,
      status,
      resident:residents (
        first_name,
        last_name
      )
    `);

  if (error) {
    console.error("Error fetching officials:", error.message);
    throw new Error(error.message);
  }

  return (data || []) as any[] as OfficialItem[];
}

export async function createOfficial(formData: {
  resident_id: string;
  position: string;
  start_term: string;
  end_term?: string;
}) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "community", "canCreate"))) throw new Error("Insufficient permissions to create an official record");

  const { error } = await supabase
    .from("officials")
    .insert({
      resident_id: formData.resident_id,
      position: formData.position,
      start_term: formData.start_term,
      end_term: formData.end_term || null,
      status: "Active",
    });

  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "CREATE_OFFICIAL", module: "community", details: formData });
  return { success: true };
}

export async function createPurok(name: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "community", "canCreate"))) throw new Error("Insufficient permissions to create a purok");
  const { error } = await supabase.from("puroks").insert({ name: name.trim() });
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "CREATE_PUROK", module: "community", details: { name: name.trim() } });
  return { success: true };
}

export async function createPrecinct(number: string, location?: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "community", "canCreate"))) throw new Error("Insufficient permissions to create a precinct");
  const { error } = await supabase.from("precincts").insert({ number: number.trim(), location: location?.trim() || null });
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "CREATE_PRECINCT", module: "community", details: { number: number.trim(), location } });
  return { success: true };
}

export async function fetchPuroks(): Promise<PurokItem[]> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("puroks")
    .select(`
      id,
      name,
      leader_id,
      leader:residents (
        first_name,
        last_name
      )
    `);

  if (error) {
    console.error("Error fetching puroks:", error.message);
    throw new Error(error.message);
  }

  return (data || []) as any[] as PurokItem[];
}

export async function fetchPrecincts(): Promise<PrecinctItem[]> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("precincts")
    .select("id, number, location");

  if (error) {
    console.error("Error fetching precincts:", error.message);
    throw new Error(error.message);
  }

  return (data || []) as any[] as PrecinctItem[];
}

function isMissingPresidentNameColumn(message?: string | null): boolean {
  return Boolean(message && /president_name/i.test(message) && /(column|schema cache)/i.test(message));
}

export async function fetchPurokStats(): Promise<PurokStats[]> {
  const supabase = createClient();

  // Fetch puroks with leader info; fall back if optional president_name column is absent
  let { data: puroks, error: purokErr } = await supabase
    .from("puroks")
    .select(`id, name, leader_id, president_name, leader:residents(first_name, last_name)`);

  if (purokErr && isMissingPresidentNameColumn(purokErr.message)) {
    const fallback = await supabase
      .from("puroks")
      .select(`id, name, leader_id, leader:residents(first_name, last_name)`);
    puroks = fallback.data as any;
    purokErr = fallback.error;
  }

  if (purokErr) throw new Error(purokErr.message);
  if (!puroks) return [];

  // For each purok, count households and residents linked via addresses.purok_id
  const stats = await Promise.all(
    puroks.map(async (p: any) => {
      const { count: householdCount } = await supabase
        .from("addresses")
        .select("*", { count: "exact", head: true })
        .eq("purok_id", p.id);

      const { count: residentCount } = await supabase
        .from("residents")
        .select("addresses!inner(*)", { count: "exact", head: true })
        .eq("addresses.purok_id", p.id);

      const leaderName = p.leader
        ? `${p.leader.first_name} ${p.leader.last_name}`
        : null;

      return {
        purok_id: p.id,
        name: p.name,
        leader_id: p.leader_id || null,
        leader_name: leaderName,
        president_name: p.president_name || null,
        household_count: householdCount || 0,
        resident_count: residentCount || 0,
      } as PurokStats;
    })
  );

  return stats;
}

export async function savePurok(
  id: string | null,
  name: string,
  leaderId?: string | null,
  presidentName?: string | null
) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const requiredAction = id ? "canEdit" : "canCreate";
  if (!user || !(await checkUserPermission(user.id, "community", requiredAction))) {
    throw new Error(id ? "Insufficient permissions to edit a purok" : "Insufficient permissions to create a purok");
  }
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Purok name is required.");

  const basePayload = { name: normalizedName, leader_id: leaderId || null };
  const fullPayload = { ...basePayload, president_name: presidentName || null };

  const runWrite = async (payload: Record<string, unknown>) => {
    return id
      ? supabase.from("puroks").update(payload).eq("id", id)
      : supabase.from("puroks").insert(payload);
  };

  let { error } = await runWrite(fullPayload);
  if (error && isMissingPresidentNameColumn(error.message)) {
    ({ error } = await runWrite(basePayload));
  }
  if (error) throw new Error(error.message);

  await supabase.from("transactions").insert({
    user_id: user.id,
    module: "Purok",
    action: id ? "Update" : "Create",
    description: `Purok "${normalizedName}" ${id ? "updated" : "created"}.`,
  });

  return { success: true };
}


// ─── Edit / delete helpers ────────────────────────────────────────────────────

async function communityGuard(action: "canEdit" | "canDelete") {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "community", action))) {
    throw new Error(action === "canEdit" ? "Insufficient permissions to edit this record" : "Insufficient permissions to delete this record");
  }
  return { supabase, user };
}

function assertSaneDate(value: string | undefined | null, label: string) {
  if (!value) return;
  if (value < "1900-01-01" || value > "2100-12-31") throw new Error(`${label} must be a year between 1900 and 2100.`);
}

export async function updateOfficial(id: string, formData: {
  resident_id: string;
  position: string;
  start_term: string;
  end_term?: string | null;
  status: "Active" | "Inactive";
}) {
  const { supabase, user } = await communityGuard("canEdit");
  assertSaneDate(formData.start_term, "Start term");
  assertSaneDate(formData.end_term, "End term");
  if (formData.end_term && formData.end_term < formData.start_term) throw new Error("End term cannot be before the start term.");

  const { error } = await supabase.from("officials").update({
    resident_id: formData.resident_id,
    position: formData.position,
    start_term: formData.start_term,
    end_term: formData.end_term || null,
    status: formData.status,
  }).eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "UPDATE_OFFICIAL", module: "community", details: { id, ...formData } });
  return { success: true };
}

export async function deleteOfficial(id: string) {
  const { supabase, user } = await communityGuard("canDelete");
  const { error } = await supabase.from("officials").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "DELETE_OFFICIAL", module: "community", details: { id } });
  return { success: true };
}

export async function updatePrecinct(id: string, number: string, location?: string) {
  const { supabase, user } = await communityGuard("canEdit");
  if (!number.trim()) throw new Error("Precinct number is required.");
  const { error } = await supabase.from("precincts").update({ number: number.trim(), location: location?.trim() || null }).eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "UPDATE_PRECINCT", module: "community", details: { id, number: number.trim(), location } });
  return { success: true };
}

export async function deletePrecinct(id: string) {
  const { supabase, user } = await communityGuard("canDelete");
  const { error } = await supabase.from("precincts").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "DELETE_PRECINCT", module: "community", details: { id } });
  return { success: true };
}

export async function deletePurok(id: string) {
  const { supabase, user } = await communityGuard("canDelete");
  const { count } = await supabase.from("addresses").select("*", { count: "exact", head: true }).eq("purok_id", id);
  if (count && count > 0) throw new Error(`This purok still has ${count} address record(s). Reassign them before deleting.`);
  const { error } = await supabase.from("puroks").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await supabase.from("audit_logs").insert({ user_id: user.id, action: "DELETE_PUROK", module: "community", details: { id } });
  return { success: true };
}

export async function saveGovernanceHeaderName(input: {
  role: "captain" | "secretary";
  name: string;
}) {
  const { supabase, user } = await communityGuard("canEdit");
  const cleanName = input.name.trim().slice(0, 120);
  if (cleanName.length < 3) {
    throw new Error("Enter the full official name (at least 3 characters).");
  }
  if (input.role === "captain") {
    await writeTemplateSettings({ captain_name: cleanName });
  } else {
    await writeTemplateSettings({ secretary_name: cleanName });
  }
  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "UPDATE_BARANGAY_SIGNATORY",
    module: "community",
    details: { role: input.role, name: cleanName },
  });
  revalidatePath("/community/officials");
  revalidatePath("/administration/settings");
  revalidatePath("/documents/requests");
  revalidatePath("/documents/certificates");
  return { success: true, name: cleanName };
}
