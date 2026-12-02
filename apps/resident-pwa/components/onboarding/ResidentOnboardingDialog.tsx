"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Home, ShieldCheck, X } from "lucide-react";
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
  const [relationshipToHead, setRelationshipToHead] = useState("Household Head");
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
        <section className="pointer-events-auto relative z-[101] my-auto max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-white p-5 pb-safe shadow-2xl touch-pan-y" onClick={(event) => event.stopPropagation()}>
          <header className="flex items-start justify-between gap-3 pb-4">
            <div className="flex items-start gap-3">
              <div className="rounded-2xl bg-blue-100 p-3 text-blue-700">
                <Home className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 id="onboarding-title" className="text-lg font-bold text-slate-900 leading-tight">
                  Complete your resident profile
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Your account is approved. These details help the Barangay maintain household records and identify eligible programs.
                </p>
              </div>
            </div>
            <button 
              type="button" 
              onClick={closeProfile} 
              disabled={saving} 
              aria-label="Complete later" 
              className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          <form onSubmit={submitProfile} className="mt-5 space-y-5">
            <div className="space-y-4">
              <div className="space-y-4">
                <label className="block">
                  <span className="block text-sm font-semibold text-slate-700 mb-2">
                    Household connection
                  </span>
                  <select 
                    name="householdMode" 
                    value={householdMode} 
                    onChange={event => { 
                      const mode = event.target.value as "create" | "join"; 
                      setHouseholdMode(mode); 
                      setRelationshipToHead(mode === "create" ? "Household Head" : "Household Member"); 
                      if (mode === "create") setHouseholdNumber(""); 
                    }} 
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  >
                    <option value="create">Create my household</option>
                    <option value="join">Join my existing household</option>
                  </select>
                </label>
                
                <label className="block">
                  <span className="block text-sm font-semibold text-slate-700 mb-2">
                    Household number / code
                  </span>
                  <input 
                    name="householdNumber" 
                    value={householdNumber} 
                    onChange={event => setHouseholdNumber(event.target.value)} 
                    required={householdMode === "join"} 
                    placeholder={householdMode === "join" ? "Ask your household head or Barangay staff" : "Leave blank to generate automatically"} 
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none" 
                  />
                </label>
              </div>
              {householdMode === "create" && (
                <div className="space-y-4">
                  <label className="block">
                    <span className="block text-sm font-semibold text-slate-700 mb-2">
                      Household size
                    </span>
                    <input 
                      name="householdSize" 
                      type="number" 
                      min="1" 
                      defaultValue="1" 
                      required 
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none" 
                    />
                  </label>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <label className="block">
                      <span className="block text-sm font-semibold text-slate-700 mb-2">
                        Monthly income (₱)
                      </span>
                      <input 
                        name="monthlyIncome" 
                        type="number" 
                        min="0" 
                        placeholder="Optional" 
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none" 
                      />
                    </label>
                    
                    <label className="block">
                      <span className="block text-sm font-semibold text-slate-700 mb-2">
                        Housing
                      </span>
                      <select 
                        name="housingType" 
                        defaultValue="Owned" 
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                      >
                        <option>Owned</option>
                        <option>Rented</option>
                        <option>Informal Settler</option>
                        <option>Other</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}
              <label className="block">
                <span className="block text-sm font-semibold text-slate-700 mb-2">
                  Relationship to household head
                </span>
                <input 
                  name="relationshipToHead" 
                  value={relationshipToHead} 
                  onChange={event => setRelationshipToHead(event.target.value)} 
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none" 
                />
              </label>
              
              <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <legend className="px-2 text-sm font-semibold text-slate-700 mb-3">
                  Program eligibility (you may update this later)
                </legend>
                <div className="space-y-3">
                  {[
                    ["seniorStatus", "Senior citizen"], 
                    ["pwdStatus", "Person with disability (PWD)"], 
                    ["fourPsStatus", "4Ps beneficiary"]
                  ].map(([name, label]) => (
                    <label key={name} className="flex items-center gap-3 cursor-pointer">
                      <input 
                        name={name} 
                        type="checkbox" 
                        className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-100 focus:ring-offset-0 transition-colors" 
                      />
                      <span className="text-sm text-slate-700">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            {error && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4">
                <p className="text-sm font-medium text-red-800">{error}</p>
              </div>
            )}
            
            <footer className="pt-5 border-t border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-slate-500">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <p className="text-xs">Stored under your resident record.</p>
              </div>
              
              <div className="flex items-center gap-3">
                <button 
                  type="button" 
                  onClick={closeProfile} 
                  disabled={saving} 
                  className="flex-1 min-h-[48px] rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Complete later
                </button>
                <button 
                  type="submit" 
                  disabled={saving} 
                  className="flex-1 min-h-[48px] rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700 transition-colors disabled:opacity-70 disabled:cursor-wait shadow-sm"
                >
                  {saving ? "Saving…" : "Save profile"}
                </button>
              </div>
            </footer>
          </form>
        </section>
      </div>
    </div>,
    document.body
  );
}
