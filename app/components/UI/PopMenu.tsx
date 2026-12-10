'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Knopf mit Ausklappmenü. Schließt bei Klick daneben, Escape und Auswahl.
 * Mit `floating` liegt das Menü über der Seite statt im Elternelement, z.B. in Tabellen, die es sonst abschneiden.
 */
export default function PopMenu({ button, buttonClass, title, align = 'left', width = 230, floating = false, children }: {
    button: React.ReactNode;
    buttonClass: string;
    title: string;
    align?: 'left' | 'right';
    width?: number;
    floating?: boolean;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<React.CSSProperties>({});
    const ref = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => { if (![ref, menu].some(r => r.current?.contains(e.target as Node))) setOpen(false); };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        // Ein schwebendes Menü wandert beim Scrollen nicht mit.
        const onMove = () => setOpen(false);
        if (floating) { window.addEventListener('scroll', onMove, true); window.addEventListener('resize', onMove); }
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('scroll', onMove, true);
            window.removeEventListener('resize', onMove);
        };
    }, [open, floating]);

    const toggle = () => {
        if (!open && floating) {
            const r = ref.current!.getBoundingClientRect();
            const below = window.innerHeight - r.bottom;
            setPlace({
                ...(below < 280 && r.top > below ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }),
                ...(align === 'right' ? { right: document.documentElement.clientWidth - r.right } : { left: r.left }),
            });
        }
        setOpen(o => !o);
    };

    const list = (
        <div
            ref={menu} role="menu" onClick={() => setOpen(false)} style={{ width, ...(floating ? place : undefined) }}
            className={`p-1.5 rounded-2xl bg-surface border border-default shadow-lg ${floating ? 'fixed z-[95]' : `absolute top-full mt-2 z-50 ${align === 'right' ? 'right-0' : 'left-0'}`}`}
        >
            {children}
        </div>
    );

    return (
        <div className="relative" ref={ref}>
            <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} title={title} aria-label={title} className={buttonClass}>
                {button}
            </button>
            {open && (floating ? createPortal(list, document.body) : list)}
        </div>
    );
}

export function PopMenuItem({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
    return (
        <button
            type="button" role="menuitem" onClick={onClick}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-sm text-left text-[13px] transition-colors ${danger ? 'text-danger-text hover:bg-danger-subtle' : 'text-text-primary hover:bg-hover'}`}
        >
            {children}
        </button>
    );
}
