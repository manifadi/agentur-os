-- Optionale Bestellnummer (Purchase-Order-Nr.) des Kunden auf der Rechnung.
-- Wird nur im PDF gerendert, wenn befüllt.

ALTER TABLE public.project_invoices
  ADD COLUMN IF NOT EXISTS purchase_order_number TEXT;

INSERT INTO public.schema_migrations (name) VALUES ('invoice_purchase_order_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
