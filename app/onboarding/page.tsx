'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard';
import { supabase } from '../supabaseClient';
import { useApp } from '../context/AppContext';

// Geschlossene Testphase: Zugang ausschließlich per Einladung. Diese Seite ist nur
// noch eine Durchgangsstation:
//   • Eingeladene Accounts werden mit ihrem Mitarbeiter-Eintrag verknüpft → Dashboard.
//   • Accounts ohne Agentur sehen einen klaren Hinweis (kein Self-Service mehr).
type Status = 'checking' | 'linking' | 'noaccess';

export default function OnboardingPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const { session, currentUser, fetchData } = useApp();

    const [status, setStatus] = useState<Status>('checking');

    // ── Auto-detect: hat dieser Account schon eine Agentur? ───────
    const detect = useCallback(async () => {
        if (!session?.user?.email) return;
        setStatus('checking');

        // Schon im Kontext bekannt? → Dashboard
        if (currentUser) { router.replace('/dashboard'); return; }

        // Account zuverlässig mit dem Mitarbeiter-Eintrag verknüpfen — serverseitig
        // über den Service-Role-Key. Unabhängig von der link_invited_employee-RPC
        // (muss manuell deployed sein) und vom generateLink-user-Feld (bei magiclink
        // nicht immer vorhanden). Das war die Ursache, warum Eingeladene auf dem
        // "Kein Zugang"-Screen landeten.
        setStatus('linking');
        try {
            const res = await fetch('/api/link-account', {
                method: 'POST',
                headers: { Authorization: `Bearer ${session.access_token ?? ''}` },
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.linked) {
                // Erst laden, sonst schickt die App-Shell sofort wieder hierher zurück.
                await fetchData();
                router.replace('/dashboard');
                return;
            }
        } catch {
            // Netzwerkfehler → unten via RLS-Query gegenprüfen
        }

        // Fallback: bereits verknüpft? Dann ist der Eintrag via RLS sichtbar.
        const { data: empRow } = await supabase
            .from('employees').select('id').eq('user_id', session.user.id).limit(1).maybeSingle();
        if (empRow) { await fetchData(); router.replace('/dashboard'); return; }

        // Kein Mitarbeiter-Eintrag → kein Zugang (Einladung-only).
        setStatus('noaccess');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.user?.id, currentUser?.id, fetchData, router]);

    useEffect(() => { detect(); }, [detect]);

    const handleLogout = async () => {
        await supabase.auth.signOut();
        router.push('/');
    };

    if (status !== 'noaccess') {
        return <div className="min-h-screen flex items-center justify-center text-[13px] text-text-muted" style={{ background: 'var(--bg-app)' }}>{t(status === 'linking' ? 'auth.linking' : 'common.loading')}</div>;
    }

    return (
        <AuthCard title={t('auth.noAccess')} subtitle={t('auth.noAccessText')} footer={t('auth.signedInAs', { email: session?.user?.email })}>
            <div className="space-y-2">
                <button type="button" onClick={() => detect()} className="btn-dark w-full">{t('auth.checkAgain')}</button>
                <button type="button" onClick={handleLogout} className="btn-ghost w-full min-h-[36px]">{t('auth.signOut')}</button>
            </div>
        </AuthCard>
    );
}
