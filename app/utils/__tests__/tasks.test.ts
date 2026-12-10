import { describe, it, expect } from 'vitest';
import { activeToken, bucketOf, collectTasks, dateForBucket, dueLabel } from '../tasks';

const thursday = new Date(2026, 11, 10, 15, 0);
const sunday = new Date(2026, 11, 13, 9, 0);
const saturday = new Date(2026, 11, 12, 9, 0);
const t = (k: string) => k.split('.')[1];

describe('Aufgaben', () => {
    it('ordnet nach Fälligkeit, heute ist nicht überfällig', () => {
        expect(bucketOf('2026-12-09', thursday)).toBe('overdue');
        expect(bucketOf('2026-12-10', thursday)).toBe('today');
        expect(bucketOf('2026-12-10T00:00:00+00:00', thursday)).toBe('today');
        expect(bucketOf('2026-12-13', thursday)).toBe('week');
        expect(bucketOf('2026-12-14', thursday)).toBe('later');
        expect(bucketOf(null, thursday)).toBe('later');
    });
    it('gibt beim Verschieben einen Termin, der in der Spalte bleibt', () => {
        for (const day of [thursday, saturday, sunday]) {
            for (const b of ['today', 'week', 'later'] as const) {
                const iso = dateForBucket(b, day);
                if (iso) expect(bucketOf(iso, day)).toBe(b);
            }
        }
        expect(dateForBucket('week', thursday)).toBe('2026-12-11');
        expect(dateForBucket('week', saturday)).toBe('2026-12-13');
        expect(dateForBucket('week', sunday)).toBeNull();
        expect(dateForBucket('overdue', thursday)).toBeNull();
    });
    it('benennt nahe Tage', () => {
        expect(dueLabel('2026-12-10', thursday, 'de', t)).toBe('today');
        expect(dueLabel('2026-12-09', thursday, 'de', t)).toBe('yesterday');
        expect(dueLabel('2026-12-11', thursday, 'de', t)).toBe('tomorrow');
        expect(dueLabel('2026-12-14', thursday, 'de', t)).toBe('Mo');
        expect(dueLabel('2027-01-08', thursday, 'de', t)).toContain('2027');
    });
    it('erkennt nur das letzte, gerade getippte Kürzel', () => {
        expect(activeToken('Text prüfen @An')).toEqual({ kind: '@', query: 'an', start: 12 });
        expect(activeToken('#')).toEqual({ kind: '#', query: '', start: 0 });
        expect(activeToken('mail@firma')).toBeNull();
        expect(activeToken('@Anna fertig')).toBeNull();
    });
    it('sammelt Projekt- und private Aufgaben mit ihrer Oberaufgabe', () => {
        const projects: any = [{ id: 'p', todos: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B', parent_id: 'a', deadline: '2026-12-01' }] }];
        const list = collectTasks(projects, [{ id: 'c', title: 'C' }] as any, () => true);
        expect(list.map(x => x.id)).toEqual(['b', 'a', 'c']);
        expect(list[0].parent?.id).toBe('a');
        expect(list[2].project).toBeNull();
    });
});
