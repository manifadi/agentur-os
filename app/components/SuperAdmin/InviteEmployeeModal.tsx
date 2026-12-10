'use client';

import React, { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from 'sonner';
import Checkbox from '../UI/Checkbox';
import Dialog from '../UI/Dialog';
import { Field, GhostButton, Notice, PrimaryButton } from './AdminUI';

interface InviteEmployeeModalProps {
    orgId: string;
    orgName: string;
    currentCount: number;
    maxAllowed?: number | null;
    onClose: () => void;
    onSuccess: () => void;
}

export default function InviteEmployeeModal({
    orgId, orgName, currentCount, maxAllowed, onClose, onSuccess,
}: InviteEmployeeModalProps) {
    const [name, setName]   = useState('');
    const [email, setEmail] = useState('');
    const [role, setRole]   = useState<'admin' | 'user'>('user');
    const [sendMagicLink, setSendMagicLink] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    const atLimit = maxAllowed != null && currentCount >= maxAllowed;
    const isValid = email.includes('@') && !atLimit;

    const handleSubmit = async () => {
        if (!isValid || submitting) return;
        setSubmitting(true);

        const finalName = name.trim() || email.split('@')[0];
        // Anlegen + Audit + Limit-Check über die RPC (Super-Admin-geschützt)
        const { error } = await supabase.rpc('invite_employee_to_org', {
            p_org_id: orgId,
            p_name:   finalName,
            p_email:  email.trim(),
            p_role:   role,
        });

        if (error) {
            toast.error('Fehler: ' + error.message);
            setSubmitting(false);
            return;
        }

        if (sendMagicLink) {
            // Login-Link wird server-seitig erzeugt und als gebrandete Mail über Resend versendet
            const { data: { session } } = await supabase.auth.getSession();
            const res = await fetch('/api/invite', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({ email: email.trim(), name: finalName, organizationId: orgId, role }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) toast.warning('Mitarbeiter angelegt, aber Mail fehlgeschlagen: ' + (data.error || res.statusText));
            else toast.success(`Einladung an ${email.trim()} verschickt.`);
        } else {
            toast.success(`Mitarbeiter ${email.trim()} angelegt.`);
        }

        onSuccess();
        onClose();
    };

    return (
        <Dialog
            title="Person einladen" onClose={onClose} onSubmit={handleSubmit} dismissable={!submitting} className="space-y-5"
            footer={<>
                <GhostButton onClick={onClose} disabled={submitting}>Abbrechen</GhostButton>
                <PrimaryButton type="submit" disabled={!isValid || submitting}>Einladen</PrimaryButton>
            </>}
        >
            {atLimit && <Notice tone="danger">Bei {orgName} sind alle {maxAllowed} Plätze belegt. Erhöhe zuerst das Limit in den Stammdaten.</Notice>}
            <Field label="E-Mail"><input autoFocus type="email" className="input-field" disabled={atLimit} value={email} onChange={e => setEmail(e.target.value)} /></Field>
            <Field label="Name (optional)"><input className="input-field" disabled={atLimit} value={name} onChange={e => setName(e.target.value)} /></Field>
            <Field label="Rolle">
                <select className="input-field" disabled={atLimit} value={role} onChange={e => setRole(e.target.value as 'admin' | 'user')}>
                    <option value="user">Mitarbeiter</option>
                    <option value="admin">Admin</option>
                </select>
            </Field>
            <button type="button" role="checkbox" aria-checked={sendMagicLink} disabled={atLimit} onClick={() => setSendMagicLink(v => !v)} className="flex items-center gap-3 text-[13px] text-text-primary"><Checkbox checked={sendMagicLink} size={18} /> Login-Link sofort per E-Mail senden</button>
        </Dialog>
    );
}
