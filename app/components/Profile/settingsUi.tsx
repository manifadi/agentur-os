import React from 'react';
import { useTranslation } from 'react-i18next';

/** Ein Bereich der Einstellungen: Titel, höchstens ein Hinweis, rechts optional die Aktion. */
export function SettingsSection({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-7">
                <div className="max-w-xl">
                    <h2 className="ds-heading">{title}</h2>
                    {hint && <p className="ds-callout mt-1 !text-text-muted">{hint}</p>}
                </div>
                {action}
            </div>
            {children}
        </>
    );
}

export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
    return (
        <section className="py-7 first:pt-0 last:pb-0 border-t border-default first:border-0">
            {title && <h3 className="section-header-label mb-4">{title}</h3>}
            {children}
        </section>
    );
}

/** Zeile mit Bezeichnung links und Bedienelement rechts. */
export function Row({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 min-h-[56px] py-2.5 border-t border-subtle first:border-0">
            <div className="min-w-0">
                <div className="text-[14px] text-text-primary">{title}</div>
                {sub && <div className="text-[12px] text-text-muted">{sub}</div>}
            </div>
            {children}
        </div>
    );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
    return <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} disabled={disabled} onClick={onChange} className="switch disabled:opacity-50" />;
}

export function SaveButton({ onClick, loading, saved }: { onClick: () => void; loading: boolean; saved: boolean }) {
    const { t } = useTranslation();
    return <button type="button" onClick={onClick} disabled={loading} className="btn-dark">{t(saved ? 'common.saved' : 'common.save')}</button>;
}
