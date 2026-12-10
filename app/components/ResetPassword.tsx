'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { supabase } from '../supabaseClient';
import { AuthCard, AuthField } from './AuthCard';

interface ResetPasswordProps {
    // 'reset' = Passwort vergessen (Recovery-Link), 'setup' = erstes Passwort nach Einladung
    mode?: 'reset' | 'setup';
}

const MIN_LENGTH = 8;
const LINK_TIMEOUT_MS = 5000;

export default function ResetPassword({ mode = 'reset' }: ResetPasswordProps) {
    const { t } = useTranslation();
    const org = useSearchParams().get('org');
    const isSetup = mode === 'setup';

    const [link, setLink] = useState<'checking' | 'valid' | 'invalid'>('checking');
    const [password, setPassword] = useState('');
    const [repeat, setRepeat] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [branding, setBranding] = useState<{ company_name: string | null; logo_url: string | null } | null>(null);

    // Ohne Session lässt sich kein Passwort setzen. Abgelaufene Links früh und
    // verständlich melden, statt erst nach dem Absenden mit einem Fehler.
    useEffect(() => {
        if (/error(_code)?=/.test(window.location.hash)) { setLink('invalid'); return; }
        const accept = (session: any) => { if (session) setLink('valid'); };
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_e: any, session: any) => accept(session));
        supabase.auth.getSession().then(({ data }: any) => accept(data.session));
        const timeout = setTimeout(() => setLink(s => (s === 'checking' ? 'invalid' : s)), LINK_TIMEOUT_MS);
        return () => { subscription.unsubscribe(); clearTimeout(timeout); };
    }, []);

    // Zeigt beim Einrichten, zu welcher Agentur die Einladung gehört (?org kommt
    // aus app/api/invite und ist in /auth/callback schon als aktive Org gesetzt).
    useEffect(() => {
        if (!isSetup || !org || link !== 'valid') return;
        supabase.from('agency_settings').select('company_name, logo_url').eq('organization_id', org).maybeSingle()
            .then(({ data }: any) => { if (data) setBranding(data); });
    }, [isSetup, org, link]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < MIN_LENGTH) { setError(t('auth.errShort')); return; }
        if (password !== repeat) { setError(t('auth.errMismatch')); return; }

        setBusy(true);
        setError('');
        // password_set merkt sich, dass ein Passwort existiert → kein erneuter Setup-Prompt
        const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } });
        setBusy(false);
        if (error) {
            const same = (error as any).code === 'same_password';
            setError(same ? t('auth.errSame') : `${t('auth.errSave')} ${error.message}`);
            return;
        }
        setDone(true);
        // Die Session ist bereits aktiv, es braucht keinen weiteren Login.
        setTimeout(() => { window.location.href = isSetup ? '/onboarding' : '/dashboard'; }, 900);
    };

    const logo = branding?.logo_url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={branding.logo_url} alt={branding.company_name ?? ''} className="h-10 max-w-[160px] object-contain" />
        : undefined;

    if (link === 'checking') {
        return <AuthCard title={t('auth.checkingLink')}><div className="h-1 rounded-full animate-pulse" style={{ background: 'var(--bg-hover)' }} /></AuthCard>;
    }
    if (link === 'invalid') {
        return (
            <AuthCard title={t('auth.linkInvalidTitle')} subtitle={t('auth.linkInvalidText')}>
                <a href="/" className="btn-dark w-full h-11">{t('auth.backToLogin')}</a>
            </AuthCard>
        );
    }
    if (done) {
        return <AuthCard logo={logo} title={t('auth.passwordSaved')} subtitle={t('auth.redirecting')}><span /></AuthCard>;
    }

    return (
        <AuthCard
            logo={logo}
            title={t(isSetup ? 'auth.setupTitle' : 'auth.resetTitle')}
            subtitle={[branding?.company_name, t(isSetup ? 'auth.setupText' : 'auth.resetText')].filter(Boolean).join(' · ')}
        >
            <form onSubmit={handleSubmit} className="space-y-5">
                <AuthField
                    label={t('auth.newPassword')} type="password" name="new-password" autoComplete="new-password" required autoFocus
                    hint={t('auth.passwordHint')} value={password} onChange={e => { setPassword(e.target.value); setError(''); }}
                />
                <AuthField
                    label={t('auth.repeatPassword')} type="password" name="repeat-password" autoComplete="new-password" required
                    error={error} value={repeat} onChange={e => { setRepeat(e.target.value); setError(''); }}
                />
                <button type="submit" disabled={busy} className="btn-dark w-full h-11">{t(busy ? 'auth.saving' : 'auth.savePassword')}</button>
            </form>
        </AuthCard>
    );
}
