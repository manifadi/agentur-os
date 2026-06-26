-- ============================================================================
-- Rechnungs-Compliance — GoBD (DE) + BAO §131/132 & §11 UStG (AT)
-- Unveränderbarkeit festgeschriebener Rechnungen, lückenloser Nummernkreis,
-- Append-only Audit-Trail, Storno-Verknüpfung. Deckt AT + DE ab.
-- Idempotent. MANUELL im Supabase SQL-Editor ausführen.
--
-- Zusätzlich nötig (einmalig, Supabase Dashboard → Storage):
--   privater Bucket "invoices" anlegen (für eingefrorene PDF-Archive).
-- ============================================================================

-- ── 1) Neue Spalten auf project_invoices ───────────────────────────────────
-- status erlaubt jetzt logisch: 'draft' | 'final' | 'sent' | 'canceled'
ALTER TABLE public.project_invoices
  ADD COLUMN IF NOT EXISTS sequential_number TEXT,                       -- lückenlose Nummer (beim Festschreiben vergeben)
  ADD COLUMN IF NOT EXISTS seq_counter INT,                             -- Roh-Zähler pro Org/Jahr
  ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS canceled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancels_invoice_id UUID REFERENCES public.project_invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pdf_url TEXT,                                 -- eingefrorenes PDF (WORM)
  ADD COLUMN IF NOT EXISTS pdf_sha256 TEXT;                             -- optionaler Integritäts-Hash

-- ── 2) Lückenloser Nummernkreis (pro Organisation + Jahr) ───────────────────
CREATE TABLE IF NOT EXISTS public.invoice_counters (
  organization_id UUID NOT NULL,
  year INT NOT NULL,
  last_no INT NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, year)
);
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "invoice_counters_org_isolation" ON public.invoice_counters;
CREATE POLICY "invoice_counters_org_isolation" ON public.invoice_counters
  FOR ALL USING (organization_id = get_my_organization_id())
  WITH CHECK (organization_id = get_my_organization_id());

-- ── 3) Append-only Audit-Trail ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.invoice_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL,
  organization_id UUID NOT NULL,
  action TEXT NOT NULL,                 -- created | finalized | sent | canceled
  actor_user_id UUID,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  detail JSONB
);
ALTER TABLE public.invoice_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "invoice_audit_log_org_read" ON public.invoice_audit_log;
CREATE POLICY "invoice_audit_log_org_read" ON public.invoice_audit_log
  FOR SELECT USING (organization_id = get_my_organization_id());
-- Keine INSERT/UPDATE/DELETE-Policy für Clients → nur SECURITY-DEFINER-RPCs schreiben.

CREATE OR REPLACE FUNCTION public.invoice_audit_log_block()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'invoice_audit_log ist append-only (% nicht erlaubt)', TG_OP;
END;
$$;
DROP TRIGGER IF EXISTS invoice_audit_log_no_mutate ON public.invoice_audit_log;
CREATE TRIGGER invoice_audit_log_no_mutate
  BEFORE UPDATE OR DELETE ON public.invoice_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.invoice_audit_log_block();

-- ── 4) Unveränderbarkeit: UPDATE/DELETE auf festgeschriebenen Rechnungen ─────
-- Blockt jede Mutation festgeschriebener Rechnungen, AUSSER eine kontrollierte
-- RPC setzt die transaktionslokale Flag app.allow_invoice_mutation = '1'.
CREATE OR REPLACE FUNCTION public.project_invoices_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.allow_invoice_mutation', true) = '1' THEN
    RETURN COALESCE(NEW, OLD);                 -- kontrollierte Mutation durch RPC
  END IF;
  IF OLD.status IN ('final', 'sent', 'canceled') THEN
    RAISE EXCEPTION 'Festgeschriebene Rechnung % ist unveränderbar (% blockiert). Korrektur nur per Storno.', OLD.id, TG_OP
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS project_invoices_immutability ON public.project_invoices;
CREATE TRIGGER project_invoices_immutability
  BEFORE UPDATE OR DELETE ON public.project_invoices
  FOR EACH ROW EXECUTE FUNCTION public.project_invoices_immutable();

-- ── 5) RPC: Rechnung festschreiben (Nummer vergeben, sperren, Audit) ────────
CREATE OR REPLACE FUNCTION public.finalize_invoice(
  p_invoice_id UUID, p_pdf_url TEXT DEFAULT NULL, p_pdf_sha256 TEXT DEFAULT NULL
) RETURNS public.project_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org UUID := get_my_organization_id();
  v_inv public.project_invoices;
  v_prefix TEXT;
  v_year INT := EXTRACT(YEAR FROM now())::INT;
  v_no INT;
  v_number TEXT;
BEGIN
  SELECT * INTO v_inv FROM public.project_invoices WHERE id = p_invoice_id;
  IF v_inv.id IS NULL OR v_inv.organization_id <> v_org THEN
    RAISE EXCEPTION 'Rechnung nicht gefunden oder kein Zugriff';
  END IF;
  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'Nur Entwürfe können festgeschrieben werden (Status: %)', v_inv.status;
  END IF;

  INSERT INTO public.invoice_counters (organization_id, year, last_no)
    VALUES (v_org, v_year, 1)
    ON CONFLICT (organization_id, year)
    DO UPDATE SET last_no = public.invoice_counters.last_no + 1
    RETURNING last_no INTO v_no;

  SELECT COALESCE(NULLIF(invoice_number_prefix, ''), 'RE') INTO v_prefix
    FROM public.agency_settings WHERE organization_id = v_org LIMIT 1;
  v_number := COALESCE(v_prefix, 'RE') || '-' || v_year || '-' || LPAD(v_no::TEXT, 5, '0');

  PERFORM set_config('app.allow_invoice_mutation', '1', true);
  UPDATE public.project_invoices
     SET status = 'final', sequential_number = v_number, seq_counter = v_no,
         finalized_at = now(), pdf_url = COALESCE(p_pdf_url, pdf_url),
         pdf_sha256 = COALESCE(p_pdf_sha256, pdf_sha256)
   WHERE id = p_invoice_id
   RETURNING * INTO v_inv;
  PERFORM set_config('app.allow_invoice_mutation', '0', true);

  INSERT INTO public.invoice_audit_log (invoice_id, organization_id, action, actor_user_id, detail)
    VALUES (p_invoice_id, v_org, 'finalized', auth.uid(),
            jsonb_build_object('number', v_number, 'total_gross', v_inv.total_gross));
  RETURN v_inv;
END;
$$;

-- ── 6) RPC: als gesendet markieren ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mark_invoice_sent(p_invoice_id UUID)
RETURNS public.project_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org UUID := get_my_organization_id(); v_inv public.project_invoices;
BEGIN
  SELECT * INTO v_inv FROM public.project_invoices WHERE id = p_invoice_id;
  IF v_inv.id IS NULL OR v_inv.organization_id <> v_org THEN RAISE EXCEPTION 'Kein Zugriff'; END IF;
  IF v_inv.status NOT IN ('final', 'sent') THEN
    RAISE EXCEPTION 'Nur festgeschriebene Rechnungen können als gesendet markiert werden';
  END IF;
  PERFORM set_config('app.allow_invoice_mutation', '1', true);
  UPDATE public.project_invoices SET status = 'sent', sent_at = COALESCE(sent_at, now())
   WHERE id = p_invoice_id RETURNING * INTO v_inv;
  PERFORM set_config('app.allow_invoice_mutation', '0', true);
  INSERT INTO public.invoice_audit_log (invoice_id, organization_id, action, actor_user_id)
    VALUES (p_invoice_id, v_org, 'sent', auth.uid());
  RETURN v_inv;
END;
$$;

-- ── 7) RPC: Storno (negative Stornorechnung, Original bleibt erhalten) ───────
CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id UUID, p_pdf_url TEXT DEFAULT NULL)
RETURNS public.project_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org UUID := get_my_organization_id();
  v_orig public.project_invoices; v_storno public.project_invoices;
  v_prefix TEXT; v_year INT := EXTRACT(YEAR FROM now())::INT; v_no INT; v_number TEXT;
BEGIN
  SELECT * INTO v_orig FROM public.project_invoices WHERE id = p_invoice_id;
  IF v_orig.id IS NULL OR v_orig.organization_id <> v_org THEN RAISE EXCEPTION 'Kein Zugriff'; END IF;
  IF v_orig.status NOT IN ('final', 'sent') THEN
    RAISE EXCEPTION 'Nur festgeschriebene Rechnungen können storniert werden (Status: %)', v_orig.status;
  END IF;

  INSERT INTO public.invoice_counters (organization_id, year, last_no)
    VALUES (v_org, v_year, 1)
    ON CONFLICT (organization_id, year)
    DO UPDATE SET last_no = public.invoice_counters.last_no + 1
    RETURNING last_no INTO v_no;
  SELECT COALESCE(NULLIF(invoice_number_prefix, ''), 'RE') INTO v_prefix
    FROM public.agency_settings WHERE organization_id = v_org LIMIT 1;
  v_number := COALESCE(v_prefix, 'RE') || '-' || v_year || '-' || LPAD(v_no::TEXT, 5, '0');

  INSERT INTO public.project_invoices (
    project_id, organization_id, invoice_number, billing_type, billed_data,
    total_net, total_tax, total_gross, status, version,
    sequential_number, seq_counter, finalized_at, cancels_invoice_id, pdf_url,
    intro_text, outro_text, invoice_contact_id, signer_employee_id, invoice_date
  ) VALUES (
    v_orig.project_id, v_org, v_orig.invoice_number, v_orig.billing_type,
    jsonb_set(COALESCE(v_orig.billed_data, '{}'::jsonb), '{title}',
              to_jsonb('Storno zu ' || COALESCE(v_orig.sequential_number, v_orig.invoice_number))),
    -v_orig.total_net, -v_orig.total_tax, -v_orig.total_gross, 'final', 1,
    v_number, v_no, now(), v_orig.id, p_pdf_url,
    v_orig.intro_text, v_orig.outro_text, v_orig.invoice_contact_id, v_orig.signer_employee_id, CURRENT_DATE
  ) RETURNING * INTO v_storno;

  PERFORM set_config('app.allow_invoice_mutation', '1', true);
  UPDATE public.project_invoices SET status = 'canceled', canceled_at = now() WHERE id = v_orig.id;
  PERFORM set_config('app.allow_invoice_mutation', '0', true);

  INSERT INTO public.invoice_audit_log (invoice_id, organization_id, action, actor_user_id, detail)
    VALUES (v_orig.id, v_org, 'canceled', auth.uid(), jsonb_build_object('storno_id', v_storno.id, 'storno_number', v_number)),
           (v_storno.id, v_org, 'finalized', auth.uid(), jsonb_build_object('storno_of', v_orig.id, 'number', v_number));
  RETURN v_storno;
END;
$$;

-- ── 8) RPC: eingefrorenes PDF nachtragen (einmalig, nach dem Festschreiben) ──
-- Die Nummer wird serverseitig vergeben; das PDF wird DANACH mit dieser Nummer
-- gerendert/hochgeladen und der Pfad hier gesetzt. Nur erlaubt, solange pdf_url leer.
CREATE OR REPLACE FUNCTION public.set_invoice_pdf(p_invoice_id UUID, p_pdf_url TEXT, p_pdf_sha256 TEXT DEFAULT NULL)
RETURNS public.project_invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org UUID := get_my_organization_id(); v_inv public.project_invoices;
BEGIN
  SELECT * INTO v_inv FROM public.project_invoices WHERE id = p_invoice_id;
  IF v_inv.id IS NULL OR v_inv.organization_id <> v_org THEN RAISE EXCEPTION 'Kein Zugriff'; END IF;
  IF v_inv.pdf_url IS NOT NULL THEN RAISE EXCEPTION 'PDF-Archiv bereits gesetzt (unveränderbar)'; END IF;
  PERFORM set_config('app.allow_invoice_mutation', '1', true);
  UPDATE public.project_invoices SET pdf_url = p_pdf_url, pdf_sha256 = COALESCE(p_pdf_sha256, pdf_sha256)
   WHERE id = p_invoice_id RETURNING * INTO v_inv;
  PERFORM set_config('app.allow_invoice_mutation', '0', true);
  RETURN v_inv;
END;
$$;

-- ── 9) Ausführungsrechte ────────────────────────────────────────────────────
GRANT EXECUTE ON FUNCTION public.finalize_invoice(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_invoice_sent(UUID)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(UUID, TEXT)        TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_invoice_pdf(UUID, TEXT, TEXT) TO authenticated;

INSERT INTO public.schema_migrations (name) VALUES ('invoice_compliance_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
