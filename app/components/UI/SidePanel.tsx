'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Schwebendes Seitenpanel, einheitlich für die ganze App: rechts, mit Abstand zum Rand und runden Ecken.
 * Esc und Klick daneben schließen.
 */
export default function SidePanel({ label, onClose, width = 360, className = '', children }: {
    label: string;
    onClose: () => void;
    width?: number;
    className?: string;
    children: React.ReactNode;
}) {
    const panel = useRef<HTMLElement>(null);
    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            // Liegt ein Dialog darüber, gehört Esc ihm.
            if (Array.from(document.querySelectorAll('[aria-modal="true"]')).some(x => x !== panel.current)) return;
            // Felder speichern beim Verlassen, deshalb erst den Fokus lösen.
            (document.activeElement as HTMLElement | null)?.blur();
            close.current();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    if (typeof document === 'undefined') return null;

    return createPortal(
        <>
            <div className="fixed inset-0 z-[90] bg-black/20 animate-in fade-in duration-200" onClick={onClose} />
            <aside
                ref={panel} aria-label={label} role="dialog" aria-modal="true"
                style={{ width }}
                className={`fixed inset-y-4 right-4 max-w-[calc(100vw-2rem)] flex flex-col rounded-2xl bg-surface border border-default shadow-lg overflow-hidden animate-in fade-in slide-in-from-right-4 duration-200 motion-reduce:animate-none z-[90] ${className}`}
            >
                {children}
            </aside>
        </>,
        document.body,
    );
}
