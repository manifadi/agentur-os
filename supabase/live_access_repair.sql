-- Targeted repair. Existing business rows and attendance remain unchanged.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.get_my_org_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.get_my_organization_id() $$;
CREATE OR REPLACE FUNCTION public.vela_org_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id() AND role IN ('admin','owner')) OR public.is_super_admin()
$$;
REVOKE ALL ON FUNCTION public.vela_org_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vela_org_admin() TO authenticated;
DROP POLICY IF EXISTS vela_tenant_gate ON public.time_entries;
CREATE POLICY vela_tenant_gate ON public.time_entries AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.project_sections;
CREATE POLICY vela_tenant_gate ON public.project_sections AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.project_positions;
CREATE POLICY vela_tenant_gate ON public.project_positions AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.agency_settings;
CREATE POLICY vela_tenant_gate ON public.agency_settings AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.project_logs;
CREATE POLICY vela_tenant_gate ON public.project_logs AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.calendar_events;
CREATE POLICY vela_tenant_gate ON public.calendar_events AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_tenant_gate ON public.external_calendars;
CREATE POLICY vela_tenant_gate ON public.external_calendars AS RESTRICTIVE FOR ALL TO public USING (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL) WITH CHECK (organization_id=public.get_my_organization_id() AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS vela_time_insert ON public.time_entries;
CREATE POLICY vela_time_insert ON public.time_entries AS RESTRICTIVE FOR INSERT TO public WITH CHECK ((employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()) OR public.vela_org_admin()));
DROP POLICY IF EXISTS vela_time_update ON public.time_entries;
CREATE POLICY vela_time_update ON public.time_entries AS RESTRICTIVE FOR UPDATE TO public USING ((employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()) OR public.vela_org_admin())) WITH CHECK ((employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()) OR public.vela_org_admin()));
DROP POLICY IF EXISTS vela_time_delete ON public.time_entries;
CREATE POLICY vela_time_delete ON public.time_entries AS RESTRICTIVE FOR DELETE TO public USING ((employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()) OR public.vela_org_admin()));
DROP POLICY IF EXISTS vela_project_reference ON public.time_entries;
CREATE POLICY vela_project_reference ON public.time_entries AS RESTRICTIVE FOR ALL TO public USING (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id())) WITH CHECK (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_project_reference ON public.project_sections;
CREATE POLICY vela_project_reference ON public.project_sections AS RESTRICTIVE FOR ALL TO public USING (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id())) WITH CHECK (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_project_reference ON public.project_positions;
CREATE POLICY vela_project_reference ON public.project_positions AS RESTRICTIVE FOR ALL TO public USING (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id())) WITH CHECK (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_project_reference ON public.project_logs;
CREATE POLICY vela_project_reference ON public.project_logs AS RESTRICTIVE FOR ALL TO public USING (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id())) WITH CHECK (EXISTS(SELECT FROM public.projects p WHERE p.id=project_id AND p.organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_private_log_read ON public.project_logs;
CREATE POLICY vela_private_log_read ON public.project_logs AS RESTRICTIVE FOR SELECT TO public USING ((is_public IS TRUE OR employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id())));
DROP POLICY IF EXISTS vela_log_insert ON public.project_logs;
CREATE POLICY vela_log_insert ON public.project_logs AS RESTRICTIVE FOR INSERT TO public WITH CHECK (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_log_update ON public.project_logs;
CREATE POLICY vela_log_update ON public.project_logs AS RESTRICTIVE FOR UPDATE TO public USING (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id())) WITH CHECK (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_log_delete ON public.project_logs;
CREATE POLICY vela_log_delete ON public.project_logs AS RESTRICTIVE FOR DELETE TO public USING (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_calendar_read ON public.calendar_events;
CREATE POLICY vela_calendar_read ON public.calendar_events AS RESTRICTIVE FOR SELECT TO public USING ((employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()) OR (visibility='public' AND EXISTS(SELECT FROM public.employees e WHERE e.id=employee_id AND e.calendar_shared_with_team IS TRUE))));
DROP POLICY IF EXISTS vela_calendar_insert ON public.calendar_events;
CREATE POLICY vela_calendar_insert ON public.calendar_events AS RESTRICTIVE FOR INSERT TO public WITH CHECK (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_calendar_update ON public.calendar_events;
CREATE POLICY vela_calendar_update ON public.calendar_events AS RESTRICTIVE FOR UPDATE TO public USING (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id())) WITH CHECK (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_calendar_delete ON public.calendar_events;
CREATE POLICY vela_calendar_delete ON public.calendar_events AS RESTRICTIVE FOR DELETE TO public USING (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_calendar_credentials ON public.external_calendars;
CREATE POLICY vela_calendar_credentials ON public.external_calendars AS RESTRICTIVE FOR ALL TO public USING (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id())) WITH CHECK (employee_id IN (SELECT id FROM public.employees WHERE user_id=auth.uid() AND organization_id=public.get_my_organization_id()));
DROP POLICY IF EXISTS vela_settings_insert ON public.agency_settings;
CREATE POLICY vela_settings_insert ON public.agency_settings AS RESTRICTIVE FOR INSERT TO public WITH CHECK (public.vela_org_admin());
DROP POLICY IF EXISTS vela_settings_update ON public.agency_settings;
CREATE POLICY vela_settings_update ON public.agency_settings AS RESTRICTIVE FOR UPDATE TO public USING (public.vela_org_admin()) WITH CHECK (public.vela_org_admin());
DROP POLICY IF EXISTS vela_settings_delete ON public.agency_settings;
CREATE POLICY vela_settings_delete ON public.agency_settings AS RESTRICTIVE FOR DELETE TO public USING (public.vela_org_admin());
DROP POLICY IF EXISTS vela_registration_read ON public.registration_requests;
CREATE POLICY vela_registration_read ON public.registration_requests AS RESTRICTIVE FOR SELECT TO public USING (auth.uid() IS NOT NULL AND (public.is_super_admin() OR email=auth.jwt()->>'email' OR (organization_id=public.get_my_organization_id() AND public.vela_org_admin())));
DROP POLICY IF EXISTS vela_registration_update ON public.registration_requests;
CREATE POLICY vela_registration_update ON public.registration_requests AS RESTRICTIVE FOR UPDATE TO public USING (auth.uid() IS NOT NULL AND (public.is_super_admin() OR (organization_id=public.get_my_organization_id() AND public.vela_org_admin()))) WITH CHECK (auth.uid() IS NOT NULL AND (public.is_super_admin() OR (organization_id=public.get_my_organization_id() AND public.vela_org_admin())));
DROP POLICY IF EXISTS vela_registration_delete ON public.registration_requests;
CREATE POLICY vela_registration_delete ON public.registration_requests AS RESTRICTIVE FOR DELETE TO public USING (auth.uid() IS NOT NULL AND (public.is_super_admin() OR (organization_id=public.get_my_organization_id() AND public.vela_org_admin())));

DROP POLICY IF EXISTS vela_employee_reference ON public.time_entries;
CREATE POLICY vela_employee_reference ON public.time_entries AS RESTRICTIVE FOR ALL TO public
 USING(employee_id IN (SELECT id FROM public.employees WHERE organization_id=public.get_my_organization_id()))
 WITH CHECK(employee_id IN (SELECT id FROM public.employees WHERE organization_id=public.get_my_organization_id()));
-- Restrictive policies do not grant any additional operations.
NOTIFY pgrst,'reload schema';
COMMIT;
