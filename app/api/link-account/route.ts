import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Verknüpft den eingeloggten Account zuverlässig mit seinen Mitarbeiter-Einträgen.
//
// Läuft mit dem Service-Role-Key (umgeht RLS):
// - liest den User aus dem mitgeschickten Access-Token (id + email)
// - verknüpft ALLE offenen Mitarbeiter-Zeilen dieser E-Mail (Multi-Org: eine
//   E-Mail kann in mehreren Agenturen eingeladen sein — jede offene Einladung
//   ist eine eigene, gültige Org-Mitgliedschaft und wird verknüpft)
// - pro Organisation wird dabei nur EINE Zeile verknüpft, überzählige
//   unverknüpfte Duplikat-Zeilen (aus Alt-Tests) derselben Org werden
//   best-effort aufgeräumt, damit .single()-Queries nicht an Mehrfachzeilen
//   scheitern (406)
// - ist noch keine aktive Organisation gewählt (user_active_organization leer),
//   wird die erste verknüpfte Org als aktiv gesetzt — sonst bliebe
//   get_my_organization_id() im undefinierten Fallback-Pfad hängen
//
// Ersetzt die fragile Kette aus link_invited_employee-RPC (muss manuell deployed
// sein, kollidierte bei Duplikaten mit dem alten user_id-Unique-Constraint → 409)
// und dem generateLink-user-Feld (bei magiclink nicht immer vorhanden).
export async function POST(req: NextRequest) {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.SUPABASE_URL ?? 'https://lkyqohkdxmchrjicvurn.supabase.co';

    if (!serviceRoleKey) {
        return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY ist nicht gesetzt.' }, { status: 500 });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    try {
        const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
        if (!token) {
            return NextResponse.json({ error: 'Nicht authentifiziert.' }, { status: 401 });
        }

        const { data: { user }, error: userErr } = await admin.auth.getUser(token);
        if (userErr || !user?.email) {
            return NextResponse.json({ error: 'Sitzung ungültig.' }, { status: 401 });
        }

        const email = user.email.trim().toLowerCase();
        const linkedOrgIds = new Set<string>();

        // 1) Bereits verknüpfte Orgs — je eine Zeile pro Org (unique user_id+org).
        const { data: alreadyLinked } = await admin
            .from('employees')
            .select('organization_id')
            .eq('user_id', user.id);

        for (const row of alreadyLinked || []) {
            if (!row.organization_id) continue;
            linkedOrgIds.add(row.organization_id);
            // Aufräumen: überzählige, nie aktivierte Einladungs-Duplikate derselben
            // E-Mail entfernen — NUR in dieser Organisation (sonst löscht man
            // offene Einladungen fremder Agenturen mit gleicher E-Mail).
            await admin.from('employees').delete()
                .ilike('email', email).is('user_id', null)
                .eq('organization_id', row.organization_id);
        }

        // 2) Offene Zeilen dieser E-Mail über ALLE Orgs — pro Org genau eine verknüpfen.
        const { data: candidates } = await admin
            .from('employees')
            .select('id, organization_id')
            .ilike('email', email)
            .is('user_id', null)
            .order('id', { ascending: true });

        const seenOrgs = new Set<string>();
        for (const candidate of candidates || []) {
            if (!candidate.organization_id || seenOrgs.has(candidate.organization_id)) continue;
            seenOrgs.add(candidate.organization_id);

            // Nur diese eine Zeile verknüpfen (gezielt per id → kein Mehrfach-Update-Konflikt).
            const { error: updErr } = await admin
                .from('employees')
                .update({ user_id: user.id })
                .eq('id', candidate.id);

            if (updErr) {
                console.error('[link-account] update failed:', updErr);
                continue;
            }
            linkedOrgIds.add(candidate.organization_id);

            // Verbleibende offene Duplikate dieser E-Mail in DERSELBEN Organisation
            // aufräumen (kein Cross-Tenant-Delete).
            await admin.from('employees').delete()
                .ilike('email', email).is('user_id', null)
                .eq('organization_id', candidate.organization_id);
        }

        if (linkedOrgIds.size === 0) {
            return NextResponse.json({ linked: false, organizationId: null, organizationIds: [] });
        }

        // 3) Aktive Org sicherstellen — falls noch keine gewählt wurde, die erste setzen.
        // Direktes Upsert statt RPC: switch_active_organization() prüft intern auth.uid(),
        // das im Service-Role-Kontext leer ist. RLS erlaubt hier ohnehin nur SELECT für
        // den User selbst — der Service-Role-Key umgeht das für diesen gezielten Schreibzugriff.
        const { data: activeRow } = await admin
            .from('user_active_organization')
            .select('organization_id')
            .eq('user_id', user.id)
            .maybeSingle();

        if (!activeRow) {
            const firstOrgId = linkedOrgIds.values().next().value;
            await admin.from('user_active_organization').upsert({
                user_id: user.id,
                organization_id: firstOrgId,
                updated_at: new Date().toISOString(),
            });
        }

        const organizationIds = Array.from(linkedOrgIds);
        return NextResponse.json({ linked: true, organizationId: organizationIds[0], organizationIds });
    } catch (e: any) {
        console.error('[link-account] error:', e);
        return NextResponse.json({ error: 'Server-Fehler: ' + (e?.message || String(e)) }, { status: 500 });
    }
}
