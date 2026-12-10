'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { AuthCard, AuthField } from './AuthCard';

// Zugang nur per Einladung — bewusst keine Selbst-Registrierung.

interface LoginScreenProps {
    isAddingAccount?: boolean;
    onCancel?: () => void;
}

type ErrorKey = 'errInvalid' | 'errUnconfirmed' | 'errRate' | 'errNetwork' | 'errGeneric';

function errorKey(error: { message: string; status?: number; name?: string }): ErrorKey {
    const msg = error.message.toLowerCase();
    if (msg.includes('invalid login') || msg.includes('invalid credentials')) return 'errInvalid';
    if (msg.includes('not confirmed')) return 'errUnconfirmed';
    if (error.status === 429 || msg.includes('rate limit')) return 'errRate';
    if (error.name === 'AuthRetryableFetchError' || msg.includes('fetch')) return 'errNetwork';
    return 'errGeneric';
}

export default function LoginScreen({ isAddingAccount = false, onCancel }: LoginScreenProps) {
    const { t } = useTranslation();
    const [mode, setMode] = useState<'login' | 'forgot'>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [sent, setSent] = useState(false);

    const switchMode = (next: 'login' | 'forgot') => { setMode(next); setError(''); setSent(false); };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        setBusy(false);
        if (error) setError(t(`auth.${errorKey(error)}`));
        else if (isAddingAccount) onCancel?.(); // Overlay schließen, auch bei erneutem Login desselben Accounts
    };

    const handleForgot = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        // Der Server antwortet bei unbekannter Adresse ebenfalls mit OK. Ein Fehlerstatus
        // heißt also wirklich: Der Versand klappt nicht.
        const res = await fetch('/api/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim() }),
        }).catch(() => null);
        setBusy(false);
        if (res?.ok) setSent(true);
        else setError(t(res ? 'auth.sendError' : 'auth.errNetwork'));
    };

    const back = (label: string, onClick: () => void) => (
        <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 hover:text-text-primary transition-colors">
            <ArrowLeft size={13} /> {label}
        </button>
    );

    if (mode === 'forgot') {
        return (
            <AuthCard title={t('auth.forgotTitle')} subtitle={t('auth.forgotText')} footer={back(t('auth.backToLogin'), () => switchMode('login'))}>
                {sent ? (
                    <p role="status" className="text-[13px] leading-relaxed p-4 rounded-xl bg-success-subtle text-success-text">{t('auth.linkSent')}</p>
                ) : (
                    <form onSubmit={handleForgot} className="space-y-5">
                        <AuthField
                            label={t('auth.email')} type="email" name="email" autoComplete="username" required autoFocus
                            value={email} error={error} onChange={e => { setEmail(e.target.value); setError(''); }}
                        />
                        <button type="submit" disabled={busy} className="btn-dark w-full h-11">{t(busy ? 'auth.sending' : 'auth.sendLink')}</button>
                    </form>
                )}
            </AuthCard>
        );
    }

    return (
        <AuthCard
            title={t(isAddingAccount ? 'auth.addTitle' : 'auth.title')}
            subtitle={t(isAddingAccount ? 'auth.addSubtitle' : 'auth.subtitle')}
            footer={isAddingAccount && onCancel ? back(t('common.back'), onCancel) : t('auth.inviteOnly')}
        >
            <form onSubmit={handleLogin} className="space-y-5">
                <AuthField
                    label={t('auth.email')} type="email" name="email" autoComplete="username" required autoFocus
                    value={email} onChange={e => { setEmail(e.target.value); setError(''); }}
                />
                <AuthField
                    label={t('auth.password')} type="password" name="password" autoComplete="current-password" required
                    value={password} error={error} onChange={e => { setPassword(e.target.value); setError(''); }}
                />
                <button type="submit" disabled={busy} className="btn-dark w-full h-11">{t(busy ? 'auth.loggingIn' : 'auth.login')}</button>
                <button type="button" onClick={() => switchMode('forgot')} className="block mx-auto text-[12px] text-text-muted hover:text-text-primary transition-colors">
                    {t('auth.forgot')}
                </button>
            </form>
        </AuthCard>
    );
}
