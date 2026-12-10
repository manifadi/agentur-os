'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../../components/AuthCard';
import { supabase } from '../../supabaseClient';

export default function AuthCallbackPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [error, setError] = useState(false);

    useEffect(() => {
        let handled = false;

        // Einladung / Magic-Link: hat der User schon ein Passwort?
        // Falls nicht (frisch eingeladen) → erst Passwort festlegen, sonst Onboarding.
        const routeBySession = async (session: any) => {
            if (handled || !session) return;
            handled = true;

            // org macht den Link eindeutig einer Agentur zuordenbar (Multi-Org-
            // Mitgliedschaft) — vor dem Weiterleiten als aktive Org setzen, damit
            // RLS-Queries auf /set-password (agency_settings fürs Branding) und
            // danach direkt die richtige Organisation treffen.
            const org = searchParams.get('org');
            if (org) {
                try { await supabase.rpc('switch_active_organization', { p_org_id: org }); }
                catch { /* best-effort — get_my_organization_id() fällt sonst auf eine bestehende Mitgliedschaft zurück */ }
            }

            const pwSet = session.user?.user_metadata?.password_set;
            router.replace(pwSet ? '/onboarding' : `/set-password${org ? `?org=${org}` : ''}`);
        };

        // PKCE-Variante (falls jemals client-seitig initiiert)
        const code = searchParams.get('code');
        if (code) {
            supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
                if (error) {
                    setError(true);
                    return;
                }
                routeBySession(data.session);
            });
        }

        // Implicit/Hash-Link (Standard bei server-seitig erzeugten Links): die Session
        // wird automatisch aus dem URL-Hash erkannt → über Event + aktuellen Stand abgreifen.
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
            // Entkoppelt: Supabase-Aufrufe direkt im Auth-Callback warten auf eine
            // Sperre, die erst nach dem Callback frei wird → Einladung hängt ewig.
            setTimeout(() => routeBySession(session), 0);
        });
        supabase.auth.getSession().then(({ data: { session } }) => routeBySession(session));

        const timeout = setTimeout(() => {
            if (!handled) setError(true);
        }, 8000);

        return () => { subscription.unsubscribe(); clearTimeout(timeout); };
    }, []);

    if (error) {
        return (
            <AuthCard title={t('auth.linkInvalid')} subtitle={t('auth.linkInvalidText')}>
                <button type="button" onClick={() => router.push('/')} className="btn-dark w-full">{t('auth.toLogin')}</button>
            </AuthCard>
        );
    }

    return <div className="min-h-screen flex items-center justify-center text-[13px] text-text-muted" style={{ background: 'var(--bg-app)' }}>{t('auth.linking')}</div>;
}
