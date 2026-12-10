import { Absence, CalendarEvent, DashboardConfig, DashboardWidgetConfig, Employee, ParsedExternalEvent } from '../types';
import { absencesOnDate, scheduleOf } from './absences';
import { eventSpan } from './calendar';
import { isoLocal } from './date';

export const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
    { id: 'today_plan', x: 0, y: 0, w: 8, h: 5 },
    { id: 'calendar', x: 8, y: 0, w: 4, h: 5 },
    { id: 'assigned_todos', x: 0, y: 5, w: 8, h: 5 },
    { id: 'team_today', x: 8, y: 5, w: 4, h: 5 },
];

/** Gespeicherte Anordnung. Ältere stammen aus dem alten Raster und werden einmalig durch die neue ersetzt. */
export const savedWidgets = (config?: DashboardConfig): DashboardWidgetConfig[] =>
    (config?.dashboard_v3 && Array.isArray(config.widgets) ? config.widgets : DEFAULT_WIDGETS);

/** Erste freie Lücke im 12-Spalten-Raster für eine neue Karte, von oben links gelesen. */
export function freeSpot(widgets: DashboardWidgetConfig[], w: number, h: number): { x: number; y: number } {
    for (let y = 0; ; y++) {
        for (let x = 0; x + w <= 12; x++) {
            if (!widgets.some(o => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y };
        }
    }
}

export interface DayEvent { id: string; title: string; start: Date; end: Date; allDay: boolean; place: string | null; url: string | null }

/** Termine, die einen Tag berühren: eigene und verbundene Kalender, ohne ausgeblendete und doppelte. */
export function eventsOnDay(day: Date, own: CalendarEvent[], external: ParsedExternalEvent[], hiddenIds: Set<string>, hiddenKeys: Set<string>): DayEvent[] {
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const visibleOwn = own.filter(e => !hiddenIds.has(e.id));
    // Nach extern gespiegelte Termine kommen vom Anbieter zurück, gezeigt wird nur das Original.
    const mirrored = new Set(visibleOwn.map(e => e.source_external_id).filter(Boolean));
    const list: DayEvent[] = [
        ...visibleOwn.map(e => ({ ...e, place: e.location || null })),
        ...external
            .filter(e => !(e.uid && mirrored.has(e.uid)) && !hiddenKeys.has(`${e.uid || ''}|${e.externalCalendarId}`))
            .map(e => ({ ...e, place: e.location || e.calendarName || null })),
    ].filter(e => { const s = eventSpan(e); return s.first <= date && s.last >= date; })
        .map(e => ({ id: e.id, title: e.title, start: new Date(e.start_at), end: new Date(e.end_at), allDay: e.all_day, place: e.place, url: e.meeting_url || null }));
    return list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
}

export interface TeamStatus { kind: 'office' | 'homeoffice' | 'free' | 'absent'; absence: Absence | null; partly: boolean }

/** Wo jemand heute ist. Ohne Eintrag gilt an Arbeitstagen „im Büro". */
export function teamStatus(employee: Employee, absences: Absence[], today: Date): TeamStatus {
    const list = absencesOnDate(employee.id, today, absences);
    const away = list.find(a => a.type !== 'home_office');
    if (away) {
        const iso = isoLocal(today);
        const partly = !!away.start_time || (away.half_day === 'start' && iso === away.start_date) || (away.half_day === 'end' && iso === away.end_date);
        return { kind: 'absent', absence: away, partly };
    }
    if (!scheduleOf(employee)[(today.getDay() + 6) % 7]) return { kind: 'free', absence: null, partly: false };
    return list.length ? { kind: 'homeoffice', absence: list[0], partly: false } : { kind: 'office', absence: null, partly: false };
}
