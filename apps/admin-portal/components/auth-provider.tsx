"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { type Session, type User } from "@supabase/supabase-js";
import { fetchUserPermissions, type PermissionSet, clearPermissionCache } from "@/lib/permissions";

interface AuthContextType {
  user: User | null;
  role: string | null;
  roleId: string | null;
  permissions: Record<string, PermissionSet>;
  loading: boolean;
  hasPermission: (module: string, action: keyof PermissionSet) => boolean;
  refreshPermissions: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  roleId: null,
  permissions: {},
  loading: true,
  hasPermission: () => false,
  refreshPermissions: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<Record<string, PermissionSet>>({});
  const [loading, setLoading] = useState(true);
  const supabase = useMemo(() => createClient(), []);
  const generation = useRef(0);
  const currentRole = useRef<string | null>(null);

  const refreshPermissions = useCallback(async () => {
    const rid = currentRole.current;
    if (!rid) return;
    const version = generation.current;
    clearPermissionCache();
    try {
      const next = await fetchUserPermissions(rid);
      if (version === generation.current && currentRole.current === rid) setPermissions(next);
    } catch {
      if (version === generation.current) setPermissions({});
    }
  }, []);

  useEffect(() => {
    let active = true;
    let pending: ReturnType<typeof setTimeout> | undefined;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session: Session | null) => {
        if (!active) return;
        const version = ++generation.current;
        if (pending !== undefined) clearTimeout(pending);
        currentRole.current = null;
        setUser(session?.user ?? null);
        setRole(null);
        setRoleId(null);
        setPermissions({});
        clearPermissionCache();
        setLoading(Boolean(session));
        if (!session) return;

        // INITIAL_SESSION supplies the initial state; no redundant getSession.
        // Defer all Supabase calls outside its auth notification lock.
        pending = setTimeout(async () => {
          const isCurrent = () => active && generation.current === version;
          try {
            const { data: profile, error } = await supabase.from("users")
              .select("role_id, role:roles(name)").eq("id", session.user.id).single();
            if (error) throw error;
            if (!isCurrent() || !profile?.role_id) return;
            const relation = Array.isArray(profile.role) ? profile.role[0] : profile.role;
            const name = relation?.name;
            if (typeof name !== "string" || !name) return;
            const next = await fetchUserPermissions(profile.role_id);
            if (!isCurrent()) return;
            currentRole.current = profile.role_id;
            setRoleId(profile.role_id);
            setRole(name);
            setPermissions(next);
          } catch (err) {
            if (isCurrent()) console.error("Error loading admin profile:", err);
          } finally {
            if (isCurrent()) setLoading(false);
          }
        }, 0);
      }
    );
    return () => {
      active = false;
      ++generation.current;
      if (pending !== undefined) clearTimeout(pending);
      subscription.unsubscribe();
    };
  }, [supabase]);

  function hasPermission(module: string, action: keyof PermissionSet): boolean {
    if (!role) return false;
    return permissions["*"]?.[action] === true || permissions[module]?.[action] === true;
  }

  async function signOut() {
    clearPermissionCache();
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  return (
    <AuthContext.Provider value={{ user, role, roleId, permissions, loading, hasPermission, refreshPermissions, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
