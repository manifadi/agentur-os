'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { ImpersonationSession } from '../../types';
import { toast } from 'sonner';

export default function ImpersonationBanner() {
    const [session, setSession] = useState<ImpersonationSession | null>(null);
    const [stopping, setStopping] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const check = async () => {
            const { data } = await supabase.rpc('get_active_impersonation');
            if (cancelled) return;
            if (data && data.length > 0) setSession(data[0] as ImpersonationSession);
            else setSession(null);
        };
        check();
        const interval = setInterval(check, 60_000);
        return () => { cancelled = true; clearInterval(interval); };
    }, []);

    const stop = async () => {
        setStopping(true);
        const { error } = await supabase.rpc('stop_impersonation');
        if (error) {
            toast.error('Fehler: ' + error.message);
            setStopping(false);
            return;
        }
        window.location.href = '/admin';
    };

    if (!session) return null;

    const expiresIn = Math.max(0, Math.round((new Date(session.expires_at).getTime() - Date.now()) / 60_000));

    return (
        <div className="fixed top-0 left-0 right-0 z-[130] flex items-center justify-center gap-4 h-10 px-4 text-[13px]" style={{ background: 'var(--color-warning-subtle)', color: 'var(--color-warning-text)', borderBottom: '1px solid var(--color-warning-border)' }}>
            <span className="truncate">Support-Zugriff auf <strong className="font-semibold">{session.target_org_name}</strong>{expiresIn > 0 && `, noch ${expiresIn} Min.`}</span>
            <button type="button" onClick={stop} disabled={stopping} className="font-semibold underline underline-offset-2 disabled:opacity-50">Beenden</button>
        </div>
    );
}
