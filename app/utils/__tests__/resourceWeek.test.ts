import { describe, it, expect } from 'vitest';
import { buildWeek, canPlanResources, parseHours } from '../../components/ResourcePlanner/shared';
import { addDays } from '../date';

const emp: any = { id: 'e', name: 'E', initials: 'E', weekly_schedule: [8, 8, 8, 8, 6.5, 0, 0] };
const days = [0, 1, 2, 3, 4].map(i => addDays(new Date(2026, 11, 7), i));
const alloc = (h: number[]): any => ({ employee_id: 'e', monday: h[0], tuesday: h[1], wednesday: h[2], thursday: h[3], friday: h[4] });
const absence = (o: any): any => ({ employee_id: 'e', status: 'approved', half_day: 'none', ...o });

describe('buildWeek', () => {
    it('summiert Jobs und erkennt Überlast', () => {
        const w = buildWeek(emp, [alloc([4, 0, 5, 0, 3]), alloc([4, 2, 4.25, 0, 3.5])], [], days);
        expect(w.map(d => d.planned)).toEqual([8, 2, 9.25, 0, 6.5]);
        expect(w.map(d => d.over)).toEqual([false, false, true, false, false]);
    });
    it('ordnet Urlaub genau dem richtigen Tag zu', () => {
        const w = buildWeek(emp, [], [absence({ type: 'vacation', start_date: '2026-12-08', end_date: '2026-12-08' })], days);
        expect(w.map(d => d.blocked)).toEqual([false, true, false, false, false]);
        expect(w[1].capacity).toBe(0);
    });
    it('halbiert nur den halben Tag, Homeoffice ändert nichts', () => {
        const w = buildWeek(emp, [], [
            absence({ type: 'vacation', start_date: '2026-12-10', end_date: '2026-12-11', half_day: 'end' }),
            absence({ type: 'home_office', start_date: '2026-12-07', end_date: '2026-12-07' }),
        ], days);
        expect(w.map(d => d.capacity)).toEqual([8, 8, 8, 0, 3.25]);
    });
    it('ignoriert offene Anträge und andere Personen', () => {
        const w = buildWeek(emp, [], [
            absence({ type: 'vacation', status: 'requested', start_date: '2026-12-07', end_date: '2026-12-11' }),
            absence({ type: 'sick', employee_id: 'x', start_date: '2026-12-07', end_date: '2026-12-11' }),
        ], days);
        expect(w.every(d => !d.absence)).toBe(true);
    });
});

describe('parseHours', () => {
    it('versteht Komma und Punkt, lehnt Unsinn ab', () => {
        expect(parseHours('1,5')).toBe(1.5);
        expect(parseHours('2.25')).toBe(2.25);
        expect(parseHours('')).toBe(0);
        expect(parseHours('abc')).toBeNull();
        expect(parseHours('25')).toBeNull();
    });
});

describe('canPlanResources', () => {
    it('erlaubt Admins und Projektleitung, sonst niemandem', () => {
        const projects: any = [{ project_manager_id: 'pm' }];
        expect(canPlanResources({ ...emp, role: 'admin' }, projects)).toBe(true);
        expect(canPlanResources({ ...emp, id: 'pm' }, projects)).toBe(true);
        expect(canPlanResources(emp, projects)).toBe(false);
        expect(canPlanResources(undefined, projects)).toBe(false);
    });
});
