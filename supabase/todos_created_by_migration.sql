-- ============================================================================
-- AUFGABEN — wer hat sie angelegt ("Von mir vergeben")
-- Im Supabase SQL Editor ausführen (idempotent).
-- ============================================================================
-- Voraussetzung: rls_migration, multi_org_migration, _migrations_tracking
--
-- Die App muss created_by nicht mitschicken, die Datenbank setzt es selbst.
-- Bestehende Aufgaben bleiben NULL, weil der Ersteller nicht bekannt ist.
--
-- ACHTUNG: created_by hat absichtlich KEINEN Fremdschlüssel auf employees.
-- todos.assigned_to verweist schon dorthin. Mit einem zweiten Verweis wären
-- alle Abfragen der Form  todos?select=*,employees(...)  mehrdeutig, und
-- PostgREST bricht sie ab (PGRST201).
-- ============================================================================

-- Eigener Mitarbeiter-Eintrag in der aktiven Agentur. NULL ohne Anmeldung.
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.employees
  WHERE user_id = auth.uid() AND organization_id = get_my_organization_id()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_employee_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.todos ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.todos ALTER COLUMN created_by SET DEFAULT public.current_employee_id();
COMMIT;

INSERT INTO public.schema_migrations (name) VALUES ('todos_created_by_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
