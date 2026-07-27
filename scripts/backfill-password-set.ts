/**
 * Einmaliges Backfill für die neue Passwort-Pflicht-Prüfung (ClientAppShell-Gatekeeper).
 *
 * Setzt user_metadata.password_set = true für alle Auth-User, die sich bereits
 * mindestens einmal eingeloggt haben (last_sign_in_at gesetzt) — die haben zwangsläufig
 * schon ein Passwort. Nur echte, noch nie eingeloggte Invite-User bleiben ungeflaggt
 * und werden vom Gatekeeper korrekt zu /set-password geschickt.
 *
 * Nutzung:
 *   npx tsx scripts/backfill-password-set.ts
 */
import { createClient } from '@supabase/supabase-js';

const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseUrl = process.env.SUPABASE_URL ?? 'https://lkyqohkdxmchrjicvurn.supabase.co';

if (!serviceRoleKey) {
    console.error('SUPABASE_SERVICE_ROLE_KEY nicht gesetzt. Abbruch.');
    process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
    let page = 1;
    const perPage = 200;
    let updated = 0;
    let skippedAlreadySet = 0;
    let skippedNeverLoggedIn = 0;

    while (true) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) throw error;
        if (data.users.length === 0) break;

        for (const user of data.users) {
            if (user.user_metadata?.password_set === true) {
                skippedAlreadySet++;
                continue;
            }
            if (!user.last_sign_in_at) {
                skippedNeverLoggedIn++;
                console.log(`  übersprungen (nie eingeloggt, bleibt passwortpflichtig): ${user.email}`);
                continue;
            }

            const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
                user_metadata: { ...user.user_metadata, password_set: true },
            });
            if (updateErr) {
                console.error(`  Fehler bei ${user.email}: ${updateErr.message}`);
                continue;
            }
            updated++;
            console.log(`  geflaggt: ${user.email}`);
        }

        page++;
    }

    console.log(`\nFertig — ${updated} User geflaggt, ${skippedAlreadySet} bereits gesetzt, ${skippedNeverLoggedIn} bleiben passwortpflichtig. ✓`);
}

main().catch(e => { console.error(e); process.exit(1); });
