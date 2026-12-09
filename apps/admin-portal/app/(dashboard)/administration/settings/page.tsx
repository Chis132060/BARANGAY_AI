import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { checkUserPermission } from "../rbac-actions";
import { readTemplateSettings } from "@/lib/template-settings";
import { fetchConfigurableServicesAction } from "./actions";
import { SettingsClient } from "./components/SettingsClient";

export const metadata = { title: "System Settings | Admin" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) {
    redirect("/dashboard");
  }

  const [initialSettings, initialServices] = await Promise.all([
    readTemplateSettings(),
    fetchConfigurableServicesAction().catch(() => []),
  ]);

  return <SettingsClient initialSettings={initialSettings} initialServices={initialServices} />;
}
