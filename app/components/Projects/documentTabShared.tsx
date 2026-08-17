import React, { useState } from 'react';
import { ChevronDown, ChevronRight, LucideIcon } from 'lucide-react';

/**
 * Gemeinsame Bausteine für die Dokument-Tabs (Angebot & Rechnung).
 *
 * Beide Tabs hatten zuvor eigene, leicht abweichende Varianten derselben
 * Elemente (Empfänger-Auswahl, Feld-Label, Abschnitts-Trenner). Das führte zu
 * unterschiedlichen Abständen und Größen auf zwei Screens, die sich eigentlich
 * gleich anfühlen sollen — daher hier einmal zentral.
 */

/** Kompakte Auswahl mit Icon — ersetzt die früheren großen Overlay-Kacheln. */
export function SelectRow({ icon: Icon, label, value, onChange, options, placeholder }: {
    icon: LucideIcon;
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string }[];
    placeholder: string;
}) {
    const current = options.find(o => o.value === value);
    return (
        <label className="relative group flex items-center gap-3 px-3 py-2.5 rounded-xl border border-default bg-subtle hover:border-accent focus-within:border-accent focus-within:bg-surface transition-all cursor-pointer overflow-hidden">
            <select
                value={value}
                onChange={e => onChange(e.target.value)}
                aria-label={label}
                className="absolute inset-0 w-full h-full opacity-0 z-10 cursor-pointer"
            >
                <option value="">{placeholder}</option>
                {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <span className="w-7 h-7 rounded-lg bg-accent-subtle text-accent flex items-center justify-center shrink-0">
                <Icon size={14} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-bold text-text-muted uppercase tracking-wider leading-none mb-1">{label}</span>
                <span className="block text-[13px] font-semibold text-text-primary truncate leading-none">
                    {current?.label || placeholder}
                </span>
            </span>
            <ChevronDown size={14} className="text-text-muted shrink-0" />
        </label>
    );
}

/** Feld-Wrapper: einheitliches Label, optional-Markierung und Hinweiszeile. */
export function Field({ label, optional, hint, children }: {
    label: string;
    optional?: boolean;
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="min-w-0">
            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5">
                {label}
                {optional && <span className="ml-1 normal-case font-medium text-text-placeholder">(optional)</span>}
            </div>
            {children}
            {hint && <div className="text-[11px] text-text-muted mt-1.5 leading-snug">{hint}</div>}
        </div>
    );
}

/** Ruhiger Abschnitts-Trenner — ersetzt die nummerierten Step-Header. */
export function SectionDivider({ label, action }: { label: string; action?: React.ReactNode }) {
    return (
        <div className="flex items-center gap-3 pt-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-text-muted shrink-0">{label}</span>
            <span className="flex-1 h-px bg-[var(--border-default)]" />
            {action}
        </div>
    );
}

/** Aufklappbarer Block für selten gebrauchte / optionale Angaben. */
export function Disclosure({ label, children, defaultOpen = false }: {
    label: string;
    children: React.ReactNode;
    defaultOpen?: boolean;
}) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <div className="rounded-xl border border-default bg-subtle/60 overflow-hidden">
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left hover:bg-hover transition-colors"
            >
                {open ? <ChevronDown size={14} className="text-text-muted shrink-0" /> : <ChevronRight size={14} className="text-text-muted shrink-0" />}
                <span className="text-[12px] font-bold text-text-secondary">{label}</span>
            </button>
            {open && (
                <div className="px-3.5 pb-3.5 pt-1 animate-in fade-in slide-in-from-top-1 duration-150">
                    {children}
                </div>
            )}
        </div>
    );
}

/** Segmentierte Auswahl (Abrechnungstyp) — kompakter als drei große Kacheln. */
export function Segmented<T extends string>({ value, onChange, options }: {
    value: T;
    onChange: (v: T) => void;
    options: { value: T; label: string; hint?: string }[];
}) {
    return (
        <div>
            <div className="segmented-control">
                {options.map(o => (
                    <button
                        key={o.value}
                        type="button"
                        onClick={() => onChange(o.value)}
                        className={`segmented-control-item ${value === o.value ? 'active' : ''}`}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
            {options.find(o => o.value === value)?.hint && (
                <div className="text-[11px] text-text-muted mt-2 px-1">
                    {options.find(o => o.value === value)!.hint}
                </div>
            )}
        </div>
    );
}
