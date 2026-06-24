-- Kunden-Stammdaten: offizieller Firmenwortlaut + UID-Nummer.
-- Idempotent — falls die Spalten bereits (manuell) existieren, passiert nichts.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS uid_number TEXT;

INSERT INTO public.schema_migrations (name) VALUES ('client_master_data_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
