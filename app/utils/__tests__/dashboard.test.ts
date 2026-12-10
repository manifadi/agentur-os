import { describe, it, expect } from 'vitest';
import { DEFAULT_WIDGETS, eventsOnDay, freeSpot, savedWidgets, teamStatus } from '../dashboard';

const day = new Date(2026, 11, 10, 14, 0); // Donnerstag
const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
const own = (id: string, s: string, e: string, x: any = {}): any => ({ id, title: id, start_at: s, end_at: e, all_day: false, ...x });

describe('Dashboard', () => {
    it('zeigt nur Termine von heute, ohne ausgeblendete und doppelte', () => {
        const list = eventsOnDay(day,
            [own('spät', at(10, 15), at(10, 16), { source_external_id: 'g1' }), own('weg', at(10, 9), at(10, 10)), own('morgen', at(11, 9), at(11, 10))],
            [own('x', at(10, 15), at(10, 16), { uid: 'g1', externalCalendarId: 'k' }), own('früh', at(10, 8), at(10, 9), { uid: 'g2', externalCalendarId: 'k' }),
                own('mehrtägig', at(9, 0), at(12, 0), { uid: 'g3', externalCalendarId: 'k', all_day: true }),
                own('versteckt', at(10, 8), at(10, 9), { uid: 'g4', externalCalendarId: 'k' }),
                own('gestern', at(9, 0), at(10, 0), { uid: 'g5', externalCalendarId: 'k', all_day: true })],
            new Set(['weg']), new Set(['g4|k']));
        expect(list.map(e => e.id)).toEqual(['mehrtägig', 'früh', 'spät']);
    });
    it('kennt den Aufenthalt im Team', () => {
        const e: any = { id: 'a', weekly_schedule: [8, 8, 8, 8, 0, 0, 0] };
        const abs = (x: any): any => ({ employee_id: 'a', status: 'approved', start_date: '2026-12-10', end_date: '2026-12-10', half_day: 'none', ...x });
        expect(teamStatus(e, [], day).kind).toBe('office');
        expect(teamStatus(e, [], new Date(2026, 11, 11)).kind).toBe('free');
        expect(teamStatus(e, [abs({ type: 'home_office' })], day).kind).toBe('homeoffice');
        expect(teamStatus(e, [abs({ type: 'home_office' }), abs({ type: 'vacation' })], day)).toMatchObject({ kind: 'absent', partly: false });
        expect(teamStatus(e, [abs({ type: 'vacation', half_day: 'start' })], day).partly).toBe(true);
        expect(teamStatus(e, [abs({ type: 'vacation', status: 'requested' })], day).kind).toBe('office');
    });
    it('ersetzt nur alte Anordnungen', () => {
        const widgets: any = [{ id: 'deadlines', x: 0, y: 0, w: 4, h: 4 }];
        expect(savedWidgets({ widgets })).toBe(DEFAULT_WIDGETS);
        expect(savedWidgets({ widgets, dashboard_v3: true })).toBe(widgets);
        expect(savedWidgets({ widgets: [], dashboard_v3: true })).toEqual([]);
    });
    it('setzt neue Karten in die erste Lücke', () => {
        expect(freeSpot([], 4, 5)).toEqual({ x: 0, y: 0 });
        expect(freeSpot(DEFAULT_WIDGETS, 4, 5)).toEqual({ x: 0, y: 10 });
        expect(freeSpot(DEFAULT_WIDGETS.filter(w => w.id !== 'calendar'), 4, 5)).toEqual({ x: 8, y: 0 });
        expect(freeSpot(DEFAULT_WIDGETS.filter(w => w.id !== 'calendar'), 8, 5)).toEqual({ x: 0, y: 10 });
    });
});
