'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { ClientContact } from '../../types';

const LABEL = 'block mb-2 text-[12px] font-medium text-text-muted';

/** Ansprechperson anlegen oder bearbeiten. Wirft `onSave`, bleibt der Dialog offen. */
export default function ContactModal({ isOpen, onClose, onSave, contact }: {
    isOpen: boolean;
    onClose: () => void;
    onSave: (contact: Partial<ClientContact>) => Promise<void>;
    contact?: Partial<ClientContact> | null;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState<Partial<ClientContact>>({});
    const [saving, setSaving] = useState(false);

    useEffect(() => { setForm(contact ?? {}); }, [contact, isOpen]);
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!form.name?.trim()) { toast.error(t('clients.nameMissing')); return; }
        setSaving(true);
        try { await onSave({ ...form, name: form.name.trim() }); onClose(); }
        catch (err) { console.error('[Kontakt]', err); toast.error(t('clients.contactError')); }
        setSaving(false);
    };
    const field = (f: 'name' | 'role' | 'email' | 'phone', props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <label className="block min-w-0"><span className={LABEL}>{t(`clients.contactField.${f}`)}</span>
            <input {...props} value={form[f] ?? ''} onChange={e => setForm(v => ({ ...v, [f]: e.target.value }))} className="input-field" />
        </label>
    );
    const title = t(contact?.id ? 'clients.contactEdit' : 'clients.contactNew');

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-surface border border-default shadow-2xl p-7 space-y-5">
                <div className="flex items-center justify-between">
                    <h2 className="ds-title">{title}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                {field('name', { autoFocus: true, required: true })}
                <div title={t('clients.salutationHint')}>
                    <span className={LABEL}>{t('clients.salutation')}</span>
                    <div className="flex gap-2" role="radiogroup" aria-label={t('clients.salutation')}>
                        {([null, 'frau', 'herr'] as const).map(s => {
                            const on = (form.salutation ?? null) === s;
                            return <button key={s ?? 'none'} type="button" role="radio" aria-checked={on} onClick={() => setForm(v => ({ ...v, salutation: s }))} className={`filter-pill ${on ? 'active' : ''}`}>{t(`clients.salutations.${s ?? 'none'}`)}</button>;
                        })}
                    </div>
                </div>
                {field('role')}
                {field('email', { type: 'email' })}
                {field('phone', { type: 'tel' })}
                <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
                    <button type="submit" disabled={saving} className="btn-dark h-10">{t('common.save')}</button>
                </div>
            </form>
        </div>,
        document.body,
    );
}
