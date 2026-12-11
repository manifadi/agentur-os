import type { TFunction } from 'i18next';
import { AttendanceEntry } from '../types';

/** Tooltip für den Korrektur-Vermerk einer Stempel-Session, sonst null. */
export function correctionTitle(entry: AttendanceEntry, t: TFunction, locale: string): string | null {
    if (!entry.corrected_at) return null;
    const date = new Date(entry.corrected_at).toLocaleString(locale, {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    if (!entry.original_clock_in) return t('clock.correct.markerTitleNoOriginal', { date });
    const original = new Date(entry.original_clock_in).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    return t('clock.correct.markerTitle', { date, original });
}
