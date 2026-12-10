'use client';

import React from 'react';
import { Search } from 'lucide-react';
import ClientLogo from '../UI/ClientLogo';

// Bausteine des Super-Admin-Bereichs. Aussehen kommt aus globals.css, hier steht nur die Zusammensetzung.

export { Field } from '../UI/Dialog';

export const HEAD = 'section-header-label h-11 px-3 whitespace-nowrap text-left';

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
    return <div className="page-head"><h1 className="ds-display">{title}</h1>{action && <div className="flex flex-wrap gap-2">{action}</div>}</div>;
}

export function Card({ children, className = '', padded = true }: { children: React.ReactNode; className?: string; padded?: boolean }) {
    return <div className={`card ${padded ? 'p-7' : 'overflow-hidden'} ${className}`}>{children}</div>;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;
const button = (base: string) => function Button({ className = '', type = 'button', ...props }: ButtonProps) {
    return <button type={type} className={`${base} disabled:opacity-40 ${className}`} {...props} />;
};
export const PrimaryButton = button('btn-dark');
export const SecondaryButton = button('btn-secondary');
export const DangerButton = button('btn-danger');
export const GhostButton = button('btn-ghost px-4');

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
    return (
        <div className="relative w-full max-w-[320px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input className="input-field !pl-9" placeholder={placeholder} aria-label={placeholder} value={value} onChange={e => onChange(e.target.value)} />
        </div>
    );
}

/** Agentur mit Zeichen, Name und einer Zusatzzeile. */
export function OrgCell({ name, sub }: { name: string; sub?: React.ReactNode }) {
    return (
        <span className="flex items-center gap-3 min-w-0">
            <ClientLogo name={name} size={32} />
            <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium text-text-primary">{name}</span>
                {sub && <span className="block truncate text-[12px] text-text-muted">{sub}</span>}
            </span>
        </span>
    );
}

export function Notice({ tone = 'warning', children }: { tone?: 'warning' | 'danger'; children: React.ReactNode }) {
    return <div role="alert" className="px-4 py-3 rounded-sm text-[13px]" style={{ background: `var(--color-${tone}-subtle)`, color: `var(--color-${tone}-text)` }}>{children}</div>;
}

/** Zeilen mit Bezeichnung und Wert. */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
    return (
        <dl className="grid grid-cols-2 gap-x-8">
            {items.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5 border-b border-subtle text-[13px]">
                    <dt className="text-text-muted">{label}</dt>
                    <dd className="font-medium tabular-nums text-text-primary">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

const PLAN_LABEL: Record<string, string> = { trial: 'Trial', pro: 'Pro', agency: 'Agency', internal: 'Intern' };
export const planLabel = (plan: string) => PLAN_LABEL[plan] || plan;

const STATUS: Record<string, [string, string]> = {
    active: ['Aktiv', 'badge-success'],
    read_only: ['Nur lesen', 'badge-warning'],
    suspended: ['Gesperrt', 'badge-danger'],
};
export function StatusBadge({ status }: { status: string }) {
    const [label, cls] = STATUS[status] ?? [status, 'badge-default'];
    return <span className={`badge ${cls}`}>{label}</span>;
}

export function EmptyState({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
    return (
        <div className="empty-state">
            <h3 className="empty-state-title">{title}</h3>
            {subtitle && <p className="empty-state-subtitle">{subtitle}</p>}
            {action}
        </div>
    );
}

export const Loading = () => <p className="py-16 text-center text-[13px] text-text-muted">Lädt …</p>;
