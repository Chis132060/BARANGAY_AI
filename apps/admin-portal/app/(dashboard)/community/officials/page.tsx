import {
  createOfficial,
  deleteOfficial,
  fetchOfficials,
  saveGovernanceHeaderName,
  updateOfficial,
} from "../actions";
import { fetchResidents } from "../../residents/actions";
import { readTemplateSettings } from "@/lib/template-settings";
import { DEFAULT_TEMPLATE_SETTINGS } from "@/lib/template-settings-schema";
import { OfficialsTable } from "./components/OfficialsTable";
import { OfficialCreateForm } from "./components/OfficialCreateForm";
import { OfficialsOrgTree } from "./components/OfficialsOrgTree";

export const metadata = {
  title: "Barangay Officials",
  description: "Organizational governance tree and active Barangay Officials directory.",
};

export default async function OfficialsPage() {
  let officials: Awaited<ReturnType<typeof fetchOfficials>> = [];
  let residents: Awaited<ReturnType<typeof fetchResidents>> = [];
  let captainName = DEFAULT_TEMPLATE_SETTINGS.captain_name;
  let secretaryName = DEFAULT_TEMPLATE_SETTINGS.secretary_name;
  let error = "";

  try {
    const [offList, resList, tplSettings] = await Promise.all([
      fetchOfficials(),
      fetchResidents(),
      readTemplateSettings().catch(() => DEFAULT_TEMPLATE_SETTINGS),
    ]);
    officials = offList;
    residents = resList;
    captainName = tplSettings.captain_name;
    secretaryName = tplSettings.secretary_name;
  } catch (err: any) {
    error = err.message || "Unable to load Barangay officials.";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Barangay Officials</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Organizational structure, Punong Barangay leadership, and active governance terms.
          </p>
        </div>
        <OfficialCreateForm
          residents={residents}
          officials={officials}
          onCreate={async (input) => { "use server"; return createOfficial(input); }}
        />
      </div>

      {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{error}</div>}

      <OfficialsOrgTree
        officials={officials}
        residents={residents}
        captainName={captainName}
        secretaryName={secretaryName}
        onSaveSignatory={async (input) => { "use server"; return saveGovernanceHeaderName(input); }}
        onCreateOfficial={async (input) => { "use server"; return createOfficial(input); }}
        onUpdateOfficial={async (id, input) => { "use server"; return updateOfficial(id, input); }}
      />

      <OfficialsTable
        officials={officials}
        residents={residents}
        onUpdate={async (id, input) => { "use server"; return updateOfficial(id, input); }}
        onDelete={async (id) => { "use server"; return deleteOfficial(id); }}
      />
    </div>
  );
}
