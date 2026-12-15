"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserPermission } from "../rbac-actions";
import {
  readTemplateSettings,
  writeTemplateSettings,
  type DocumentTemplateSettings,
} from "@/lib/template-settings";
import {
  getDefaultTemplateForService,
  normalizeServiceKey,
} from "@/lib/template-settings-schema";

export interface ConfigurableServiceItem {
  id: string;
  name: string;
  description: string;
  requirements: string;
  fee_php: number;
  processing_days: number;
  is_available: boolean;
  layout_mode: "certificate" | "id_card";
  title_override: string;
  body_template: string;
}

function parseRequirementsArray(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 15);
}

export async function fetchDocumentTemplateSettingsAction(): Promise<DocumentTemplateSettings> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return readTemplateSettings();
}

export async function saveDocumentTemplateSettingsAction(
  payload: Partial<DocumentTemplateSettings>
): Promise<DocumentTemplateSettings> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) {
    throw new Error("Insufficient permissions to update system settings.");
  }

  const saved = await writeTemplateSettings(payload);

  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "UPDATE_TEMPLATE_SETTINGS",
    module: "administration",
    details: { barangay_name: saved.barangay_name, primary_color: saved.primary_color },
  });

  revalidatePath("/administration/settings");
  revalidatePath("/documents/requests");
  return saved;
}

export async function fetchConfigurableServicesAction(): Promise<ConfigurableServiceItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canView"))) {
    throw new Error("Unauthorized");
  }

  const [{ data: docTypes }, { data: svcMeta }, tplSettings] = await Promise.all([
    supabase.from("document_types").select("id, name, description, requirements, requirements_json").order("name"),
    supabase.from("barangay_services").select("service_name, fee_php, processing_days, is_available"),
    readTemplateSettings(),
  ]);

  const metaMap = new Map(
    (svcMeta || []).map((s: any) => [String(s.service_name || "").trim().toLowerCase(), s])
  );

  return (docTypes || []).map((d: any) => {
    const key = normalizeServiceKey(String(d.name || ""));
    const meta: any = metaMap.get(key);
    const tpl = tplSettings.service_templates?.[key] || getDefaultTemplateForService(d.name);
    const reqList = Array.isArray(d.requirements_json)
      ? d.requirements_json.filter((r: unknown) => typeof r === "string" && r.trim())
      : [];
    const requirementsText = d.requirements || reqList.join(", ");

    return {
      id: d.id,
      name: d.name,
      description: d.description || "",
      requirements: requirementsText,
      fee_php: typeof meta?.fee_php === "number" ? meta.fee_php : 0,
      processing_days: typeof meta?.processing_days === "number" ? meta.processing_days : 1,
      is_available: meta?.is_available !== false,
      layout_mode: tpl.layout_mode,
      title_override: tpl.title_override || String(d.name || "").toUpperCase(),
      body_template: tpl.body_template,
    };
  });
}

export async function updateConfigurableServiceAction(item: ConfigurableServiceItem) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) {
    throw new Error("Unauthorized");
  }

  const fee = Number.isFinite(Number(item.fee_php)) && Number(item.fee_php) >= 0 ? Number(item.fee_php) : 0;
  const days = Number.isFinite(Number(item.processing_days)) && Number(item.processing_days) >= 1 ? Math.round(Number(item.processing_days)) : 1;
  const reqArray = parseRequirementsArray(item.requirements);
  const cleanName = item.name.trim();

  let writer: any = supabase;
  try {
    writer = createAdminClient();
  } catch {
    writer = supabase;
  }

  const { error: dtErr } = await writer
    .from("document_types")
    .update({
      description: item.description.trim(),
      requirements: item.requirements.trim(),
      requirements_json: reqArray,
    })
    .eq("id", item.id);
  if (dtErr) throw new Error(dtErr.message);

  const { data: existingSvc } = await writer
    .from("barangay_services")
    .select("id")
    .ilike("service_name", cleanName)
    .maybeSingle();

  if (existingSvc?.id) {
    await writer
      .from("barangay_services")
      .update({
        description: item.description.trim(),
        requirements: reqArray,
        fee_php: fee,
        processing_days: days,
        is_available: item.is_available,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingSvc.id);
  } else {
    await writer.from("barangay_services").insert({
      service_name: cleanName,
      description: item.description.trim(),
      requirements: reqArray,
      fee_php: fee,
      processing_days: days,
      is_available: item.is_available,
    });
  }

  const currentTpl = await readTemplateSettings();
  const nextTemplates = {
    ...(currentTpl.service_templates || {}),
    [normalizeServiceKey(cleanName)]: {
      layout_mode: item.layout_mode === "id_card" ? ("id_card" as const) : ("certificate" as const),
      title_override: item.title_override?.trim() || cleanName.toUpperCase(),
      body_template: item.body_template?.trim() || getDefaultTemplateForService(cleanName).body_template,
    },
  };
  await writeTemplateSettings({ ...currentTpl, service_templates: nextTemplates });

  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "UPDATE_SERVICE_TEMPLATE",
    module: "administration",
    details: { service_name: cleanName, layout_mode: item.layout_mode, fee_php: fee },
  });

  revalidatePath("/administration/settings");
  revalidatePath("/documents/requests");
  revalidatePath("/documents/sora-sources");
  return { success: true };
}

export async function createConfigurableServiceAction(input: {
  name: string;
  description: string;
  requirements: string;
  fee_php: number;
  processing_days: number;
  layout_mode: "certificate" | "id_card";
  title_override: string;
  body_template: string;
}): Promise<ConfigurableServiceItem> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canCreate"))) {
    throw new Error("Insufficient permissions to create barangay services.");
  }

  const cleanName = input.name.trim();
  if (cleanName.length < 3) {
    throw new Error("Enter a valid service or certificate name (at least 3 characters).");
  }

  let writer: any = supabase;
  try {
    writer = createAdminClient();
  } catch {
    writer = supabase;
  }

  const { data: existing } = await writer
    .from("document_types")
    .select("id")
    .ilike("name", cleanName)
    .maybeSingle();
  if (existing?.id) {
    throw new Error(`A service or certificate named "${cleanName}" already exists.`);
  }

  const reqArray = parseRequirementsArray(input.requirements || "Valid Government ID");
  const cleanDesc = input.description.trim() || `Official ${cleanName} issued by the Barangay.`;
  const fee = Number.isFinite(Number(input.fee_php)) && Number(input.fee_php) >= 0 ? Number(input.fee_php) : 0;
  const days = Number.isFinite(Number(input.processing_days)) && Number(input.processing_days) >= 1 ? Math.round(Number(input.processing_days)) : 1;

  const { data: createdDt, error: dtErr } = await writer
    .from("document_types")
    .insert({
      name: cleanName,
      description: cleanDesc,
      requirements: reqArray.join(", "),
      requirements_json: reqArray,
    })
    .select("id, name, description, requirements")
    .single();
  if (dtErr || !createdDt) {
    throw new Error(dtErr?.message || "Unable to save new service type.");
  }

  await writer.from("barangay_services").insert({
    service_name: cleanName,
    description: cleanDesc,
    requirements: reqArray,
    fee_php: fee,
    processing_days: days,
    is_available: true,
  });

  const tplOverride = {
    layout_mode: input.layout_mode === "id_card" ? ("id_card" as const) : ("certificate" as const),
    title_override: input.title_override?.trim() || cleanName.toUpperCase(),
    body_template: input.body_template?.trim() || getDefaultTemplateForService(cleanName).body_template,
  };
  const currentTpl = await readTemplateSettings();
  await writeTemplateSettings({
    ...currentTpl,
    service_templates: {
      ...(currentTpl.service_templates || {}),
      [normalizeServiceKey(cleanName)]: tplOverride,
    },
  });

  await supabase.from("audit_logs").insert({
    user_id: user.id,
    action: "CREATE_SERVICE_TEMPLATE",
    module: "administration",
    details: { service_name: cleanName, layout_mode: tplOverride.layout_mode, fee_php: fee },
  });

  revalidatePath("/administration/settings");
  revalidatePath("/documents/requests");
  revalidatePath("/documents/sora-sources");

  return {
    id: createdDt.id,
    name: createdDt.name,
    description: createdDt.description || cleanDesc,
    requirements: createdDt.requirements || reqArray.join(", "),
    fee_php: fee,
    processing_days: days,
    is_available: true,
    layout_mode: tplOverride.layout_mode,
    title_override: tplOverride.title_override || cleanName.toUpperCase(),
    body_template: tplOverride.body_template,
  };
}
