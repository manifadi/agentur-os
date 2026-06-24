import React from 'react';
import { Check } from 'lucide-react';

/**
 * Einheitliche Auswahl-Checkbox (Design-System).
 * Quadrat, rounded-md, Akzent-Füllung + --accent-text-Haken im aktiven Zustand.
 * Ersetzt die zuvor mehrfach inline nachgebauten Varianten (16/18px, text-white …).
 *
 * Rein visuell (presentational) — Klick-Handling liegt beim umschließenden
 * Row/Label-Element, wie bei den bisherigen Implementierungen.
 */
export default function Checkbox({
    checked,
    size = 16,
    className = '',
}: {
    checked: boolean;
    size?: number;
    className?: string;
}) {
    return (
        <span
            aria-hidden="true"
            style={{ width: size, height: size }}
            className={`inline-flex items-center justify-center rounded-md border shrink-0 transition-colors ${checked ? 'bg-accent border-accent text-accent-text' : 'bg-surface border-strong'} ${className}`}
        >
            {checked && <Check size={Math.round(size * 0.72)} strokeWidth={3} />}
        </span>
    );
}
