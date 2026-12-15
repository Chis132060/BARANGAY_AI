-- SEC-001: secure application identity tables without changing Auth or resident data.
-- The registration/profile flows use the server-side service role. Browser users
-- require their own user record and authenticated role-name joins; administration
-- may access other user records only according to existing database RBAC.
-- Requires the existing, owner-controlled has_module_permission(text,text) helper.
BEGIN;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

-- Only the authenticated actor is inspected; no arbitrary identity lookup.
CREATE OR REPLACE FUNCTION public.is_identity_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS(SELECT 1 FROM public.users u JOIN public.roles r ON r.id=u.role_id
    WHERE u.id=auth.uid() AND r.name='Super Admin');
$$;
REVOKE ALL ON FUNCTION public.is_identity_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_identity_super_admin() TO authenticated, service_role;

-- No public/anonymous access is required for either application identity table.
REVOKE ALL ON TABLE public.users, public.roles, public.permissions FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.permissions FROM authenticated;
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
WITH CHECK ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration', 'create')));

DROP POLICY IF EXISTS "Role catalog administration update" ON public.roles;
CREATE POLICY "Role catalog administration update" ON public.roles FOR UPDATE TO authenticated
USING ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration', 'edit')))
WITH CHECK ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration', 'edit')));

DROP POLICY IF EXISTS "Role catalog administration delete" ON public.roles;
CREATE POLICY "Role catalog administration delete" ON public.roles FOR DELETE TO authenticated
USING ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration', 'delete')));

-- Keep delegated name edits but prevent direct role assignment.
CREATE OR REPLACE FUNCTION public.guard_identity_role_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon','authenticated') AND NEW.role_id IS DISTINCT FROM OLD.role_id
     AND NOT public.is_identity_super_admin() THEN
    RAISE EXCEPTION 'Super Admin required for role assignment' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_identity_role_assignment ON public.users;
CREATE TRIGGER guard_identity_role_assignment BEFORE UPDATE OF role_id ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_identity_role_assignment();
REVOKE ALL ON FUNCTION public.guard_identity_role_assignment() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff can manage permissions" ON public.permissions;
DROP POLICY IF EXISTS "Super Admin manages permissions" ON public.permissions;
CREATE POLICY "Super Admin manages permissions" ON public.permissions FOR ALL TO authenticated
USING ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration','edit')))
WITH CHECK ((SELECT public.is_identity_super_admin()) AND (SELECT public.has_module_permission('administration','edit')));

CREATE OR REPLACE FUNCTION public.replace_role_permissions(
  p_role_id uuid,
  p_permissions jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  entry jsonb;
  actor_role text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT r.name INTO actor_role FROM public.users u
  JOIN public.roles r ON r.id = u.role_id WHERE u.id = auth.uid();
  IF actor_role IS DISTINCT FROM 'Super Admin' OR NOT public.has_module_permission('administration','edit') THEN
    RAISE EXCEPTION 'Administrator privileges required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.roles WHERE id = p_role_id) THEN
    RAISE EXCEPTION 'Role not found';
  END IF;
  IF jsonb_typeof(p_permissions) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_permissions) > 100 THEN
    RAISE EXCEPTION 'Invalid permissions';
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_permissions) LOOP
    IF jsonb_typeof(entry) <> 'object'
       OR jsonb_typeof(entry->'module') <> 'string'
       OR length(trim(entry->>'module')) = 0
       OR EXISTS (SELECT 1 FROM unnest(ARRAY['can_view','can_create','can_edit','can_delete','can_approve']) AS k
          WHERE jsonb_typeof(entry->k) IS DISTINCT FROM 'boolean') THEN
      RAISE EXCEPTION 'Invalid permission entry';
    END IF;
  END LOOP;
  DELETE FROM public.permissions WHERE role_id = p_role_id;
  INSERT INTO public.permissions(role_id,module,can_view,can_create,can_edit,can_delete,can_approve)
  SELECT p_role_id, x.module, x.can_view, x.can_create, x.can_edit, x.can_delete, x.can_approve
  FROM jsonb_to_recordset(p_permissions) AS x(module text, can_view boolean,
    can_create boolean, can_edit boolean, can_delete boolean, can_approve boolean);
END;
$$;
REVOKE ALL ON FUNCTION public.replace_role_permissions(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_role_permissions(uuid,jsonb) TO authenticated;

COMMIT;
