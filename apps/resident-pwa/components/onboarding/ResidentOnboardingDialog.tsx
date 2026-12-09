"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Home, ShieldCheck, X, Users, Sparkles, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { completeResidentOnboarding } from "@/app/(app)/onboarding/actions";

export function ResidentOnboardingDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const savingRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [householdMode, setHouseholdMode] = useState<"create" | "join">("create");
  const [householdNumber, setHouseholdNumber] = useState("");
  const [householdSize, setHouseholdSize] = useState(1);
  const [relationshipToHead, setRelationshipToHead] = useState("Household Head");
  const [eligibility, setEligibility] = useState({
    seniorStatus: false,
    pwdStatus: false,
    fourPsStatus: false,
  });
  const [error, setError] = useState<string | null>(null);

  const closeProfile = () => {
    if (savingRef.current) return;
    setError(null);
    setOpen(false);
  };

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const formData = new FormData(event.currentTarget);
    const housingValue = String(formData.get("housingType") || "Owned");
    const housingType = ["Owned", "Rented", "Informal Settler", "Other"].includes(housingValue)
      ? housingValue as "Owned" | "Rented" | "Informal Settler" | "Other"
      : "Owned";

    try {
      await completeResidentOnboarding({
        householdNumber: String(formData.get("householdNumber") || ""),
        joinExistingHousehold: formData.get("householdMode") === "join",
        householdSize: Math.max(1, Number(formData.get("householdSize")) || 1),
        monthlyIncome: Math.max(0, Number(formData.get("monthlyIncome")) || 0),
        housingType,
        relationshipToHead: String(formData.get("relationshipToHead") || (householdMode === "create" ? "Household Head" : "Household Member")),
        seniorStatus: formData.has("seniorStatus"),
        pwdStatus: formData.has("pwdStatus"),
        fourPsStatus: formData.has("fourPsStatus"),
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not save your household information.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let active = true;
    async function checkOnboarding() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: resident } = await supabase.from("residents")
          .select("id, verification_status, household_onboarding_completed")
          .eq("user_id", user.id).maybeSingle();
        let savedHouseholdCode = String(user.user_metadata?.household_code || "");
        if (!savedHouseholdCode && resident?.id) {
          const { data: membership } = await supabase.from("household_members").select("household_id").eq("resident_id", resident.id).maybeSingle();
          if (membership?.household_id) {
            const { data: household } = await supabase.from("households").select("household_number").eq("id", membership.household_id).maybeSingle();
            savedHouseholdCode = household?.household_number || "";
          }
        }
        if (savedHouseholdCode) {
          setHouseholdMode("join");
          setHouseholdNumber(savedHouseholdCode);
          setRelationshipToHead("Household Member");
        }
        if (active && resident?.verification_status === "Verified" && !resident.household_onboarding_completed) {
          setOpen(true);
        }
      } catch (err) {
        console.error("Unable to check resident onboarding:", err);
        if (active) setError("Unable to check your resident profile. Please refresh the page.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void checkOnboarding();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  if (!mounted || loading || !open) return null;

  return createPortal(
    <div
      aria-labelledby="onboarding-title"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex h-[100dvh] items-center justify-center overflow-hidden bg-slate-950/50 p-4 text-left backdrop-blur-sm"
      onClick={(event) => { if (event.target === event.currentTarget) closeProfile(); }}
    >
      <div className="pointer-events-none flex h-full w-full items-center justify-center overflow-y-auto overscroll-contain touch-pan-y">
        <section className="pointer-events-auto relative z-[101] my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200" onClick={(event) => event.stopPropagation()}>
          {/* Cohesive Royal Blue → Indigo Header */}
          <header className="relative bg-gradient-to-r from-blue-600 to-indigo-700 px-5 py-3.5 text-white shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-xs">
                  <Home className="h-5 w-5 text-white" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
                    Account Approved
                  </span>
                  <h2 id="onboarding-title" className="mt-1 text-base font-extrabold leading-tight text-white">
                    Complete your resident profile
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={closeProfile}
                disabled={saving}
                aria-label="Complete later"
                className="relative z-10 flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-blue-100/95">
              Quickly set up your household details so the Barangay can match eligible programs and services.
            </p>
          </header>

          <form onSubmit={submitProfile} className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-3.5 touch-pan-y">
            <input type="hidden" name="householdMode" value={householdMode} />
            <div className="space-y-3">
              {/* Segmented Pill Toggle for Household Connection */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Household Setup
                </p>
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setHouseholdMode("create");
                      setRelationshipToHead("Household Head");
                      setHouseholdNumber("");
                    }}
                    className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                      householdMode === "create"
                        ? "bg-white text-blue-700 shadow-xs ring-1 ring-blue-100"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Home className="h-3.5 w-3.5" />
                    Create Household
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHouseholdMode("join");
                      setRelationshipToHead("Household Member");
                    }}
                    className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                      householdMode === "join"
                        ? "bg-white text-blue-700 shadow-xs ring-1 ring-blue-100"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Join Existing
                  </button>
                </div>
              </div>

              {/* Household Number / Code */}
              <label className="block">
                <span className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Household code</span>
                  <span className="text-[11px] font-medium text-slate-400">
                    {householdMode === "join" ? "Required" : "Optional · auto-generated"}
                  </span>
                </span>
                <input
                  name="householdNumber"
                  value={householdNumber}
                  onChange={(event) => setHouseholdNumber(event.target.value)}
                  required={householdMode === "join"}
                  placeholder={householdMode === "join" ? "Enter household code from your head" : "Leave blank to auto-generate"}
                  className="mt-1 min-h-11 w-full touch-manipulation rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
              </label>

              {/* Household Size + Housing paired evenly (no orphan column!) */}
              {householdMode === "create" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onboarding-hh-size" className="block text-xs font-semibold text-slate-700">
                      Household size
                    </label>
                    <div className="mt-1 flex min-h-11 items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60">
                      <button
                        type="button"
                        aria-label="Decrease household size"
                        onClick={() => setHouseholdSize((n) => Math.max(1, n - 1))}
                        className="flex h-11 w-10 items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200 font-bold text-base"
                      >
                        −
                      </button>
                      <input
                        id="onboarding-hh-size"
                        name="householdSize"
                        type="number"
                        min={1}
                        max={30}
                        value={householdSize}
                        onChange={(e) => setHouseholdSize(Math.max(1, Number(e.target.value) || 1))}
                        required
                        className="w-full bg-transparent text-center text-sm font-bold text-slate-900 outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase household size"
                        onClick={() => setHouseholdSize((n) => Math.min(30, n + 1))}
                        className="flex h-11 w-10 items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200 font-bold text-base"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <label className="block text-xs font-semibold text-slate-700">
                    Housing type
                    <select
                      name="housingType"
                      defaultValue="Owned"
                      className="mt-1 min-h-11 w-full touch-manipulation rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                    >
                      <option>Owned</option>
                      <option>Rented</option>
                      <option>Informal Settler</option>
                      <option>Other</option>
                    </select>
                  </label>
                </div>
              )}

              {/* Relationship + Optional Income */}
              <div className={`grid gap-3 ${householdMode === "create" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                <label className="block text-xs font-semibold text-slate-700">
                  Your role in household
                  <input
                    name="relationshipToHead"
                    value={relationshipToHead}
                    onChange={(event) => setRelationshipToHead(event.target.value)}
                    className="mt-1 min-h-11 w-full touch-manipulation rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                  />
                </label>

                {householdMode === "create" && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Monthly income (₱)
                    <input
                      name="monthlyIncome"
                      type="number"
                      min={0}
                      placeholder="Optional"
                      className="mt-1 min-h-11 w-full touch-manipulation rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                )}
              </div>

              {/* Clean Tappable Chips for Program Eligibility (replaces broken legend border box) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                    Program eligibility
                  </span>
                  <span className="text-[11px] text-slate-500">Optional</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      ["seniorStatus", "Senior citizen", "Age 60+ barangay & OSCA support"],
                      ["pwdStatus", "Person with disability (PWD)", "PWD ID & medical assistance"],
                      ["fourPsStatus", "4Ps beneficiary", "Pantawid Pamilyang Pilipino Program"],
                    ] as const
                  ).map(([name, label, sub]) => {
                    const checked = eligibility[name];
                    return (
                      <label
                        key={name}
                        className={`flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-1.5 transition-all ${
                          checked
                            ? "border-blue-500 bg-blue-50/80 text-blue-900 shadow-2xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <input
                          name={name}
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEligibility((prev) => ({ ...prev, [name]: e.target.checked }))
                          }
                          className="sr-only"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-tight">{label}</p>
                          <p className="text-[11px] text-slate-500 leading-tight mt-0.5">{sub}</p>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            checked
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {error}
              </p>
            )}

            <footer className="mt-4 border-t border-slate-100 pt-3 space-y-2">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={closeProfile}
                  disabled={saving}
                  className="flex min-h-11 flex-1 touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Skip for now
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex min-h-11 flex-[1.4] touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-wait disabled:opacity-70"
                >
                  {saving ? "Saving…" : "Save profile"}
                </button>
              </div>
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                Stored privately under your verified resident record.
              </p>
            </footer>
          </form>
        </section>
      </div>
    </div>,
    document.body
  );
}
