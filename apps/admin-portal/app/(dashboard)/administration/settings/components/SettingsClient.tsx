"use client";

import { useAuth } from "@/components/auth-provider";

import { useState } from "react";
import {
  Building,
  CheckCircle2,
  CreditCard,
  FileBadge2,
  FileText,
  Loader2,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_GENERAL_CERTIFICATE_BODY,
  TEMPLATE_PLACEHOLDERS,
  getDefaultTemplateForService,
  interpolateTemplateBody,
  type DocumentTemplateSettings,
} from "@/lib/template-settings-schema";
import {
  createConfigurableServiceAction,
  saveDocumentTemplateSettingsAction,
  updateConfigurableServiceAction,
  type ConfigurableServiceItem,
} from "../actions";

interface SettingsClientProps {
  initialSettings: DocumentTemplateSettings;
  initialServices: ConfigurableServiceItem[];
}

export function SettingsClient({ initialSettings, initialServices }: SettingsClientProps) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("administration", "canCreate");
  const [settings, setSettings] = useState<DocumentTemplateSettings>(initialSettings);
  const [services, setServices] = useState<ConfigurableServiceItem[]>(initialServices);
  const [saving, setSaving] = useState(false);
  const [savingServiceId, setSavingServiceId] = useState<string | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<ConfigurableServiceItem | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newService, setNewService] = useState({
    name: "",
    description: "",
    requirements: "Valid Government ID, Proof of Residency",
    fee_php: 50,
    processing_days: 1,
    layout_mode: "certificate" as "certificate" | "id_card",
    title_override: "",
    body_template: DEFAULT_GENERAL_CERTIFICATE_BODY,
  });
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  async function handleSaveSettings() {
    setSaving(true);
    setSavedBanner(null);
    setErrorBanner(null);
    try {
      const updated = await saveDocumentTemplateSettingsAction(settings);
      setSettings(updated);
      setSavedBanner("Certificate, Barangay ID, and system settings saved!");
      window.setTimeout(() => setSavedBanner(null), 4000);
    } catch (err: any) {
      setErrorBanner(err?.message || "Failed to save system settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveService(item: ConfigurableServiceItem) {
    setSavingServiceId(item.id);
    setSavedBanner(null);
    setErrorBanner(null);
    try {
      await updateConfigurableServiceAction(item);
      setServices((prev) => prev.map((row) => (row.id === item.id ? item : row)));
      setEditingTemplate(null);
      setSavedBanner(`Saved fee, requirements, and template for ${item.name}.`);
      window.setTimeout(() => setSavedBanner(null), 4000);
    } catch (err: any) {
      setErrorBanner(err?.message || `Unable to update ${item.name}.`);
    } finally {
      setSavingServiceId(null);
    }
  }

  async function handleCreateService(e: React.FormEvent) {
    e.preventDefault();
    if (!canCreate) return;
    setCreatingBusy(true);
    setSavedBanner(null);
    setErrorBanner(null);
    try {
      const created = await createConfigurableServiceAction({
        ...newService,
        title_override: newService.title_override.trim() || newService.name.trim().toUpperCase(),
      });
      setServices((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setCreatingNew(false);
      setNewService({
        name: "",
        description: "",
        requirements: "Valid Government ID, Proof of Residency",
        fee_php: 50,
        processing_days: 1,
        layout_mode: "certificate",
        title_override: "",
        body_template: DEFAULT_GENERAL_CERTIFICATE_BODY,
      });
      setSavedBanner(`Created "${created.name}" and added its printable template.`);
      window.setTimeout(() => setSavedBanner(null), 4500);
    } catch (err: any) {
      setErrorBanner(err?.message || "Unable to create new service.");
    } finally {
      setCreatingBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">System Settings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure Barangay details, Certificate &amp; Barangay ID template design, and service fees without code changes.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={saving}
          className="flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2.5 rounded-xl text-sm shadow hover:bg-primary/95 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>

      {savedBanner && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {errorBanner}
        </div>
      )}

      {/* Barangay Letterhead & Office Info */}
      <div className="border rounded-2xl bg-card p-6 space-y-4 shadow-sm">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Building className="h-5 w-5 text-primary" /> Barangay Header &amp; Office Details
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Barangay Name</label>
            <input
              type="text"
              value={settings.barangay_name}
              onChange={(e) => setSettings((s) => ({ ...s, barangay_name: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Country Header</label>
            <input
              type="text"
              value={settings.country_header}
              onChange={(e) => setSettings((s) => ({ ...s, country_header: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Municipality / City</label>
            <input
              type="text"
              value={settings.city_municipality}
              onChange={(e) => setSettings((s) => ({ ...s, city_municipality: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Province</label>
            <input
              type="text"
              value={settings.province}
              onChange={(e) => setSettings((s) => ({ ...s, province: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Office Title</label>
            <input
              type="text"
              value={settings.office_title}
              onChange={(e) => setSettings((s) => ({ ...s, office_title: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Contact Number</label>
            <input
              type="text"
              value={settings.contact_number}
              onChange={(e) => setSettings((s) => ({ ...s, contact_number: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Office Address</label>
            <input
              type="text"
              value={settings.office_address}
              onChange={(e) => setSettings((s) => ({ ...s, office_address: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
        </div>
      </div>

      {/* Configurable Certificate & Barangay ID Design */}
      <div className="border rounded-2xl bg-card p-6 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Palette className="h-5 w-5 text-primary" /> Certificate &amp; Barangay ID Template Design
          </h2>
          <span className="text-xs text-muted-foreground">Applied dynamically to Certificate &amp; ID prints</span>
        </div>

        {/* Live Header Preview */}
        <div
          className="rounded-xl border-2 bg-white p-4 flex items-center justify-between gap-4"
          style={{ borderColor: settings.primary_color }}
        >
          <img src={settings.left_seal_url} alt="Public seal" className="h-12 w-12 rounded-full object-contain shrink-0" />
          <div className="text-center space-y-0.5 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-slate-600">{settings.country_header}</p>
            <p className="text-[10px] uppercase tracking-wider text-slate-600">
              {settings.province} · {settings.city_municipality}
            </p>
            <p className="text-sm font-extrabold uppercase tracking-wide" style={{ color: settings.primary_color }}>
              {settings.barangay_name}
            </p>
            <p className="text-[10px] italic text-slate-500">{settings.office_title}</p>
          </div>
          <img src={settings.right_seal_url} alt="Barangay seal" className="h-12 w-12 rounded-full object-contain shrink-0" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Punong Barangay Name</label>
            <input
              type="text"
              value={settings.captain_name}
              onChange={(e) => setSettings((s) => ({ ...s, captain_name: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Barangay Secretary Name</label>
            <input
              type="text"
              value={settings.secretary_name}
              onChange={(e) => setSettings((s) => ({ ...s, secretary_name: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Primary Theme Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.primary_color}
                onChange={(e) => setSettings((s) => ({ ...s, primary_color: e.target.value }))}
                className="h-9 w-12 cursor-pointer rounded border p-0.5 bg-background"
              />
              <input
                type="text"
                value={settings.primary_color}
                onChange={(e) => setSettings((s) => ({ ...s, primary_color: e.target.value }))}
                className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono bg-background"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Accent Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.accent_color}
                onChange={(e) => setSettings((s) => ({ ...s, accent_color: e.target.value }))}
                className="h-9 w-12 cursor-pointer rounded border p-0.5 bg-background"
              />
              <input
                type="text"
                value={settings.accent_color}
                onChange={(e) => setSettings((s) => ({ ...s, accent_color: e.target.value }))}
                className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono bg-background"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Republic / City Seal Path</label>
            <input
              type="text"
              value={settings.left_seal_url}
              onChange={(e) => setSettings((s) => ({ ...s, left_seal_url: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm font-mono bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Barangay Logo Path</label>
            <input
              type="text"
              value={settings.right_seal_url}
              onChange={(e) => setSettings((s) => ({ ...s, right_seal_url: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm font-mono bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Barangay ID Validity (Months)</label>
            <input
              type="number"
              min={1}
              max={120}
              value={settings.id_card_validity_months}
              onChange={(e) => setSettings((s) => ({ ...s, id_card_validity_months: Number(e.target.value) || 24 }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Seal Watermark</label>
            <label className="flex items-center gap-2.5 border rounded-lg px-3 py-2 text-sm bg-background cursor-pointer">
              <input
                type="checkbox"
                checked={settings.watermark_enabled}
                onChange={(e) => setSettings((s) => ({ ...s, watermark_enabled: e.target.checked }))}
                className="h-4 w-4 accent-primary"
              />
              <span>Show Barangay seal watermark on prints</span>
            </label>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">Certificate / ID Footer Note</label>
            <input
              type="text"
              value={settings.footer_note}
              onChange={(e) => setSettings((s) => ({ ...s, footer_note: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background"
            />
          </div>
        </div>
      </div>

      {/* Dynamic Service Fees & Certificate Templates */}
      <div className="border rounded-2xl bg-card p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FileBadge2 className="h-5 w-5 text-primary" /> Barangay Services, Fees &amp; Templates ({services.length})
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Customize fees, Ate Sora requirements, Certificate wording, or add new certificates and IDs without code changes.
            </p>
          </div>
          <button
            type="button"
            disabled={!canCreate}
            onClick={() => setCreatingNew((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Service / Certificate
          </button>
        </div>

        {canCreate && creatingNew && (
          <form onSubmit={handleCreateService} className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-blue-950">Create New Service or Certificate</h3>
              <button
                type="button"
                aria-label="Close new service form"
                onClick={() => setCreatingNew(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service / Certificate Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Certificate of Guardianship"
                  value={newService.name}
                  onChange={(e) => setNewService((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Printable Heading</label>
                <input
                  type="text"
                  placeholder="Auto-uppercased from name if blank"
                  value={newService.title_override}
                  onChange={(e) => setNewService((p) => ({ ...p, title_override: e.target.value }))}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Print Layout Style</label>
                <select
                  value={newService.layout_mode}
                  onChange={(e) =>
                    setNewService((p) => ({ ...p, layout_mode: e.target.value as "certificate" | "id_card" }))
                  }
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
                >
                  <option value="certificate">Official Certificate (A4 Letterhead)</option>
                  <option value="id_card">Photo Barangay ID Card (Front &amp; Back)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fee (PHP)</label>
                  <input
                    type="number"
                    min={0}
                    value={newService.fee_php}
                    onChange={(e) => setNewService((p) => ({ ...p, fee_php: Number(e.target.value) || 0 }))}
                    className="w-full rounded-lg border bg-white px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Days</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newService.processing_days}
                    onChange={(e) => setNewService((p) => ({ ...p, processing_days: Number(e.target.value) || 1 }))}
                    className="w-full rounded-lg border bg-white px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Short Description (Shown to Residents)</label>
                <input
                  type="text"
                  placeholder="Describe who needs this certificate or service..."
                  value={newService.description}
                  onChange={(e) => setNewService((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Requirements (Comma-separated · Synced to Ate Sora)</label>
                <input
                  type="text"
                  value={newService.requirements}
                  onChange={(e) => setNewService((p) => ({ ...p, requirements: e.target.value }))}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-semibold text-slate-700">Certificate Body Paragraphs</label>
                  <div className="flex flex-wrap gap-1">
                    {TEMPLATE_PLACEHOLDERS.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        onClick={() =>
                          setNewService((p) => ({ ...p, body_template: `${p.body_template} ${ph}`.trim() }))
                        }
                        className="rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-blue-700 hover:bg-blue-50"
                      >
                        +{ph}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={newService.body_template}
                  onChange={(e) => setNewService((p) => ({ ...p, body_template: e.target.value }))}
                  className="w-full rounded-lg border bg-white px-3 py-2 text-xs leading-relaxed"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingNew(false)}
                className="rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingBusy}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creatingBusy ? "Creating..." : "Create Service & Template"}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 pr-4">Service / Document</th>
                <th className="py-2.5 px-2 w-28">Template</th>
                <th className="py-2.5 px-2 w-28">Fee (PHP)</th>
                <th className="py-2.5 px-2 w-24">Days</th>
                <th className="py-2.5 pl-2 text-right w-44">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {services.map((svc, idx) => (
                <tr key={svc.id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-foreground">{svc.name}</p>
                    <p className="text-xs text-muted-foreground line-clamp-1">{svc.description}</p>
                  </td>
                  <td className="py-3 px-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        svc.layout_mode === "id_card"
                          ? "bg-indigo-100 text-indigo-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {svc.layout_mode === "id_card" ? (
                        <><CreditCard className="h-3 w-3" /> ID Card</>
                      ) : (
                        <><FileText className="h-3 w-3" /> Certificate</>
                      )}
                    </span>
                  </td>
                  <td className="py-3 px-2">
                    <input
                      type="number"
                      min={0}
                      step="1"
                      aria-label={`Fee for ${svc.name}`}
                      value={svc.fee_php}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setServices((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, fee_php: Number.isFinite(val) ? val : 0 } : row))
                        );
                      }}
                      className="w-24 rounded-lg border px-2.5 py-1.5 text-xs font-mono bg-background"
                    />
                  </td>
                  <td className="py-3 px-2">
                    <input
                      type="number"
                      min={1}
                      max={30}
                      aria-label={`Processing days for ${svc.name}`}
                      value={svc.processing_days}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setServices((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, processing_days: Number.isFinite(val) ? val : 1 } : row))
                        );
                      }}
                      className="w-16 rounded-lg border px-2.5 py-1.5 text-xs font-mono bg-background"
                    />
                  </td>
                  <td className="py-3 pl-2 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditingTemplate({ ...svc })}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Pencil className="h-3 w-3" /> Edit Template
                    </button>
                    <button
                      type="button"
                      disabled={savingServiceId === svc.id}
                      onClick={() => handleSaveService(svc)}
                      className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      {savingServiceId === svc.id ? "Saving..." : "Save"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Service Certificate Wording & Layout Editor Modal */}
      {editingTemplate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-service-template-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h3 id="edit-service-template-title" className="text-base font-bold text-slate-900">
                  Edit Template — {editingTemplate.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Customize print layout, heading, Ate Sora requirements, and certificate paragraphs.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close template editor"
                onClick={() => setEditingTemplate(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Print Layout</label>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setEditingTemplate((p) => (p ? { ...p, layout_mode: "certificate" } : p))}
                      className={`rounded-lg py-1.5 text-xs font-bold ${
                        editingTemplate.layout_mode === "certificate" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      Certificate
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTemplate((p) => (p ? { ...p, layout_mode: "id_card" } : p))}
                      className={`rounded-lg py-1.5 text-xs font-bold ${
                        editingTemplate.layout_mode === "id_card" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      Barangay ID Card
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Printable Heading</label>
                  <input
                    type="text"
                    value={editingTemplate.title_override}
                    onChange={(e) =>
                      setEditingTemplate((p) => (p ? { ...p, title_override: e.target.value } : p))
                    }
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service Description</label>
                <input
                  type="text"
                  value={editingTemplate.description}
                  onChange={(e) =>
                    setEditingTemplate((p) => (p ? { ...p, description: e.target.value } : p))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Required Documents (Comma-separated · Synced to Ate Sora Form)
                </label>
                <input
                  type="text"
                  value={editingTemplate.requirements}
                  onChange={(e) =>
                    setEditingTemplate((p) => (p ? { ...p, requirements: e.target.value } : p))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-semibold text-slate-700">Certificate Body Wording</label>
                  <div className="flex flex-wrap items-center gap-1">
                    {TEMPLATE_PLACEHOLDERS.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        onClick={() =>
                          setEditingTemplate((p) =>
                            p ? { ...p, body_template: `${p.body_template} ${ph}`.trim() } : p
                          )
                        }
                        className="rounded border border-blue-200 bg-blue-50/70 px-1.5 py-0.5 text-[10px] font-mono text-blue-700 hover:bg-blue-100"
                      >
                        +{ph}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTemplate((p) => {
                          if (!p) return p;
                          const def = getDefaultTemplateForService(p.name);
                          return {
                            ...p,
                            layout_mode: def.layout_mode,
                            title_override: def.title_override || p.name.toUpperCase(),
                            body_template: def.body_template,
                          };
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-2.5 w-2.5" /> Reset Default
                    </button>
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={editingTemplate.body_template}
                  onChange={(e) =>
                    setEditingTemplate((p) => (p ? { ...p, body_template: e.target.value } : p))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-xs leading-relaxed"
                />
              </div>

              {/* Sample Live Paragraph Preview */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Live Sample Preview ({editingTemplate.layout_mode === "id_card" ? "Barangay ID Card" : "Certificate"})
                </p>
                <p className="text-xs font-extrabold uppercase" style={{ color: settings.primary_color }}>
                  {editingTemplate.title_override || editingTemplate.name.toUpperCase()}
                </p>
                <div className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                  {interpolateTemplateBody(editingTemplate.body_template, {
                    resident_name: "JUAN DELA CRUZ",
                    civil_status: "single",
                    address: `Blk 4 Lot 7, Mabini St., Purok 3, ${settings.barangay_name}`,
                    purpose: "Local Employment",
                    date_issued: "December 9, 2026",
                    barangay_name: settings.barangay_name,
                    city_municipality: settings.city_municipality,
                    business_name: "DELA CRUZ SARI-SARI STORE",
                    business_nature: "Retail Store",
                    years_residing: "more than 5 years",
                  }).map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="rounded-lg border bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingServiceId === editingTemplate.id}
                onClick={() => void handleSaveService(editingTemplate)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {savingServiceId === editingTemplate.id ? "Saving..." : "Save Service Template"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Assistant Settings */}
      <div className="border rounded-2xl bg-card p-6 space-y-4 shadow-sm">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> AI Assistant Configuration
        </h2>
        <p className="text-xs text-muted-foreground">Configure automatic resident chat responses and live catalog syncing.</p>
        <div className="flex items-center justify-between border-t pt-4">
          <div>
            <p className="text-sm font-semibold">Enable 24/7 Resident AI Chatbot (Ate Sora)</p>
            <p className="text-xs text-muted-foreground">Allows residents to ask about all barangay services, requirements, and ordinances automatically.</p>
          </div>
          <input
            type="checkbox"
            checked={settings.ai_chatbot_enabled}
            onChange={(e) => setSettings((s) => ({ ...s, ai_chatbot_enabled: e.target.checked }))}
            className="h-5 w-5 accent-primary cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
