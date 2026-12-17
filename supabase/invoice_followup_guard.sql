-- Optional follow-up to invoice_payments_migration. No historical rows are modified.
-- Recheck the current balance under the invoice lock before accepting a new entry.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.validate_invoice_followup()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
    inv public.project_invoices%ROWTYPE;
    paid numeric;
    remaining numeric;
    last_level integer;
BEGIN
    IF NEW.organization_id IS DISTINCT FROM public.get_my_organization_id() THEN
        RAISE EXCEPTION 'invoice_unavailable' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO inv FROM public.project_invoices
        WHERE id = NEW.invoice_id AND organization_id = NEW.organization_id FOR UPDATE;
    IF NOT FOUND OR inv.status IS NULL OR inv.status NOT IN ('sent','final')
        OR inv.cancels_invoice_id IS NOT NULL OR inv.total_gross IS NULL OR inv.total_gross <= 0 THEN
        RAISE EXCEPTION 'invoice_unavailable' USING ERRCODE = '23514';
    END IF;
    SELECT coalesce(sum(amount),0) INTO paid FROM public.invoice_payments
        WHERE invoice_id = inv.id AND organization_id = inv.organization_id;
    remaining := round(inv.total_gross::numeric, 2) - paid;
    IF TG_TABLE_NAME = 'invoice_payments' THEN
        IF (NEW.amount > remaining AND NEW.amount > 0) OR paid + NEW.amount < 0 OR NEW.amount = 'NaN'::numeric THEN
            RAISE EXCEPTION 'invoice_balance_changed' USING ERRCODE = '23514';
        END IF;
    ELSE
        SELECT coalesce(max(level),0) INTO last_level FROM public.invoice_reminders
            WHERE invoice_id = inv.id AND organization_id = inv.organization_id;
        IF remaining <= 0 OR NEW.open_amount <> remaining OR NEW.level <> last_level + 1
            OR NEW.due_on < NEW.sent_on OR btrim(NEW.text) = '' OR NEW.fee = 'NaN'::numeric THEN
            RAISE EXCEPTION 'invoice_reminder_changed' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_invoice_followup() FROM PUBLIC;
DROP TRIGGER IF EXISTS invoice_payments_validate ON public.invoice_payments;
CREATE TRIGGER invoice_payments_validate BEFORE INSERT ON public.invoice_payments
    FOR EACH ROW EXECUTE FUNCTION public.validate_invoice_followup();
DROP TRIGGER IF EXISTS invoice_reminders_validate ON public.invoice_reminders;
CREATE TRIGGER invoice_reminders_validate BEFORE INSERT ON public.invoice_reminders
    FOR EACH ROW EXECUTE FUNCTION public.validate_invoice_followup();

INSERT INTO public.schema_migrations (name) VALUES ('invoice_followup_guard')
    ON CONFLICT (name) DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
