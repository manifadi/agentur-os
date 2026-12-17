-- ============================================================================
-- OFFENE RECHNUNGEN — Zahlungsziel, Zahlungseingänge, Mahnungen
-- Im Supabase SQL Editor ausführen (idempotent).
-- ============================================================================
-- Voraussetzung: invoice_compliance_migration, invoice_dates_migration,
--                _migrations_tracking
--
-- Festgeschriebene Rechnungen bleiben unveränderbar (GoBD/BAO). Zahlungen und
-- Mahnungen liegen darum in eigenen Tabellen und werden nie auf die Rechnung
-- zurückgeschrieben. Ob eine Rechnung offen oder bezahlt ist, ergibt sich aus
-- Rechnungsbetrag minus Zahlungen.
--
-- due_date wird mit dem Entwurf gespeichert und beim Festschreiben mit
-- eingefroren. Ältere Rechnungen haben keines, dort rechnet die App
-- Rechnungsdatum + payment_terms_days.
-- ============================================================================

-- ── 1) Zahlungsziel ─────────────────────────────────────────────────────────
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.agency_settings
  ADD COLUMN IF NOT EXISTS payment_terms_days INTEGER NOT NULL DEFAULT 14
    CHECK (payment_terms_days BETWEEN 0 AND 365);
COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.project_invoices ADD COLUMN IF NOT EXISTS due_date DATE;
COMMIT;

-- ── 2) Zahlungseingänge ─────────────────────────────────────────────────────
-- Negative Beträge sind erlaubt: Rückzahlung an den Kunden.
CREATE TABLE IF NOT EXISTS public.invoice_payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_id      UUID NOT NULL REFERENCES public.project_invoices(id) ON DELETE CASCADE,
  amount          NUMERIC(12,2) NOT NULL CHECK (amount <> 0),
  paid_on         DATE NOT NULL DEFAULT CURRENT_DATE,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice ON public.invoice_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_org     ON public.invoice_payments (organization_id);

-- ── 3) Mahnungen ────────────────────────────────────────────────────────────
-- level: 1 = Zahlungserinnerung, 2 = Mahnung, 3 = letzte Mahnung
-- open_amount und text halten fest, was damals verschickt wurde.
CREATE TABLE IF NOT EXISTS public.invoice_reminders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_id      UUID NOT NULL REFERENCES public.project_invoices(id) ON DELETE CASCADE,
  level           SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
  sent_on         DATE NOT NULL DEFAULT CURRENT_DATE,
  due_on          DATE NOT NULL,
  open_amount     NUMERIC(12,2) NOT NULL,
  fee             NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  text            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invoice_id, level)
);
CREATE INDEX IF NOT EXISTS idx_invoice_reminders_org ON public.invoice_reminders (organization_id);

-- ── 4) Zugriff: nur die eigene Agentur, nur auf eigene Rechnungen ───────────
-- Bewusst ohne UPDATE: Korrigieren heißt löschen und neu erfassen, beides
-- steht dann im Protokoll.
ALTER TABLE public.invoice_payments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminders ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['invoice_payments', 'invoice_reminders'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (organization_id = get_my_organization_id())', tbl || '_select', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (organization_id = get_my_organization_id())', tbl || '_delete', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert', tbl);
    EXECUTE format($p$
      CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (
        organization_id = get_my_organization_id()
        AND EXISTS (
          SELECT 1 FROM public.project_invoices i
          WHERE i.id = invoice_id
            AND i.organization_id = get_my_organization_id()
            AND i.status <> 'draft'
        )
      )$p$, tbl || '_insert', tbl);
  END LOOP;
END $$;

-- ── 5) Protokoll: jede Zahlung und Mahnung steht im Rechnungs-Audit ─────────
CREATE OR REPLACE FUNCTION public.log_invoice_followup()
RETURNS TRIGGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row JSONB;
BEGIN
  IF TG_OP = 'DELETE' THEN v_row := to_jsonb(OLD); ELSE v_row := to_jsonb(NEW); END IF;
  INSERT INTO public.invoice_audit_log (invoice_id, organization_id, action, actor_user_id, detail)
  VALUES (
    (v_row->>'invoice_id')::UUID, (v_row->>'organization_id')::UUID,
    CASE TG_TABLE_NAME WHEN 'invoice_payments' THEN 'payment' ELSE 'reminder' END
      || CASE TG_OP WHEN 'DELETE' THEN '_removed' ELSE '_added' END,
    auth.uid(), v_row - 'organization_id' - 'invoice_id'
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS invoice_payments_audit ON public.invoice_payments;
CREATE TRIGGER invoice_payments_audit AFTER INSERT OR DELETE ON public.invoice_payments
  FOR EACH ROW EXECUTE FUNCTION public.log_invoice_followup();

DROP TRIGGER IF EXISTS invoice_reminders_audit ON public.invoice_reminders;
CREATE TRIGGER invoice_reminders_audit AFTER INSERT OR DELETE ON public.invoice_reminders
  FOR EACH ROW EXECUTE FUNCTION public.log_invoice_followup();

-- ── 6) Registrierung + Schema-Cache ─────────────────────────────────────────
INSERT INTO public.schema_migrations (name) VALUES ('invoice_payments_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
