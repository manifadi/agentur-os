import { Absence, CalendarEvent, ParsedExternalEvent } from '../types';
import { addDays, mondayOf, parseIsoLocal } from './date';
import { assignLanes } from './overlapLayout';

/** Eigene Termine speichern einen Namen, verbundene Kalender einen Farbwert. */
export const EVENT_COLORS: Record<string, string> = {
    blue: '#3B82F6', violet: '#7C3AED', rose: '#F43F5E',
    green: '#10B981', amber: '#F59E0B', cyan: '#06B6D4',
    slate: '#64748B', red: '#EF4444', orange: '#F97316',
};
export const CALENDAR_PALETTE = [
    '#3B82F6', '#7C3AED', '#F43F5E', '#10B981', '#F59E0B', '#06B6D4', '#64748B',
    '#EF4444', '#F97316', '#8B5CF6', '#EC4899', '#14B8A6', '#84CC16', '#0078D4',
];
const EMPLOYEE_COLORS = CALENDAR_PALETTE.slice(0, 10);

export function employeeColor(id: string): string {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) & 0xffffffff;
    return EMPLOYEE_COLORS[Math.abs(hash) % EMPLOYEE_COLORS.length];
}

/** Pastellfläche mit lesbarer Schrift in derselben Farbe, hell wie dunkel. */
export const tint = (color: string) => ({
    background: `color-mix(in srgb, ${color} 15%, var(--bg-surface))`,
    color: `color-mix(in srgb, ${color} 55%, var(--text-primary))`,
});

const dateOf = (d: Date, utc: boolean) => utc
    ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    : new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Erster und letzter Kalendertag eines Termins (lokale Mitternacht).
 * Ganztägige Termine verbundener Kalender stehen auf UTC-Mitternacht mit exklusivem Ende,
 * eigene auf lokaler Mitternacht bis 23:59.
 */
export function eventSpan(e: { start_at: string; end_at: string; all_day: boolean }): { first: Date; last: Date } {
    const start = new Date(e.start_at);
    const end = new Date(e.end_at);
    const utc = e.all_day && start.getUTCHours() === 0 && start.getUTCMinutes() === 0;
    const first = dateOf(start, utc);
    const last = end > start ? dateOf(new Date(end.getTime() - 1), utc) : first;
    return { first, last };
}

export interface CalItem {
    id: string;
    kind: 'own' | 'external' | 'team' | 'absence';   // external = eigener verbundener Kalender
    title: string;
    color: string;
    start: Date;
    end: Date;
    allDay: boolean;
    first: Date;
    last: Date;
    person?: string;          // bei Terminen anderer
    event?: CalendarEvent | ParsedExternalEvent;
}

export const toItem = (kind: CalItem['kind'], e: CalendarEvent | ParsedExternalEvent, color: string, person?: string): CalItem => ({
    id: e.id, kind, title: e.title, color: EVENT_COLORS[color] ?? color, person,
    start: new Date(e.start_at), end: new Date(e.end_at), allDay: e.all_day, ...eventSpan(e), event: e,
});

export const absenceItem = (a: Absence, title: string, color: string): CalItem => {
    const first = parseIsoLocal(a.start_date);
    const last = parseIsoLocal(a.end_date);
    return { id: `absence-${a.id}`, kind: 'absence', title, color, start: first, end: addDays(last, 1), allDay: true, first, last };
};

/** Termine über Mitternacht bleiben im Raster, längere wandern in die Ganztagszeile. */
export const isBanner = (i: CalItem) => i.allDay || i.end.getTime() - i.start.getTime() >= 86400000;

export const onDay = (i: CalItem, day: Date) => i.first <= day && i.last >= day;

/** Balken der Ganztagszeile für aufeinanderfolgende Tage, mit Spalten ab 0. */
export function bannerBars(items: CalItem[], days: Date[]) {
    const end = days[days.length - 1];
    return assignLanes(items
        .filter(i => isBanner(i) && i.first <= end && i.last >= days[0])
        .sort((a, b) => a.first.getTime() - b.first.getTime() || b.last.getTime() - a.last.getTime())
        .map(item => {
            const covered = days.map((d, idx) => (onDay(item, d) ? idx : -1)).filter(idx => idx >= 0);
            return { item, from: covered[0], to: covered[covered.length - 1] };
        }));
}

/** Zeitblöcke eines Tages in Minuten seit Mitternacht, am Tagesrand abgeschnitten. */
export function dayBlocks(items: CalItem[], day: Date) {
    const from = day.getTime();
    const to = addDays(day, 1).getTime();
    const minutes = (d: Date, edge: number) => (d.getTime() <= from ? 0 : d.getTime() >= to ? 1440 : edge);
    return items
        .filter(i => !isBanner(i) && onDay(i, day))
        .map(item => {
            const s = minutes(item.start, item.start.getHours() * 60 + item.start.getMinutes());
            const e = minutes(item.end, item.end.getHours() * 60 + item.end.getMinutes());
            return { item, from: s, to: Math.max(e, s + 20) };
        });
}

/** Ganze Wochen von Montag bis Sonntag, die den Monat abdecken. */
export function monthGrid(anchor: Date): Date[] {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = mondayOf(first);
    const offset = (first.getDay() + 6) % 7;
    const length = Math.ceil((offset + new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()) / 7) * 7;
    return Array.from({ length }, (_, i) => addDays(start, i));
}

/** Microsoft liefert Uhrzeiten ohne Zone in Wiener Zeit. Der Server läuft in UTC, darum hier umrechnen. */
export function viennaToIso(dateTime: string): string {
    const asUtc = new Date(`${dateTime.slice(0, 19)}Z`);
    const wall = (timeZone: string) => new Date(asUtc.toLocaleString('en-US', { timeZone })).getTime();
    return new Date(asUtc.getTime() - (wall('Europe/Vienna') - wall('UTC'))).toISOString();
}
