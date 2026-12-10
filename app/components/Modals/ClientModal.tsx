'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { Client } from '../../types';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import ClientLogo from '../UI/ClientLogo';

const FIELDS = ['name', 'full_name', 'address', 'uid_number', 'general_email', 'general_phone', 'website'] as const;
const LABEL = 'block mb-2 text-[12px] font-medium text-text-muted';

/** Kunde anlegen oder bearbeiten. `onSave` wirft bei einem Fehler, dann bleiben die Eingaben stehen. */
export default function ClientModal({ isOpen, onClose, onSave, client }: {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: any) => Promise<void>;
    client?: Client | null;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState<Record<string, string>>({});
    const [logo, setLogo] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const file = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        setForm(Object.fromEntries(FIELDS.map(f => [f, client?.[f] ?? ''])));
        setLogo(client?.logo_url ?? null);
        // Nur beim Öffnen füllen: Live-Updates dürfen Eingaben nicht überschreiben.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, client?.id]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const picked = e.target.files?.[0];
        e.target.value = '';
        if (!picked) return;
        if (!picked.type.startsWith('image/')) { toast.error(t('clients.logoFormat')); return; }
        setBusy(true);
        try { setLogo(await uploadFileToSupabase(picked, 'client-logos')); }
        catch (err) { console.error('[Kunden]', err); toast.error(t('clients.logoError')); }
        setBusy(false);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name?.trim()) { toast.error(t('clients.nameMissing')); return; }
        setBusy(true);
        try {
            await onSave({ ...Object.fromEntries(FIELDS.map(f => [f, form[f]?.trim() || null])), logo_url: logo });
            onClose();
        } catch (err) {
            console.error('[Kunden]', err);
            toast.error(t('clients.saveError'));
        }
        setBusy(false);
    };

    const field = (f: typeof FIELDS[number], props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <label className="block min-w-0"><span className={LABEL}>{t(`clients.field.${f}`)}</span>
            <input {...props} value={form[f] ?? ''} onChange={e => setForm(v => ({ ...v, [f]: e.target.value }))} className="input-field" />
        </label>
    );

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={t(client ? 'clients.editTitle' : 'clients.newTitle')} className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-surface border border-default shadow-2xl p-7 space-y-5">
                <div className="flex items-center justify-between">
                    <h2 className="ds-title">{t(client ? 'clients.editTitle' : 'clients.newTitle')}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <div className="flex items-center gap-4">
                    <input ref={file} type="file" accept="image/*" onChange={upload} className="hidden" />
                    <ClientLogo src={logo} name={form.name} size={56} rounded="rounded-2xl" />
                    <button type="button" disabled={busy} onClick={() => file.current?.click()} className="btn-secondary">{t(logo ? 'clients.logoReplace' : 'clients.logoUpload')}</button>
                    {logo && <button type="button" disabled={busy} onClick={() => setLogo(null)} className="btn-ghost">{t('clients.logoRemove')}</button>}
                </div>
                {field('name', { autoFocus: true, required: true })}
                {field('full_name')}
                <label className="block"><span className={LABEL}>{t('clients.field.address')}</span>
                    <textarea rows={3} value={form.address ?? ''} onChange={e => setForm(v => ({ ...v, address: e.target.value }))} className="input-field resize-none" />
                </label>
                <div className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
                    {field('uid_number')}
                    {field('website')}
                    {field('general_email', { type: 'email' })}
                    {field('general_phone', { type: 'tel' })}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
                    <button type="submit" disabled={busy} className="btn-dark h-10">{t(client ? 'common.save' : 'common.create')}</button>
                </div>
            </form>
        </div>,
        document.body,
    );
}
