import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../supabaseClient';
import { Lock, Check } from 'lucide-react';

interface ResetPasswordProps {
    // 'reset' = Passwort vergessen (Recovery-Link), 'setup' = erstes Passwort nach Einladung
    mode?: 'reset' | 'setup';
}

interface AgencyBranding {
    company_name: string | null;
    logo_url: string | null;
}

export default function ResetPassword({ mode = 'reset' }: ResetPasswordProps) {
    const searchParams = useSearchParams();
    const org = searchParams.get('org');

    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [msg, setMsg] = useState('');
    const [msgType, setMsgType] = useState<'error' | 'success'>('error');
    const [isDone, setIsDone] = useState(false);
    const [branding, setBranding] = useState<AgencyBranding | null>(null);

    const isSetup = mode === 'setup';

    // Twin-Branding: welcher Agentur der Einladungs-Link gehört, damit auf einen
    // Blick klar ist, wo man sich gerade anmeldet — der ?org-Parameter kommt vom
    // Invite-Link (siehe app/api/invite/route.ts) und wurde in /auth/callback
    // bereits als aktive Organisation gesetzt, RLS matched hier also korrekt.
    useEffect(() => {
        if (!isSetup || !org) return;
        supabase.from('agency_settings').select('company_name, logo_url').eq('organization_id', org).maybeSingle()
            .then(({ data }) => { if (data) setBranding(data); });
    }, [isSetup, org]);
    const title = isSetup ? 'Passwort festlegen' : 'Neues Passwort';
    const subtitle = isSetup
        ? 'Lege ein Passwort für deinen Account fest, damit du dich künftig direkt anmelden kannst.'
        : 'Gib dein neues Passwort ein';
    const submitLabel = isSetup ? 'Passwort festlegen' : 'Passwort speichern';

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password !== confirmPassword) {
            setMsg('Passwörter stimmen nicht überein');
            setMsgType('error');
            return;
        }
        if (password.length < 6) {
            setMsg('Das Passwort muss mindestens 6 Zeichen lang sein.');
            setMsgType('error');
            return;
        }

        setLoading(true);
        setMsg('');
        // password_set merkt sich, dass ein Passwort existiert → kein erneuter Setup-Prompt
        const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } });

        if (error) {
            setMsg(error.message);
            setMsgType('error');
        } else {
            setMsg(isSetup ? 'Passwort festgelegt!' : 'Passwort erfolgreich geändert!');
            setMsgType('success');
            setIsDone(true);
            setTimeout(() => {
                // Nach Setup zur App (Onboarding verknüpft ggf. den Mitarbeiter), nach Reset zum Login
                window.location.href = isSetup ? '/onboarding' : '/';
            }, 1500);
        }
        setLoading(false);
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-subtle font-sans p-4">
            <div className="bg-surface p-8 rounded-2xl shadow-xl w-full max-w-sm border border-default">
                {isSetup && org ? (
                    <div className="flex items-center justify-center gap-3 mb-6">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/vela-logo.svg" alt="Vela" className="w-9 h-9 dark:invert" />
                        <div className="w-px h-8" style={{ background: 'var(--border-subtle)' }} />
                        <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center overflow-hidden shrink-0"
                            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}
                        >
                            {branding?.logo_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={branding.logo_url} alt="" className="w-full h-full object-contain p-1.5" />
                            ) : (
                                <span className="text-[13px] font-bold" style={{ color: 'var(--text-secondary)' }}>
                                    {(branding?.company_name || '?').slice(0, 1).toUpperCase()}
                                </span>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="flex justify-center mb-6">
                        <div className="w-12 h-12 bg-text-primary rounded-xl flex items-center justify-center text-surface">
                            {isDone ? <Check size={24} /> : <Lock size={24} />}
                        </div>
                    </div>
                )}
                <h1 className="text-2xl font-bold text-center mb-1 text-text-primary">{title}</h1>
                <p className="text-center text-text-secondary text-sm mb-8">
                    {subtitle}
                </p>

                {!isDone ? (
                    <form onSubmit={handleReset} className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-text-muted uppercase mb-1">Neues Passwort</label>
                            <input
                                type="password"
                                required
                                minLength={6}
                                className="w-full rounded-xl border-default text-sm py-2.5 px-3 bg-subtle text-text-primary outline-none focus:ring-2 focus:ring-accent transition"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-text-muted uppercase mb-1">Passwort bestätigen</label>
                            <input
                                type="password"
                                required
                                minLength={6}
                                className="w-full rounded-xl border-default text-sm py-2.5 px-3 bg-subtle text-text-primary outline-none focus:ring-2 focus:ring-accent transition"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                        </div>

                        {msg && (
                            <div className={`text-xs text-center px-2 py-1.5 rounded-xl ${msgType === 'success' ? 'bg-green-500/10 text-green-500' : 'text-red-500'}`}>
                                {msg}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-2.5 rounded-xl bg-text-primary text-surface text-sm font-medium hover:opacity-90 shadow-lg disabled:opacity-50 transition"
                        >
                            {loading ? 'Speichere...' : submitLabel}
                        </button>
                    </form>
                ) : (
                    <div className="text-center py-4">
                        <div className="text-green-500 font-medium mb-2">Erfolgreich!</div>
                        <p className="text-text-secondary text-sm text-center">
                            {isSetup ? 'Du wirst weitergeleitet...' : 'Du wirst zum Login weitergeleitet...'}
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
