import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UsersClient } from "./components/UsersClient";
import { fetchSystemUsers, fetchRoles, checkUserPermission } from "../rbac-actions";

export const metadata = { title: "System Users | Admin" };

export default async function UsersAdministrationPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await checkUserPermission(user.id, "administration", "canView"))) {
    redirect("/dashboard");
  }
  let users: any[] = [];
  let roles: any[] = [];
  try {
    [users, roles] = await Promise.all([fetchSystemUsers(), fetchRoles()]);
  } catch {
    users = [];
    roles = [];
  }

  return <UsersClient initialUsers={users} initialRoles={roles} />;
}
