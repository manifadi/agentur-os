-- Optionale Datumsfelder auf der Rechnung:
--  * document_date    = Belegdatum (überschreibt das Erstellungs-/Rechnungsdatum im PDF, wenn gesetzt)
--  * service_date_from = Leistungsdatum von
--  * service_date_to   = Leistungsdatum bis
-- Alle nur im PDF gerendert, wenn befüllt.

ALTER TABLE public.project_invoices
  ADD COLUMN IF NOT EXISTS document_date DATE,
  ADD COLUMN IF NOT EXISTS service_date_from DATE,
  ADD COLUMN IF NOT EXISTS service_date_to DATE;

INSERT INTO public.schema_migrations (name) VALUES ('invoice_dates_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
