'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// ─────────────────────────────────────────────────────────────
// PeriodNavigator — einheitliche Datums-Navigation für
// Kalender, Reporting, Ressourcenplan und Zeiterfassung.
//
// Gleiche Form wie Buttons: bg-surface + border-default, Radius 8.
//
// Center kann klickbar (Action) oder nur Label (Info) sein.
// ─────────────────────────────────────────────────────────────

interface PeriodNavigatorProps {
    onPrev: () => void;
    onNext: () => void;
    centerLabel: string;
    /** Beim Hovern über das (klickbare) Center gezeigter Text, z.B.
     *  "Aktuelle Woche" / "Aktueller Monat" / "Heute" — signalisiert,
     *  dass ein Klick zur aktuellen Periode zurückspringt. */
    hoverLabel?: string;
    onCenterClick?: () => void;
    /** "auto" wählt die Breite automatisch, sonst feste min-width für Stabilität */
    centerMinWidth?: number;
    size?: 'sm' | 'md';
    prevTitle?: string;
    nextTitle?: string;
    centerTitle?: string;
    className?: string;
}

export default function PeriodNavigator({
    onPrev, onNext, centerLabel, hoverLabel, onCenterClick,
    centerMinWidth = 88,
    size = 'md',
    prevTitle: prevText,
    nextTitle: nextText,
    centerTitle,
    className = '',
}: PeriodNavigatorProps) {
    const { t } = useTranslation();
    const prevTitle = prevText ?? t('common.back');
    const nextTitle = nextText ?? t('common.next');
    // Gesamthöhe 36 px wie Buttons und ViewSwitcher in derselben Kopfzeile.
    const arrowSize = size === 'sm' ? 14 : 16;
    const padding   = size === 'sm' ? 'p-1' : 'p-1.5';
    const centerPad = size === 'sm' ? 'px-2 h-[22px]' : 'px-3 h-7';
    const fontSize  = size === 'sm' ? 'text-[12px]' : 'text-[13px]';

    const interactive = !!onCenterClick;
    const [hovered, setHovered] = useState(false);
    const showHover = interactive && !!hoverLabel && hovered;

    return (
        <div
            className={`inline-flex items-center gap-0.5 p-[3px] rounded-sm ${className}`}
            style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-default)',
            }}
        >
            <button
                type="button"
                onClick={onPrev}
                title={prevTitle} aria-label={prevTitle}
                className={`${padding} rounded-[6px] transition-colors`}
                style={{ color: 'var(--text-secondary)' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={e => (e.currentTarget.style.background = '')}
            >
                <ChevronLeft size={arrowSize} />
            </button>

            <button
                type="button"
                onClick={onCenterClick}
                disabled={!interactive}
                title={centerTitle}
                className={`${centerPad} rounded-[6px] ${fontSize} font-semibold whitespace-nowrap transition-colors text-center`}
                style={{
                    color: showHover ? 'var(--accent)' : 'var(--text-primary)',
                    minWidth: centerMinWidth,
                    cursor: interactive ? 'pointer' : 'default',
                }}
                onMouseEnter={e => { if (interactive) { setHovered(true); e.currentTarget.style.background = 'var(--bg-hover)'; } }}
                onMouseLeave={e => { if (interactive) { setHovered(false); e.currentTarget.style.background = ''; } }}
            >
                {showHover ? hoverLabel : centerLabel}
            </button>

            <button
                type="button"
                onClick={onNext}
                title={nextTitle} aria-label={nextTitle}
                className={`${padding} rounded-[6px] transition-colors`}
                style={{ color: 'var(--text-secondary)' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={e => (e.currentTarget.style.background = '')}
            >
                <ChevronRight size={arrowSize} />
            </button>
        </div>
    );
}
