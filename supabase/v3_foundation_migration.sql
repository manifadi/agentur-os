-- ============================================================================
-- V3-GRUNDLAGE — Projekt-Timer und Ressourcenplan
-- Im Supabase SQL Editor ausführen (idempotent).
-- ============================================================================
-- Voraussetzung: rls_migration, attendance_migration, _migrations_tracking
--
-- Zwei getrennte Ebenen:
--   attendance_entries = Arbeitszeit  ("ich bin da", Ein-/Ausstempeln)
--   project_timers     = laufender Projekt-Timer ("ich arbeite an X")
--   time_entries       = gebuchte Projektzeit (Ergebnis des Timers oder manuell)
--
-- Jede bestehende Tabelle wird in einer EIGENEN Transaktion geändert, siehe
-- "Deadlocks" in supabase/README.md.
-- ============================================================================

-- ── 1. project_timers ───────────────────────────────────────────────────────
-- Höchstens EIN Timer pro Mitarbeiter. started_at = NULL bedeutet pausiert;
-- die bis dahin gesammelte Zeit steht in accumulated_seconds.
CREATE TABLE IF NOT EXISTS public.project_timers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id         UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
  project_id          UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  started_at          TIMESTAMPTZ,
  accumulated_seconds INTEGER NOT NULL DEFAULT 0 CHECK (accumulated_seconds >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_timers_org ON public.project_timers (organization_id);

ALTER TABLE public.project_timers ENABLE ROW LEVEL SECURITY;

-- Ein Timer ist persönlich: nur der eigene ist sicht- und änderbar.
DROP POLICY IF EXISTS "project_timers_own" ON public.project_timers;
CREATE POLICY "project_timers_own" ON public.project_timers
  FOR ALL
  USING (
    organization_id = get_my_organization_id()
    AND employee_id IN (SELECT id FROM public.employees WHERE user_id = auth.uid())
  )
  WITH CHECK (
    organization_id = get_my_organization_id()
    AND employee_id IN (SELECT id FROM public.employees WHERE user_id = auth.uid())
  );

-- ── 2. resource_allocations ─────────────────────────────────────────────────
--   scope_open  = Projekt kommt, Umfang noch offen (statt 0-Stunden-Zeile)
--   assigned_by = wer hat eingeplant ("eingeplant von Marco")
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.resource_allocations
  ADD COLUMN IF NOT EXISTS scope_open  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assigned_by UUID REFERENCES public.employees(id) ON DELETE SET NULL;
COMMIT;

-- ── 3. Realtime ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.project_timers;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;

-- ── 4. Registrierung + Schema-Cache ─────────────────────────────────────────
INSERT INTO public.schema_migrations (name) VALUES ('v3_foundation_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
