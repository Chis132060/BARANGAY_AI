import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { checkUserPermission } from "../rbac-actions";
import { fetchAuditLogs } from "../actions";
import { AuditTable } from "./components/AuditTable";

export const metadata = {
  title: "Security Audit Logs",
  description: "Chronological administrative action security logs.",
};

export default async function AuditPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canView"))) {
    redirect("/dashboard");
  }
  const logs = await fetchAuditLogs();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Security Audit Logs</h1>
          <p className="text-sm text-muted-foreground mt-1">Chronological record of administrative operations and database updates.</p>
        </div>
      </div>

      <AuditTable logs={logs} />
    </div>
  );
}
