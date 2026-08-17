-- Beauftragungs-Status am Projekt ("beauftragt" / "nicht beauftragt").
--
-- Hintergrund: Eine Rechnung darf erst gestellt werden, wenn die Leistung
-- tatsächlich beauftragt wurde (Vertrag/Auftrag als Rechtsgrund der Forderung).
-- Neue Projekte starten daher bewusst auf "nicht beauftragt" — die Umstellung
-- ist ein expliziter, dokumentierter Akt.
--
--  * is_commissioned  = false (Default) | true
--  * commissioned_at  = Zeitpunkt der Umstellung auf "beauftragt"
--  * commissioned_by  = Mitarbeiter, der die Beauftragung bestätigt hat
--  * commission_reference = optionale Auftrags-/Bestellreferenz des Kunden
--    (PO-Nr., Angebots-Nr., Vertragsdatum) — Nachweis für die Prüfung.

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS is_commissioned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS commissioned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS commissioned_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS commission_reference TEXT;

COMMENT ON COLUMN public.projects.is_commissioned IS
  'Auftrag erteilt? Voraussetzung, um für dieses Projekt eine Rechnung zu erstellen.';
COMMENT ON COLUMN public.projects.commissioned_at IS
  'Zeitpunkt, zu dem das Projekt auf "beauftragt" gestellt wurde.';
COMMENT ON COLUMN public.projects.commissioned_by IS
  'Mitarbeiter, der die Beauftragung bestätigt hat (Nachvollziehbarkeit).';
COMMENT ON COLUMN public.projects.commission_reference IS
  'Optionale Auftragsreferenz des Kunden (Bestell-/PO-Nr., Angebots-Nr., Vertragsdatum).';

-- Bestandsdaten: Projekte, für die bereits eine festgeschriebene Rechnung
-- existiert, waren de facto beauftragt — sonst würde der Invoice-Tab sie
-- nachträglich blockieren.
UPDATE public.projects p
   SET is_commissioned = true,
       commissioned_at = COALESCE(p.commissioned_at, p.created_at)
 WHERE p.is_commissioned = false
   AND EXISTS (
       SELECT 1 FROM public.project_invoices i
        WHERE i.project_id = p.id
          AND i.status <> 'draft'
   );

INSERT INTO public.schema_migrations (name) VALUES ('project_commission_migration')
  ON CONFLICT (name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
