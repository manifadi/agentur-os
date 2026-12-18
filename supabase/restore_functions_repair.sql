BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.peek_backup_super_admin(p_backup JSONB)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id   UUID;
  v_org_name TEXT;
  v_exists   BOOLEAN;
BEGIN
  IF NOT is_super_admin() THEN
    RAISE EXCEPTION 'Nicht autorisiert.';
  END IF;

  IF p_backup IS NULL OR p_backup->'meta' IS NULL THEN
    RAISE EXCEPTION 'Ungültiges Backup: meta fehlt.';
  END IF;

  IF p_backup->'meta'->>'schema_version' IS DISTINCT FROM 'agentur-os/1' THEN
    RAISE EXCEPTION 'Inkompatible Schema-Version: %.', p_backup->'meta'->>'schema_version';
  END IF;

  v_org_id := (p_backup->'organization'->>'id')::UUID;
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'Backup enthält keine gültige Organisation.'; END IF;
  v_org_name := p_backup->'organization'->>'name';

  SELECT EXISTS (SELECT 1 FROM public.organizations WHERE id = v_org_id) INTO v_exists;

  RETURN jsonb_build_object(
    'org_id',         v_org_id,
    'org_name',       v_org_name,
    'org_plan',       p_backup->'organization'->>'plan',
    'exported_at',    p_backup->'meta'->>'exported_at',
    'exported_by',    p_backup->'meta'->>'exported_by',
    'already_exists', v_exists,
    'counts', jsonb_build_object(
      'employees',         jsonb_array_length(COALESCE(p_backup->'employees',           '[]'::jsonb)),
      'clients',           jsonb_array_length(COALESCE(p_backup->'clients',             '[]'::jsonb)),
      'projects',          jsonb_array_length(COALESCE(p_backup->'projects',            '[]'::jsonb)),
      'todos',             jsonb_array_length(COALESCE(p_backup->'todos',               '[]'::jsonb)),
      'allocations',       jsonb_array_length(COALESCE(p_backup->'resource_allocations','[]'::jsonb)),
      'time_entries',      jsonb_array_length(COALESCE(p_backup->'time_entries',        '[]'::jsonb)),
      'departments',       jsonb_array_length(COALESCE(p_backup->'departments',         '[]'::jsonb)),
      'positions',         jsonb_array_length(COALESCE(p_backup->'agency_positions',    '[]'::jsonb)),
      'calendar_events',   jsonb_array_length(COALESCE(p_backup->'calendar_events',     '[]'::jsonb))
    )
  );
END;
$$;

REVOKE ALL  ON FUNCTION public.peek_backup_super_admin(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.peek_backup_super_admin(JSONB) TO authenticated;



CREATE OR REPLACE FUNCTION public.restore_organization_from_backup(p_backup jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public AS $$
DECLARE org uuid; tab text; rows jsonb; row_value jsonb; counts jsonb:='{}'; inserted int; cols text;
BEGIN
 IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Nicht autorisiert.'; END IF;
 PERFORM public.peek_backup_super_admin(p_backup);
 org:=(p_backup->'organization'->>'id')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(org::text,0));
 IF EXISTS(SELECT FROM public.organizations WHERE id=org) THEN RAISE EXCEPTION 'Eine Agentur mit dieser ID existiert bereits. Wiederherstellung abgebrochen.'; END IF;
 -- Validate every tenant-owned record before creating anything.
 FOREACH tab IN ARRAY ARRAY['agency_settings','organization_features','departments','employees','clients','client_contacts','client_logs','agency_positions','organization_templates','projects','project_sections','project_positions','project_members','project_offers','project_invoices','project_logs','todos','resource_allocations','time_entries','external_calendars','calendar_events','hidden_calendar_events','attendance_entries','project_timers','absences','invoice_payments','invoice_reminders','registration_requests'] LOOP
  rows:=p_backup->tab;
  IF rows IS NULL OR rows='null'::jsonb THEN CONTINUE; END IF;
  IF tab='agency_settings' AND jsonb_typeof(rows)='object' THEN rows:=jsonb_build_array(rows); END IF;
  IF jsonb_typeof(rows)<>'array' THEN RAISE EXCEPTION 'Ungültige Backup-Tabelle %',tab; END IF;
  FOR row_value IN SELECT value FROM jsonb_array_elements(rows) LOOP
   IF (row_value->>'organization_id')::uuid IS DISTINCT FROM org THEN RAISE EXCEPTION 'Fremde Organisationszuordnung in %',tab; END IF;
  END LOOP;
 END LOOP;
 PERFORM set_config('vela.restoring_org',org::text,true);
 INSERT INTO public.organizations SELECT * FROM jsonb_populate_record(NULL::public.organizations,p_backup->'organization');
 FOREACH tab IN ARRAY ARRAY['agency_settings','organization_features','departments','employees','clients','client_contacts','client_logs','agency_positions','organization_templates','projects','project_sections','project_positions','project_members','project_offers','project_invoices','project_logs','todos','resource_allocations','time_entries','external_calendars','calendar_events','hidden_calendar_events','attendance_entries','project_timers','absences','invoice_payments','invoice_reminders','registration_requests'] LOOP
  rows:=p_backup->tab;
  IF rows IS NULL OR rows='null'::jsonb THEN CONTINUE; END IF;
  IF tab='agency_settings' AND jsonb_typeof(rows)='object' THEN rows:=jsonb_build_array(rows); END IF;
  IF jsonb_array_length(rows)=0 THEN CONTINUE; END IF;
  IF to_regclass('public.'||tab) IS NULL THEN RAISE EXCEPTION 'Backup-Tabelle % fehlt',tab; END IF;
  IF tab='employees' THEN
   SELECT jsonb_agg(value||jsonb_build_object('user_id',null,'is_super_admin',false)) INTO rows FROM jsonb_array_elements(rows);
  END IF;
  -- Only columns present in the backup are supplied. Database defaults survive older backups.
  -- Insert one record at a time only for heterogeneous payloads is intentionally avoided,
  -- so self-references in a table are checked at the end of one INSERT statement.
  SELECT string_agg(quote_ident(a.attname),',' ORDER BY a.attnum) INTO cols
  FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||tab) AND a.attnum>0 AND NOT a.attisdropped
  AND a.attgenerated='' AND EXISTS(SELECT FROM jsonb_array_elements(rows) r WHERE r ? a.attname);
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I,$1)',tab,cols,cols,tab) USING rows;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  counts:=counts||jsonb_build_object(tab,inserted);
 END LOOP;
 PERFORM public.log_super_admin_action('organization.restore','organization',org::text,jsonb_build_object('counts',counts));
 RETURN jsonb_build_object('org_id',org,'org_name',p_backup->'organization'->>'name','counts',counts);
END $$;
REVOKE ALL ON FUNCTION public.restore_organization_from_backup(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_organization_from_backup(jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
