'use client';

import React, { useEffect, useRef, useState } from 'react';

/** Knopf mit Ausklappmenü. Schließt bei Klick daneben, Escape und Auswahl. */
export default function PopMenu({ button, buttonClass, title, align = 'left', width = 230, children }: {
    button: React.ReactNode;
    buttonClass: string;
    title: string;
    align?: 'left' | 'right';
    width?: number;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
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
            <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} title={title} aria-label={title} className={buttonClass}>
                {button}
            </button>
            {open && (
                <div
                    role="menu" onClick={() => setOpen(false)} style={{ width }}
                    className={`absolute top-full mt-2 z-50 p-1.5 rounded-2xl bg-surface border border-default shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}
                >
                    {children}
                </div>
            )}
        </div>
    );
}

export function PopMenuItem({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
    return (
        <button
            type="button" role="menuitem" onClick={onClick}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-[13px] transition-colors ${danger ? 'text-danger-text hover:bg-danger-subtle' : 'text-text-primary hover:bg-hover'}`}
        >
            {children}
        </button>
    );
}
