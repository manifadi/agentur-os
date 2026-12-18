-- Vorhandene Tabellen ergänzen. Vorhandene Protokolle nicht neu freigeben.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.project_logs
 ADD COLUMN IF NOT EXISTS image_urls text[],
 ADD COLUMN IF NOT EXISTS image_url text,
 ADD COLUMN IF NOT EXISTS entry_date date,
 ADD COLUMN IF NOT EXISTS is_public boolean DEFAULT false,
 ADD COLUMN IF NOT EXISTS employee_id uuid REFERENCES public.employees(id);
ALTER TABLE public.time_entries
 ADD COLUMN IF NOT EXISTS agency_position_id uuid REFERENCES public.agency_positions(id);
INSERT INTO public.schema_migrations(name) VALUES ('vela_log_time_fields') ON CONFLICT DO NOTHING;
NOTIFY pgrst,'reload schema';
COMMIT;
