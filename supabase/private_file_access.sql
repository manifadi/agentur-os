-- Existing paths and records are retained. Apply after the application supports signed URLs.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.vela_url_decode(v text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE result bytea:=''::bytea; i int:=1; ch text;
BEGIN
 WHILE i<=length(v) LOOP
  ch:=substr(v,i,1);
  IF ch='%' AND substr(v,i+1,2) ~ '^[0-9A-Fa-f]{2}$' THEN result:=result||decode(substr(v,i+1,2),'hex'); i:=i+3;
  ELSE result:=result||convert_to(ch,'UTF8'); i:=i+1; END IF;
 END LOOP;
 RETURN convert_from(result,'UTF8');
EXCEPTION WHEN OTHERS THEN RETURN v;
END $$;
CREATE OR REPLACE FUNCTION public.vela_file_refs(doc jsonb) RETURNS TABLE(bucket text,path text) LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT DISTINCT m[1],public.vela_url_decode(split_part(m[2],'?',1))
 FROM jsonb_path_query(doc,'$.** ? (@.type() == "string")') j(v)
 CROSS JOIN LATERAL regexp_match(j.v #>> '{}','^https://lkyqohkdxmchrjicvurn[.]supabase[.]co/storage/v1/object/(?:public|sign|authenticated)/(documents|feedback)/(.+)$') m
$$;
CREATE OR REPLACE FUNCTION public.vela_has_file(doc jsonb,b text,p text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT EXISTS(SELECT FROM public.vela_file_refs(doc) r WHERE r.bucket=b AND r.path=p)
$$;
CREATE OR REPLACE FUNCTION public.vela_file_allowed(b text,p text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE org uuid:=public.get_my_organization_id(); uid uuid:=auth.uid();
BEGIN
 IF org IS NULL OR uid IS NULL OR b NOT IN ('documents','feedback','invoices') THEN RETURN false; END IF;
 IF b='invoices' THEN RETURN split_part(p,'/',1)=org::text AND EXISTS(SELECT FROM public.project_invoices i WHERE i.organization_id=org AND p=org::text||'/'||i.id::text||'.pdf'); END IF;
 -- A newly uploaded attachment is readable by its uploader before being attached.
 IF split_part(p,'/',1)=org::text AND EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id=b AND o.name=p AND o.owner_id=uid::text) THEN RETURN true; END IF;
 IF b='feedback' THEN RETURN EXISTS(SELECT FROM public.user_feedback f WHERE f.organization_id=org AND (f.employee_id IN (SELECT id FROM public.employees WHERE user_id=uid AND organization_id=org) OR public.is_super_admin()) AND public.vela_has_file(to_jsonb(f),b,p)); END IF;
 RETURN EXISTS(SELECT FROM public.projects r WHERE r.organization_id=org AND public.vela_has_file(to_jsonb(r),b,p))
 OR EXISTS(SELECT FROM public.project_logs r WHERE r.organization_id=org AND (r.is_public IS TRUE OR r.employee_id IN (SELECT id FROM public.employees WHERE user_id=uid AND organization_id=org)) AND public.vela_has_file(to_jsonb(r),b,p))
 OR EXISTS(SELECT FROM public.todos r WHERE r.organization_id=org AND public.vela_has_file(to_jsonb(r),b,p))
 OR EXISTS(SELECT FROM public.agency_settings r WHERE r.organization_id=org AND public.vela_has_file(to_jsonb(r),b,p))
 OR EXISTS(SELECT FROM public.client_logs r WHERE r.organization_id=org AND public.vela_has_file(to_jsonb(r),b,p))
 OR EXISTS(SELECT FROM public.clients r WHERE r.organization_id=org AND public.vela_has_file(to_jsonb(r),b,p));
END $$;
REVOKE ALL ON FUNCTION public.vela_file_allowed(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vela_file_allowed(text,text) TO authenticated;
-- Prevent inserting a guessed URL into one's own visible row to obtain file access.
CREATE OR REPLACE FUNCTION public.vela_guard_file_refs() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
 IF auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF public.is_super_admin() AND current_setting('vela.restoring_org',true)=NEW.organization_id::text THEN RETURN NEW; END IF;
 FOR r IN SELECT * FROM public.vela_file_refs(to_jsonb(NEW)) LOOP
  IF NOT public.vela_file_allowed(r.bucket,r.path) THEN RAISE EXCEPTION 'Dateiverweis ist für dieses Konto nicht verfügbar.'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['projects','project_logs','todos','agency_settings','client_logs','clients','user_feedback'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS vela_guard_file_refs ON public.%I',tab);
  EXECUTE format('CREATE TRIGGER vela_guard_file_refs BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.vela_guard_file_refs()',tab);
 END LOOP;
END $$;
-- Restrictive policies apply even while old permissive policies still exist.
DROP POLICY IF EXISTS vela_file_read_gate ON storage.objects;
CREATE POLICY vela_file_read_gate ON storage.objects AS RESTRICTIVE FOR SELECT TO public USING (
 bucket_id NOT IN ('documents','feedback','invoices') OR (auth.uid() IS NOT NULL AND public.vela_file_allowed(bucket_id,name))
);
DROP POLICY IF EXISTS vela_file_insert_gate ON storage.objects;
CREATE POLICY vela_file_insert_gate ON storage.objects AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
 bucket_id NOT IN ('documents','feedback','invoices','avatars','client-logos','logos') OR
 (auth.uid() IS NOT NULL AND split_part(name,'/',1)=public.get_my_organization_id()::text AND owner_id=auth.uid()::text)
);
DROP POLICY IF EXISTS vela_file_update_gate ON storage.objects;
CREATE POLICY vela_file_update_gate ON storage.objects AS RESTRICTIVE FOR UPDATE TO public USING (
 bucket_id NOT IN ('documents','feedback','invoices','avatars','client-logos','logos')
) WITH CHECK (bucket_id NOT IN ('documents','feedback','invoices','avatars','client-logos','logos'));
DROP POLICY IF EXISTS vela_file_delete_gate ON storage.objects;
CREATE POLICY vela_file_delete_gate ON storage.objects AS RESTRICTIVE FOR DELETE TO public USING (
 bucket_id NOT IN ('documents','feedback','invoices','avatars','client-logos','logos')
);
-- Archive writes may create a file once. Existing archived PDFs cannot be overwritten.
INSERT INTO storage.buckets(id,name,public) VALUES('invoices','invoices',false) ON CONFLICT(id) DO NOTHING;
DROP POLICY IF EXISTS vela_archive_read ON storage.objects;
CREATE POLICY vela_archive_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='invoices' AND public.vela_file_allowed(bucket_id,name));
DROP POLICY IF EXISTS vela_archive_insert ON storage.objects;
CREATE POLICY vela_archive_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='invoices' AND public.vela_file_allowed(bucket_id,name));
UPDATE storage.buckets SET public=false WHERE id IN ('documents','feedback','invoices');
NOTIFY pgrst,'reload schema';
COMMIT;
