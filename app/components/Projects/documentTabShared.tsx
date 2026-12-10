import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { ClientContact, OrganizationTemplate } from '../../types';
import TemplateSelect from '../UI/TemplateSelect';
import { Field } from '../UI/Dialog';

// Gemeinsame Bausteine für Angebot und Rechnung, damit sich beide Tabs gleich anfühlen.

export const eur = (n: number) => new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' }).format(n || 0);

/** Rechte Karte: großer Betrag, Fakten, Aktionen. */
export function SummaryCard({ title, badge, amount, sub, facts, children }: {
    title: string;
    badge?: React.ReactNode;
    amount: number;
    sub?: string;
    facts: [string, string][];
    children?: React.ReactNode;
}) {
    return (
        <aside className="card p-7 xl:sticky xl:top-6">
            <div className="flex items-center justify-between gap-3">
                <h2 className="ds-title">{title}</h2>
                {badge}
            </div>
            <div className="ds-display mt-5 tabular-nums">{eur(amount)}</div>
            {sub && <div className="mt-1 text-[12px] text-text-muted">{sub}</div>}
            <dl className="mt-5">
                {facts.map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-4 min-h-[40px] border-t border-subtle text-[13px]">
                        <dt className="text-text-muted">{label}</dt>
                        <dd className="tabular-nums text-text-primary">{value}</dd>
                    </div>
                ))}
            </dl>
            {children && <div className="mt-5 space-y-2">{children}</div>}
        </aside>
    );
}

/** Empfänger wählen, mit Sprung zum Anlegen einer neuen Person. */
export function ContactField({ label, contacts, value, onChange, onAdd }: { label: string; contacts: ClientContact[]; value: string; onChange: (id: string) => void; onAdd: () => void }) {
    const { t } = useTranslation();
    return (
        <div className="min-w-0">
            <div className="flex items-center justify-between mb-2 text-[12px]">
                <label htmlFor="doc-contact" className="font-medium text-text-muted">{label}</label>
                <button type="button" onClick={onAdd} className="text-text-secondary hover:text-text-primary hover:underline">{t('docs.newContact')}</button>
            </div>
            <select id="doc-contact" className="input-field" value={value} onChange={e => onChange(e.target.value)}>
                <option value="">{t('docs.defaultContact')}</option>
                {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
        </div>
    );
}

/** Einleitung oder Schlusstext mit Vorlagen-Auswahl. */
export function DocText({ type, label, hint, value, onChange, templates, onTemplate }: {
    type: 'intro' | 'outro';
    label: string;
    hint?: string;
    value: string;
    onChange: (v: string) => void;
    templates: OrganizationTemplate[];
    onTemplate: (content: string) => void;
}) {
    const { t } = useTranslation();
    return (
        <div className="relative min-w-0">
            <div className="absolute right-0 -top-1 z-10"><TemplateSelect templates={templates.filter(x => x.type === type)} onSelect={onTemplate} label={t('docs.template')} emptyHint={t('docs.noTemplate')} /></div>
            <Field label={label} hint={hint}>
                <textarea value={value} onChange={e => onChange(e.target.value)} className="input-field h-40 resize-y" />
            </Field>
        </div>
    );
}

/** Dokumentvorschau in voller Größe. */
export function PdfPreview({ title, onClose, footer, children }: { title: string; onClose: () => void; footer: React.ReactNode; children: React.ReactNode }) {
    const { t } = useTranslation();
    const close = React.useRef(onClose);
    close.current = onClose;
    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close.current(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);
    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center lg:p-4 animate-in fade-in duration-200">
            <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-6xl h-full lg:h-[94vh] flex flex-col lg:rounded-2xl bg-surface border border-default shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-7 h-16 shrink-0">
                    <h2 className="ds-title">{title}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <div className="flex-1 min-h-0 bg-subtle">{children}</div>
                <div className="flex justify-end gap-2 px-7 py-4 shrink-0 border-t border-default">{footer}</div>
            </div>
        </div>,
        document.body,
    );
}
