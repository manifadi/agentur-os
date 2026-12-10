import { AbsenceType } from '../../types';

/** Farbe je Art: [Fläche, Schrift, Punkt]. Eine Stelle für Monatsansicht, Listen und Kalender. */
export const ABSENCE_STYLE: Record<AbsenceType, { bg: string; text: string; dot: string }> = {
    vacation: { bg: 'var(--color-warning-subtle)', text: 'var(--color-warning-text)', dot: 'var(--color-warning)' },
    unpaid_vacation: { bg: 'var(--color-info-subtle)', text: 'var(--color-info-text)', dot: 'var(--color-info)' },
    zeitausgleich: { bg: 'var(--color-violet-subtle)', text: 'var(--color-violet-text)', dot: 'var(--color-violet)' },
    sick: { bg: 'var(--color-danger-subtle)', text: 'var(--color-danger-text)', dot: 'var(--color-danger)' },
    home_office: { bg: 'var(--bg-hover)', text: 'var(--text-muted)', dot: 'var(--border-strong)' },
    other: { bg: 'var(--border-default)', text: 'var(--text-secondary)', dot: 'var(--text-muted)' },
};
