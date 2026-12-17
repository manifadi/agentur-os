'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

/**
 * Einheitlicher Dialog: Titel, Inhalt, Aktionen unten rechts. Mit `onSubmit` ist er ein Formular.
 * Esc schließt immer den obersten Dialog, ein Klick daneben nur mit `dismissable`.
 */
export default function Dialog({ title, onClose, onSubmit, footer, width = 480, dismissable = true, className = '', children }: {
    title: string;
    onClose: () => void;
    onSubmit?: () => void;
    footer?: React.ReactNode;
    width?: number;
    /** false, solange gespeichert wird oder Eingaben nicht versehentlich verloren gehen dürfen. */
    dismissable?: boolean;
    className?: string;
    children: React.ReactNode;
}) {
    const { t } = useTranslation();
    const box = useRef<HTMLFormElement>(null);
    const state = useRef({ onClose, dismissable });
    state.current = { onClose, dismissable };

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.key !== 'Escape' && e.key !== 'Tab') || e.defaultPrevented) return;
            const open = Array.from(document.querySelectorAll('[aria-modal="true"]'));
            if (open[open.length - 1] !== box.current) return;
            if (e.key === 'Tab' && box.current) {
                const controls = Array.from(box.current.querySelectorAll<HTMLElement>(
                    'a[href],button:enabled,input:enabled,textarea:enabled,select:enabled,[tabindex="0"],summary'
                )).filter(el => el.tabIndex >= 0 && el.getClientRects().length);
                const first = controls[0], last = controls[controls.length - 1];
                if (!first) return;
                if (!box.current.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
                    e.preventDefault();
                    (e.shiftKey ? last : first).focus();
                }
                return;
            }
            e.preventDefault();
            if (state.current.dismissable) state.current.onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);

    if (typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (dismissable && e.target === e.currentTarget) onClose(); }}>
            <form
                ref={box} role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: width }}
                onSubmit={e => { e.preventDefault(); e.stopPropagation(); onSubmit?.(); }}
                className="w-full max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl bg-surface border border-default shadow-2xl"
            >
                <div className="flex items-center justify-between gap-4 px-7 pt-6 pb-4 shrink-0">
                    <h2 className="ds-title">{title}</h2>
                    <button type="button" onClick={onClose} disabled={!dismissable} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <div className={`flex-1 min-h-0 overflow-y-auto px-7 pb-7 ${className}`}>{children}</div>
                {footer && <div className="flex flex-wrap items-center justify-end gap-2 px-7 py-4 shrink-0 border-t border-default">{footer}</div>}
            </form>
        </div>,
        document.body,
    );
}

export function Field({ label, hint, className = '', children }: { label: string; hint?: React.ReactNode; className?: string; children: React.ReactNode }) {
    return (
        <label className={`block min-w-0 ${className}`}>
            <span className="block mb-2 text-[12px] font-medium text-text-muted">{label}</span>
            {children}
            {hint && <span className="block mt-1.5 text-[12px] text-text-muted">{hint}</span>}
        </label>
    );
}
