-- SEC-001: secure application identity tables without changing Auth or resident data.
-- The registration/profile flows use the server-side service role. Browser users
-- require their own user record and authenticated role-name joins; administration
-- may access other user records only according to existing database RBAC.
-- Requires the existing, owner-controlled has_module_permission(text,text) helper.
BEGIN;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

-- No public/anonymous access is required for either application identity table.
REVOKE ALL ON TABLE public.users, public.roles FROM PUBLIC, anon;
-- Remove bypass-like table privileges and narrow user writes to approved fields.
REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.users FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.roles FROM authenticated;
GRANT SELECT, DELETE ON TABLE public.users TO authenticated;
GRANT UPDATE (name, role_id, updated_at) ON public.users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users, public.roles TO service_role;

DROP POLICY IF EXISTS "User identity read" ON public.users;
CREATE POLICY "User identity read" ON public.users FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) OR (SELECT public.has_module_permission('administration', 'view')));

DROP POLICY IF EXISTS "User identity administration update" ON public.users;
CREATE POLICY "User identity administration update" ON public.users FOR UPDATE TO authenticated
USING ((SELECT public.has_module_permission('administration', 'edit')))
WITH CHECK ((SELECT public.has_module_permission('administration', 'edit')));

DROP POLICY IF EXISTS "User identity administration delete" ON public.users;
CREATE POLICY "User identity administration delete" ON public.users FOR DELETE TO authenticated
USING ((SELECT public.has_module_permission('administration', 'delete')));

-- Role labels contain no resident personal information. Keep authenticated
-- joins working; use actual database permissions for catalog changes.
DROP POLICY IF EXISTS "Authenticated role catalog read" ON public.roles;
CREATE POLICY "Authenticated role catalog read" ON public.roles FOR SELECT TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "Role catalog administration insert" ON public.roles;
CREATE POLICY "Role catalog administration insert" ON public.roles FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_module_permission('administration', 'create')));

DROP POLICY IF EXISTS "Role catalog administration update" ON public.roles;
CREATE POLICY "Role catalog administration update" ON public.roles FOR UPDATE TO authenticated
USING ((SELECT public.has_module_permission('administration', 'edit')))
WITH CHECK ((SELECT public.has_module_permission('administration', 'edit')));

DROP POLICY IF EXISTS "Role catalog administration delete" ON public.roles;
CREATE POLICY "Role catalog administration delete" ON public.roles FOR DELETE TO authenticated
USING ((SELECT public.has_module_permission('administration', 'delete')));

COMMIT;
