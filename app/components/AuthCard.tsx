'use client';

import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';

// Gemeinsamer Rahmen und Felder für Anmelden, Passwort setzen und zurücksetzen.

export function AuthCard({ title, subtitle, logo, footer, children }: {
    title: string; subtitle?: string; logo?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode;
}) {
    return (
        <div className="min-h-screen w-full flex flex-col items-center justify-center p-6" style={{ background: 'var(--bg-app)' }}>
            <div className="w-full max-w-[400px]">
                <div className="flex justify-center mb-8">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logo ?? <img src="/vela-logo.svg" alt="Vela" className="w-10 h-10 dark:invert" />}
                </div>
                <div className="card p-8">
                    <h1 className="text-[22px] font-bold tracking-tight text-text-primary">{title}</h1>
                    {subtitle && <p className="text-[13px] mt-1.5 text-text-muted leading-relaxed">{subtitle}</p>}
                    <div className="mt-7">{children}</div>
                </div>
                {footer && <div className="text-center text-[12px] mt-6 text-text-muted">{footer}</div>}
            </div>
        </div>
    );
}

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label: string;
    error?: string;
    hint?: string;
}

export function AuthField({ label, error, hint, type, ...input }: FieldProps) {
    const { t } = useTranslation();
    const id = useId();
    const [visible, setVisible] = useState(false);
    const isPassword = type === 'password';
    const note = error || hint;

    return (
        <div>
            <label htmlFor={id} className="block text-[12px] font-medium mb-1.5 text-text-secondary">{label}</label>
            <div className="relative">
                <input
                    {...input}
                    id={id}
                    type={isPassword && visible ? 'text' : type}
                    aria-invalid={!!error}
                    aria-describedby={note ? `${id}-note` : undefined}
                    className={`input-field h-11 text-[14px] ${isPassword ? 'pr-11' : ''}`}
                    style={error ? { borderColor: 'var(--color-danger)' } : undefined}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setVisible(v => !v)}
                        aria-label={t(visible ? 'auth.hidePassword' : 'auth.showPassword')}
                        className="absolute right-1 top-1/2 -translate-y-1/2 side-icon-btn"
                    >
                        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                )}
            </div>
            {note && (
                <p id={`${id}-note`} role={error ? 'alert' : undefined} className={`text-[12px] mt-1.5 ${error ? 'text-danger-text' : 'text-text-muted'}`}>
                    {note}
                </p>
            )}
        </div>
    );
}
