-- ============================================================================
-- MULTI-ORG-MITGLIEDSCHAFT
-- ============================================================================
-- Ein Auth-User (eine E-Mail/ein Passwort) kann künftig Mitglied in mehreren
-- Organisationen sein — eine employees-Zeile pro Org-Mitgliedschaft, statt
-- des bisherigen 1:1 (employees_user_id_unique).
--
-- get_my_organization_id() bleibt in Signatur/Rückgabetyp (Skalar UUID)
-- unverändert — dadurch bleiben alle bestehenden RLS-Policies, die
-- `organization_id = get_my_organization_id()` nutzen, unangetastet. Nur die
-- interne Quelle ändert sich: statt eines naiven LIMIT 1 über employees wird
-- jetzt eine explizit gewählte "aktive Organisation" respektiert (neue
-- Tabelle user_active_organization), mit Fallback auf irgendeine bestehende
-- Mitgliedschaft direkt nach dem ersten Login.
--
-- Idempotent. Im Supabase SQL Editor ausführen.
-- ============================================================================

-- ── Schritt 1: Constraint lockern ───────────────────────────────────────────
-- Max. eine Mitgliedschaft pro (User, Org), aber beliebig viele Orgs pro User.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_user_id_unique;
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_user_org_unique;
ALTER TABLE public.employees ADD CONSTRAINT employees_user_org_unique UNIQUE (user_id, organization_id);
COMMIT;

-- ── Schritt 2: aktive Organisation pro User ─────────────────────────────────
-- Analog zum bestehenden impersonation_sessions-Pattern: ein Eintrag pro User.
CREATE TABLE IF NOT EXISTS public.user_active_organization (
  user_id         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_active_organization ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_active_org_self" ON public.user_active_organization;
CREATE POLICY "user_active_org_self" ON public.user_active_organization
  FOR SELECT
  USING (user_id = auth.uid());
-- Kein direktes INSERT/UPDATE/DELETE via Client-Policy — ausschließlich über
-- das SECURITY DEFINER RPC switch_active_organization() unten, das die
-- Mitgliedschaft vor dem Schreiben prüft.

-- ── Schritt 3: get_my_organization_id() erweitern ───────────────────────────
-- Bleibt STABLE (nur Lesezugriff) — CREATE OR REPLACE ist hier sicher, weil
-- sich die Volatility nicht ändert (siehe CLAUDE.md-Falle).
CREATE OR REPLACE FUNCTION public.get_my_organization_id()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_target UUID;
  v_active UUID;
  v_fallback UUID;
BEGIN
  -- Aktive Impersonation hat weiterhin Vorrang
  SELECT target_org_id INTO v_target
  FROM public.impersonation_sessions
  WHERE actor_user_id = auth.uid()
    AND expires_at > now()
  LIMIT 1;

  IF v_target IS NOT NULL THEN
    RETURN v_target;
  END IF;

  -- Explizit gewählte aktive Org — nur gültig, wenn die Mitgliedschaft noch
  -- besteht (schützt gegen tote Referenz, falls die Mitgliedschaft inzwischen
  -- entfernt wurde).
  SELECT uao.organization_id INTO v_active
  FROM public.user_active_organization uao
  WHERE uao.user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.user_id = auth.uid() AND e.organization_id = uao.organization_id
    );

  IF v_active IS NOT NULL THEN
    RETURN v_active;
  END IF;

  -- Fallback: irgendeine bestehende Mitgliedschaft (z.B. direkt nach dem
  -- ersten Login, bevor eine aktive Org explizit gewählt wurde).
  SELECT organization_id INTO v_fallback
  FROM public.employees
  WHERE user_id = auth.uid()
  LIMIT 1;

  RETURN v_fallback;
END;
$$;

-- ── Schritt 4: aktive Organisation wechseln ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.switch_active_organization(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.employees
    WHERE user_id = auth.uid() AND organization_id = p_org_id
  ) THEN
    RAISE EXCEPTION 'Keine Mitgliedschaft in dieser Organisation.';
  END IF;

  INSERT INTO public.user_active_organization (user_id, organization_id, updated_at)
  VALUES (auth.uid(), p_org_id, now())
  ON CONFLICT (user_id)
  DO UPDATE SET organization_id = EXCLUDED.organization_id, updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.switch_active_organization(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.switch_active_organization(UUID) TO authenticated;

-- ── Schritt 5: eigene Organisationen auflisten ──────────────────────────────
-- Für Login-Org-Picker + Agentur-Switcher-UI (Name + Logo je Mitgliedschaft).
CREATE OR REPLACE FUNCTION public.get_my_organizations()
RETURNS TABLE(
  organization_id UUID,
  name            TEXT,
  logo_url        TEXT,
  role            TEXT
)
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT e.organization_id, o.name, ag.logo_url, e.role
  FROM public.employees e
  JOIN public.organizations o ON o.id = e.organization_id
  LEFT JOIN public.agency_settings ag ON ag.organization_id = e.organization_id
  WHERE e.user_id = auth.uid()
  ORDER BY o.name;
$$;

REVOKE ALL ON FUNCTION public.get_my_organizations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_organizations() TO authenticated;

-- Selbst-Registrierung (Migrations-Tracking, siehe supabase/README.md).
INSERT INTO public.schema_migrations (name) VALUES ('multi_org_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
