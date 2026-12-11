-- ================================================================
-- AGENTUR OS — Stempelzeit-Korrektur: Vermerk + eigene Einträge
-- Im Supabase SQL Editor ausführen (idempotent)
-- ================================================================
-- 1. Korrektur-Vermerk: Wird eine Stempelzeit nachträglich geändert oder
--    rückdatiert nachgetragen, merkt sich die DB wann, von wem und den
--    ursprünglichen Beginn. Gesetzt per Trigger, nicht vom Client, damit
--    der Vermerk nicht umgangen werden kann.
-- 2. RLS: Lesen weiterhin org-weit (Team-Reporting). Schreiben nur für die
--    eigenen Einträge — Agentur-Admins dürfen zusätzlich die Einträge ihres
--    Teams korrigieren.
-- ================================================================


-- ────────────────────────────────────────────────────────────────
-- 1. Spalten
-- ────────────────────────────────────────────────────────────────

ALTER TABLE public.attendance_entries
  ADD COLUMN IF NOT EXISTS corrected_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS corrected_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS original_clock_in TIMESTAMPTZ;


-- ────────────────────────────────────────────────────────────────
-- 2. Trigger: Korrektur erkennen
-- ────────────────────────────────────────────────────────────────
-- Als Korrektur zählt:
--   - INSERT mit einem Beginn, der mehr als 2 Minuten zurückliegt
--     (Nachtrag oder „Früher begonnen" beim Einstempeln)
--   - UPDATE, das den Beginn ändert
--   - UPDATE, das das Ende einer bereits beendeten Session ändert
-- Normales Ausstempeln (Ende von NULL auf jetzt) ist keine Korrektur.
-- Die Vermerk-Spalten sind vom Client aus nicht frei setzbar.

CREATE OR REPLACE FUNCTION public.mark_attendance_correction()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.corrected_at := NULL;
    NEW.corrected_by := NULL;
    NEW.original_clock_in := NULL;
    IF NEW.clock_in < now() - interval '2 minutes' THEN
      NEW.corrected_at := now();
      NEW.corrected_by := auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: Vermerk-Spalten bleiben, wie sie waren …
  NEW.corrected_at := OLD.corrected_at;
  NEW.corrected_by := OLD.corrected_by;
  NEW.original_clock_in := OLD.original_clock_in;

  -- … außer es ist eine Korrektur.
  IF NEW.clock_in IS DISTINCT FROM OLD.clock_in
     OR (OLD.clock_out IS NOT NULL AND NEW.clock_out IS DISTINCT FROM OLD.clock_out) THEN
    NEW.corrected_at := now();
    NEW.corrected_by := auth.uid();
    -- Ersten echten Beginn behalten, auch bei mehrfacher Korrektur.
    NEW.original_clock_in := COALESCE(OLD.original_clock_in, OLD.clock_in);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_mark_correction ON public.attendance_entries;
CREATE TRIGGER trg_attendance_mark_correction
  BEFORE INSERT OR UPDATE ON public.attendance_entries
  FOR EACH ROW EXECUTE FUNCTION public.mark_attendance_correction();


-- ────────────────────────────────────────────────────────────────
-- 3. RLS: lesen org-weit, schreiben nur eigene (oder als Admin)
-- ────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "attendance_org_isolation" ON public.attendance_entries;
DROP POLICY IF EXISTS "attendance_org_read"      ON public.attendance_entries;
DROP POLICY IF EXISTS "attendance_own_or_admin_write" ON public.attendance_entries;

CREATE POLICY "attendance_org_read" ON public.attendance_entries
  FOR SELECT
  USING (organization_id = get_my_organization_id());

CREATE POLICY "attendance_own_or_admin_write" ON public.attendance_entries
  FOR ALL
  USING (
    organization_id = get_my_organization_id()
    AND (
      employee_id IN (SELECT id FROM public.employees WHERE user_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.user_id = auth.uid()
          AND e.role = 'admin'
          AND e.organization_id = attendance_entries.organization_id
      )
    )
  )
  WITH CHECK (
    organization_id = get_my_organization_id()
    AND (
      employee_id IN (SELECT id FROM public.employees WHERE user_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.user_id = auth.uid()
          AND e.role = 'admin'
          AND e.organization_id = attendance_entries.organization_id
      )
    )
  );

-- attendance_super_admin_read (SELECT für Super-Admins) bleibt unverändert.

NOTIFY pgrst, 'reload schema';
