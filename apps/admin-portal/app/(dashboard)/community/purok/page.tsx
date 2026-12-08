"use client";

import { useEffect, useState } from "react";
import { Building2, Plus, MapPin, Users, Home, Edit2, RefreshCw, Trash2 } from "lucide-react";
import { fetchPurokStats, savePurok, deletePurok, PurokStats } from "../actions";
import { fetchResidents, type ResidentListItem } from "../../residents/actions";

export default function PurokPage() {
  const [puroks, setPuroks] = useState<PurokStats[]>([]);
  const [residents, setResidents] = useState<ResidentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [current, setCurrent] = useState<{ id?: string; name: string; leaderId: string }>({ name: "", leaderId: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [data, residentList] = await Promise.all([fetchPurokStats(), fetchResidents().catch(() => [] as ResidentListItem[])]);
      setPuroks(data);
      setResidents(residentList);
    } catch (err: any) {
      setLoadError(err?.message || "Unable to load purok data.");
      setPuroks([]);
    } finally {
      setLoading(false);
    }
  }

  const handleSave = async () => {
    if (!current.name) return alert("Purok name is required.");
    setSaving(true);
    try {
      const leader = residents.find((r) => r.id === current.leaderId);
      const leaderName = leader ? `${leader.first_name} ${leader.last_name}` : null;
      await savePurok(current.id || null, current.name, current.leaderId || null, leaderName);
      setIsOpen(false);
      load();
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: PurokStats) => {
    if (!window.confirm(`Delete ${p.name}? This cannot be undone.`)) return;
    try {
      await deletePurok(p.purok_id);
      load();
    } catch (err: any) {
      alert("Error: " + err.message);
    }
  };

  const openNew = () => {
    setCurrent({ name: "", leaderId: "" });
    setIsOpen(true);
  };

  const openEdit = (p: PurokStats) => {
    setCurrent({ id: p.purok_id, name: p.name, leaderId: p.leader_id || "" });
    setIsOpen(true);
  };

  const totalResidents = puroks.reduce((s, p) => s + p.resident_count, 0);
  const totalHouseholds = puroks.reduce((s, p) => s + p.household_count, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Purok Management</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Territorial purok assignments, leaders, and live demographic counts from the database.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="p-2 rounded-lg border bg-card hover:bg-muted transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-primary" : "text-muted-foreground"}`} />
          </button>
          <button
            onClick={openNew}
            className="flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg text-sm shadow-xs hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" /> Add Purok
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      {!loading && puroks.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          <div className="border rounded-xl bg-card p-4 text-center shadow-xs">
            <p className="text-xs text-muted-foreground font-medium">Total Puroks</p>
            <p className="text-3xl font-extrabold text-primary mt-1">{puroks.length}</p>
          </div>
          <div className="border rounded-xl bg-card p-4 text-center shadow-xs">
            <p className="text-xs text-muted-foreground font-medium">Total Households</p>
            <p className="text-3xl font-extrabold text-blue-600 mt-1">{totalHouseholds.toLocaleString()}</p>
          </div>
          <div className="border rounded-xl bg-card p-4 text-center shadow-xs">
            <p className="text-xs text-muted-foreground font-medium">Total Residents</p>
            <p className="text-3xl font-extrabold text-emerald-600 mt-1">{totalResidents.toLocaleString()}</p>
          </div>
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {loadError}
        </div>
      )}

      {/* Purok Clean Sorted Table View */}
      {loading ? (
        <div className="p-12 text-center text-muted-foreground">Loading purok data...</div>
      ) : puroks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-muted p-12 text-center">
          <Building2 className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="font-semibold text-muted-foreground">No puroks configured yet.</p>
          <p className="text-xs text-muted-foreground mt-1">
            Create puroks here to enable mapping via the Phase 1 migration.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-6 py-3.5">Purok</th>
                  <th className="px-6 py-3.5">Purok President</th>
                  <th className="px-6 py-3.5">Households</th>
                  <th className="px-6 py-3.5">Residents</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[...puroks]
                  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
                  .map((purok) => (
                    <tr key={purok.purok_id} className="transition-colors hover:bg-muted/20">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2.5 font-bold text-foreground">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <MapPin className="h-4 w-4" />
                          </span>
                          {purok.name}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-foreground">
                        {purok.leader_name || purok.president_name || (
                          <span className="text-muted-foreground">— Unassigned —</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">
                          <Home className="h-3.5 w-3.5" /> {purok.household_count}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                          <Users className="h-3.5 w-3.5" /> {purok.resident_count}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(purok)}
                            aria-label={`Edit ${purok.name}`}
                            title="Edit"
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            onClick={() => handleDelete(purok)}
                            aria-label={`Delete ${purok.name}`}
                            title="Delete"
                            className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purok-modal-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 border">
            <h3 id="purok-modal-title" className="font-bold text-lg border-b pb-3">
              {current.id ? "Edit Purok" : "Add New Purok"}
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Purok Name</label>
                <input
                  type="text"
                  value={current.name}
                  onChange={(e) => setCurrent({ ...current, name: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="e.g. Purok 4 - Dahlia"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Purok President <span className="font-normal text-gray-400">(Optional)</span>
                </label>
                <select
                  value={current.leaderId}
                  onChange={(e) => setCurrent({ ...current, leaderId: e.target.value })}
                  className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="">— Select verified resident —</option>
                  {residents
                    .filter((r) => r.verification_status === "Verified")
                    .map((r) => (
                      <option key={r.id} value={r.id}>{r.first_name} {r.last_name}</option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button onClick={() => setIsOpen(false)} className="px-4 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-100">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-lg text-sm font-bold bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50"
              >
                {saving ? "Saving..." : current.id ? "Update" : "Create Purok"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
