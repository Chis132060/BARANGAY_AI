import { createClient } from "@/lib/supabase/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  DEFAULT_TEMPLATE_SETTINGS,
  normalizeServiceKey,
  type DocumentTemplateSettings,
  type ServiceTemplateOverride,
} from "./template-settings-schema";

export { DEFAULT_TEMPLATE_SETTINGS, type DocumentTemplateSettings, type ServiceTemplateOverride };

const LOCAL_SETTINGS_PATH = path.join(process.cwd(), ".data", "document-template-settings.json");

function normalizeServiceTemplates(
  raw: unknown
): Record<string, ServiceTemplateOverride> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, ServiceTemplateOverride> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeServiceKey(k);
    if (!key || !v || typeof v !== "object") continue;
    const item = v as Partial<ServiceTemplateOverride>;
    const body = typeof item.body_template === "string" ? item.body_template.trim().slice(0, 4000) : "";
    if (!body) continue;
    result[key] = {
      layout_mode: item.layout_mode === "id_card" ? "id_card" : "certificate",
      title_override:
        typeof item.title_override === "string" && item.title_override.trim()
          ? item.title_override.trim().slice(0, 140)
          : undefined,
      body_template: body,
    };
  }
  return result;
}

function normalizeSettings(raw: Partial<DocumentTemplateSettings> | null | undefined): DocumentTemplateSettings {
  const s = raw || {};
  const hex = (val: unknown, fallback: string) =>
    typeof val === "string" && /^#[0-9a-f]{6}$/i.test(val.trim()) ? val.trim() : fallback;
  const text = (val: unknown, fallback: string, max = 160) =>
    typeof val === "string" && val.trim() ? val.trim().slice(0, max) : fallback;
  const seal = (val: unknown, fallback: string) => {
    if (typeof val !== "string" || !val.trim()) return fallback;
    const clean = val.trim().slice(0, 300);
    return clean.startsWith("/") || /^https?:\/\//i.test(clean) ? clean : fallback;
  };
  const validity = Number(s.id_card_validity_months);
  return {
    country_header: text(s.country_header, DEFAULT_TEMPLATE_SETTINGS.country_header, 120),
    province: text(s.province, DEFAULT_TEMPLATE_SETTINGS.province, 120),
    city_municipality: text(s.city_municipality, DEFAULT_TEMPLATE_SETTINGS.city_municipality, 120),
    barangay_name: text(s.barangay_name, DEFAULT_TEMPLATE_SETTINGS.barangay_name, 120),
    office_title: text(s.office_title, DEFAULT_TEMPLATE_SETTINGS.office_title, 120),
    office_address: text(s.office_address, DEFAULT_TEMPLATE_SETTINGS.office_address, 200),
    contact_number: text(s.contact_number, DEFAULT_TEMPLATE_SETTINGS.contact_number, 60),
    captain_name: text(s.captain_name, DEFAULT_TEMPLATE_SETTINGS.captain_name, 120),
    secretary_name: text(s.secretary_name, DEFAULT_TEMPLATE_SETTINGS.secretary_name, 120),
    primary_color: hex(s.primary_color, DEFAULT_TEMPLATE_SETTINGS.primary_color),
    accent_color: hex(s.accent_color, DEFAULT_TEMPLATE_SETTINGS.accent_color),
    left_seal_url: seal(s.left_seal_url, DEFAULT_TEMPLATE_SETTINGS.left_seal_url),
    right_seal_url: seal(s.right_seal_url, DEFAULT_TEMPLATE_SETTINGS.right_seal_url),
    watermark_enabled: typeof s.watermark_enabled === "boolean" ? s.watermark_enabled : DEFAULT_TEMPLATE_SETTINGS.watermark_enabled,
    id_card_validity_months: Number.isFinite(validity) && validity >= 1 && validity <= 120 ? Math.round(validity) : DEFAULT_TEMPLATE_SETTINGS.id_card_validity_months,
    footer_note: text(s.footer_note, DEFAULT_TEMPLATE_SETTINGS.footer_note, 200),
    ai_chatbot_enabled: typeof s.ai_chatbot_enabled === "boolean" ? s.ai_chatbot_enabled : DEFAULT_TEMPLATE_SETTINGS.ai_chatbot_enabled,
    service_templates: normalizeServiceTemplates(s.service_templates),
  };
}

async function readLocalSettingsFile(): Promise<Partial<DocumentTemplateSettings> | null> {
  try {
    const raw = await fs.readFile(LOCAL_SETTINGS_PATH, "utf8");
    return JSON.parse(raw) as Partial<DocumentTemplateSettings>;
  } catch {
    return null;
  }
}

export async function readTemplateSettings(): Promise<DocumentTemplateSettings> {
  const localRaw = await readLocalSettingsFile();
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("document_template_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (!error && data) {
      const dbRaw = data as Partial<DocumentTemplateSettings>;
      const mergedTemplates = {
        ...normalizeServiceTemplates(localRaw?.service_templates),
        ...normalizeServiceTemplates(dbRaw.service_templates),
      };
      return normalizeSettings({ ...dbRaw, service_templates: mergedTemplates });
    }
  } catch {
    // Fall back cleanly to local workspace configuration when table is not yet migrated.
  }

  if (localRaw) {
    return normalizeSettings(localRaw);
  }
  return DEFAULT_TEMPLATE_SETTINGS;
}

export async function writeTemplateSettings(
  next: Partial<DocumentTemplateSettings>
): Promise<DocumentTemplateSettings> {
  const current = await readTemplateSettings();
  const normalized = normalizeSettings({
    ...current,
    ...next,
    service_templates:
      next.service_templates !== undefined ? next.service_templates : current.service_templates,
  });

  try {
    const supabase = createClient();
    const { error } = await supabase
      .from("document_template_settings")
      .upsert({ id: 1, ...normalized, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error && /service_templates/i.test(error.message || "")) {
      const { service_templates: _omit, ...coreOnly } = normalized;
      await supabase
        .from("document_template_settings")
        .upsert({ id: 1, ...coreOnly, updated_at: new Date().toISOString() }, { onConflict: "id" });
    }
  } catch {
    // Fall back to persisted local settings file if SQL migration hasn't been pushed yet.
  }

  await fs.mkdir(path.dirname(LOCAL_SETTINGS_PATH), { recursive: true });
  await fs.writeFile(LOCAL_SETTINGS_PATH, JSON.stringify(normalized, null, 2), "utf8");
  return normalized;
}
