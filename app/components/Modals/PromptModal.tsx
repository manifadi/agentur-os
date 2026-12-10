'use client';

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Dialog from '../UI/Dialog';

interface PromptModalProps {
    isOpen: boolean;
    title: string;
    message?: string;
    placeholder?: string;
    defaultValue?: string;
    confirmText?: string;
    cancelText?: string;
    onConfirm: (value: string) => void;
    onCancel: () => void;
}

// Ersatz für window.prompt().
export default function PromptModal({ isOpen, title, message, placeholder, defaultValue = '', confirmText, cancelText, onConfirm, onCancel }: PromptModalProps) {
    const { t } = useTranslation();
    const [value, setValue] = useState(defaultValue);
    useEffect(() => { if (isOpen) setValue(defaultValue); }, [isOpen, defaultValue]);
    if (!isOpen) return null;

    return (
        <Dialog
            title={title} onClose={onCancel} onSubmit={() => onConfirm(value)} width={420}
            footer={<>
                <button type="button" onClick={onCancel} className="btn-ghost px-4">{cancelText ?? t('common.cancel')}</button>
                <button type="submit" className="btn-dark">{confirmText ?? t('common.apply')}</button>
            </>}
        >
            {message && <p className="ds-callout mb-4">{message}</p>}
            <input type="text" value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} aria-label={title} autoFocus className="input-field" />
        </Dialog>
    );
}
