'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

interface ConfirmModalProps {
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
    isLoading?: boolean;
    confirmText?: string;
    cancelText?: string;
    showCancel?: boolean;
    type?: 'danger' | 'info' | 'warning' | 'success';
}

export default function ConfirmModal({
    isOpen, title, message, onConfirm, onCancel, isLoading = false, confirmText, cancelText, showCancel = true, type = 'danger',
}: ConfirmModalProps) {
    const { t } = useTranslation();
    const [mounted, setMounted] = useState(false);
    const state = useRef({ onCancel, isLoading });
    state.current = { onCancel, isLoading };
    useEffect(() => { setMounted(true); }, []);
    useEffect(() => {
        if (!isOpen) return;
        // Liegt immer ganz oben, deshalb vor allen anderen Esc-Empfängern.
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            if (!state.current.isLoading) state.current.onCancel();
        };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [isOpen]);
    if (!isOpen || !mounted) return null;

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[150] flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-sm rounded-2xl bg-surface border border-default shadow-2xl p-7">
                <h2 className="ds-title">{title}</h2>
                <p className="ds-callout mt-2 whitespace-pre-line">{message}</p>
                <div className="flex justify-end gap-2 mt-6">
                    {showCancel && <button type="button" onClick={onCancel} disabled={isLoading} className="btn-ghost px-4">{cancelText ?? t('common.cancel')}</button>}
                    <button type="button" autoFocus onClick={onConfirm} disabled={isLoading} className={type === 'danger' && showCancel ? 'btn-danger' : 'btn-dark'}>
                        {isLoading && <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />}
                        {confirmText ?? t('common.confirm')}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
