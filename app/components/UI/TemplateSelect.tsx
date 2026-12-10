'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';

// ─────────────────────────────────────────────────────────────
// TemplateSelect — Corporate-Dropdown für die Vorlagen-Auswahl
// (Einleitung / Schlusstexte). Ersetzt native <select>-Elemente
// in Angebot- & Rechnungs-Tab. Nutzt die Vela-DS-Tokens und ein
// Apple-like Menü mit Vorschau-Text statt OS-Default-Optionen.
// ─────────────────────────────────────────────────────────────

export interface TemplateOption {
    id: string;
    name: string;
    content: string;
}

interface TemplateSelectProps {
    templates: TemplateOption[];
    onSelect: (content: string) => void;
    label?: string;
    emptyHint?: string;
    align?: 'left' | 'right';
}

export default function TemplateSelect({
    templates,
    onSelect,
    label = 'Vorlage wählen',
    emptyHint = 'Noch keine Vorlagen angelegt',
    align = 'right',
}: TemplateSelectProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} className="inline-flex items-center gap-1 h-6 text-[12px] text-text-secondary hover:text-text-primary hover:underline">
                {label}<ChevronDown size={12} />
            </button>

            {open && (
                <div
                    role="listbox"
                    className="absolute z-30 mt-1.5 w-72 max-h-72 overflow-y-auto rounded-md p-1.5"
                    style={{
                        [align === 'right' ? 'right' : 'left']: 0,
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-default)',
                        boxShadow: 'var(--shadow-lg)',
                    } as React.CSSProperties}
                >
                    {templates.length === 0 ? (
                        <div className="px-3 py-4 text-center text-[12px] text-text-muted">{emptyHint}</div>
                    ) : (
                        templates.map(t => (
                            <button
                                key={t.id}
                                type="button"
                                role="option"
                                onClick={() => { onSelect(t.content); setOpen(false); }}
                                className="group w-full text-left px-3 py-2.5 rounded-sm transition-colors hover:bg-hover"
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] font-semibold text-text-primary truncate">{t.name}</span>
                                    <span
                                        className="block text-[12px] text-text-muted leading-snug overflow-hidden"
                                        style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}
                                    >
                                        {t.content}
                                    </span>
                                </span>
                            </button>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
