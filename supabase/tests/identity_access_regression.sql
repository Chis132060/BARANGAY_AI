-- Run only against an isolated database after applying the SEC-001 migration:
-- psql -v ON_ERROR_STOP=1 -c "SET app.qa_isolated = 'on'" -f this_file.sql
-- Synthetic identities; all rows and any mutations are rolled back.
BEGIN;
DO $$ BEGIN
 IF current_setting('app.qa_isolated',true) IS DISTINCT FROM 'on' THEN
   RAISE EXCEPTION 'Use an isolated QA database, never production';
 END IF;
END $$;
INSERT INTO public.roles(id,name) VALUES
 ('f0000000-0000-4000-8000-000000000001','QA resident'),
 ('f0000000-0000-4000-8000-000000000002','QA staff'),
 ('f0000000-0000-4000-8000-000000000003','QA delegated reader'),
 ('f0000000-0000-4000-8000-000000000004','QA administrator');
INSERT INTO public.permissions(role_id,module,can_view,can_create,can_edit,can_delete,can_approve) VALUES
 ('f0000000-0000-4000-8000-000000000003','administration',true,false,false,false,false),
 ('f0000000-0000-4000-8000-000000000004','*',true,true,true,true,true);
INSERT INTO auth.users(id,email) VALUES
 ('f1000000-0000-4000-8000-000000000001','qa-resident@example.invalid'),
 ('f1000000-0000-4000-8000-000000000002','qa-other@example.invalid'),
 ('f1000000-0000-4000-8000-000000000003','qa-staff@example.invalid'),
 ('f1000000-0000-4000-8000-000000000004','qa-reader@example.invalid'),
 ('f1000000-0000-4000-8000-000000000005','qa-admin@example.invalid');
INSERT INTO public.users(id,name,email,role_id) VALUES
 ('f1000000-0000-4000-8000-000000000001','QA Resident','qa-resident@example.invalid','f0000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000002','QA Other','qa-other@example.invalid','f0000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000003','QA Staff','qa-staff@example.invalid','f0000000-0000-4000-8000-000000000002'),
 ('f1000000-0000-4000-8000-000000000004','QA Reader','qa-reader@example.invalid','f0000000-0000-4000-8000-000000000003'),
 ('f1000000-0000-4000-8000-000000000005','QA Admin','qa-admin@example.invalid','f0000000-0000-4000-8000-000000000004')
 ON CONFLICT (id) DO UPDATE SET name=excluded.name,email=excluded.email,role_id=excluded.role_id;

SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_table_privilege(current_user,'public.users','SELECT') OR
    has_table_privilege(current_user,'public.users','UPDATE') OR
    has_table_privilege(current_user,'public.roles','INSERT') OR
    has_table_privilege(current_user,'public.roles','TRUNCATE') THEN
    RAISE EXCEPTION 'anon retains identity access';
 END IF;
 BEGIN
   PERFORM email FROM public.users;
   RAISE EXCEPTION 'anon read succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE affected int; BEGIN
 IF (SELECT count(*) FROM public.users WHERE id::text LIKE 'f1000000-%') <> 1 THEN RAISE EXCEPTION 'resident read isolation failed'; END IF;
 IF (SELECT count(*) FROM public.roles WHERE id::text LIKE 'f0000000-%') <> 4 THEN RAISE EXCEPTION 'role label lookup failed'; END IF;
 UPDATE public.users SET role_id='f0000000-0000-4000-8000-000000000004' WHERE id=auth.uid();
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'resident self-escalation succeeded'; END IF;
 UPDATE public.roles SET name='unauthorized' WHERE id='f0000000-0000-4000-8000-000000000001';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'resident role rename succeeded'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000003',true);
DO $$ DECLARE affected int; BEGIN
 IF (SELECT count(*) FROM public.users WHERE id::text LIKE 'f1000000-%') <> 1 THEN RAISE EXCEPTION 'staff without admin permission sees other identities'; END IF;
 DELETE FROM public.users WHERE id='f1000000-0000-4000-8000-000000000002';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'staff delete succeeded'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000004',true);
DO $$ DECLARE affected int; BEGIN
 IF (SELECT count(*) FROM public.users WHERE id::text LIKE 'f1000000-%') <> 5 THEN RAISE EXCEPTION 'delegated read access broken'; END IF;
 UPDATE public.users SET name='unauthorized' WHERE id='f1000000-0000-4000-8000-000000000002';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'read-only delegate wrote user'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000005',true);
DO $$ DECLARE affected int; BEGIN
 IF (SELECT count(*) FROM public.users WHERE id::text LIKE 'f1000000-%') <> 5 THEN RAISE EXCEPTION 'admin read access broken'; END IF;
 UPDATE public.users SET name='QA Updated' WHERE id='f1000000-0000-4000-8000-000000000002';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'admin profile update failed'; END IF;
 BEGIN
   UPDATE public.users SET email='qa-invalid-change@example.invalid' WHERE id='f1000000-0000-4000-8000-000000000002';
   RAISE EXCEPTION 'admin direct email write succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 UPDATE public.roles SET name='QA Staff Updated' WHERE id='f0000000-0000-4000-8000-000000000002';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'admin role update failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.users WHERE id::text LIKE 'f1000000-%') <> 5 THEN RAISE EXCEPTION 'service role read broken'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
