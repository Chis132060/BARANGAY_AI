import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RolesClient } from "./components/RolesClient";
import { fetchRolesWithPermissions, checkUserPermission } from "../rbac-actions";

export const metadata = { title: "Roles & Permissions | Admin" };

export default async function RolesPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canEdit"))) {
    redirect("/dashboard");
  }
  let rolesWithPerms: any[] = [];
  try {
    rolesWithPerms = await fetchRolesWithPermissions();
  } catch {
    rolesWithPerms = [];
  }

  return <RolesClient initialRoles={rolesWithPerms} />;
}
