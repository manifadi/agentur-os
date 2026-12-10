import { describe, it, expect } from 'vitest';
import { timerSeconds, bookableHours, fmtClock } from '../projectTimer';

const base = { id: 't', organization_id: 'o', employee_id: 'e', project_id: 'p' };
const now = new Date('2026-12-10T10:00:00Z').getTime();

describe('projectTimer', () => {
    it('zählt gesammelte und laufende Zeit zusammen', () => {
        expect(timerSeconds({ ...base, started_at: '2026-12-10T09:30:00Z', accumulated_seconds: 600 }, now)).toBe(2400);
    });
    it('bleibt pausiert stehen', () => {
        expect(timerSeconds({ ...base, started_at: null, accumulated_seconds: 600 }, now)).toBe(600);
    });
    it('läuft bei vorgehender Uhr nicht rückwärts', () => {
        expect(timerSeconds({ ...base, started_at: '2026-12-10T10:00:05Z', accumulated_seconds: 60 }, now)).toBe(60);
    });
    it('rundet auf Viertelstunden, mindestens eine', () => {
        expect(bookableHours(30)).toBe(0.25);
        expect(bookableHours(3600)).toBe(1);
        expect(bookableHours(8076)).toBe(2.25);
    });
    it('formatiert hh:mm:ss', () => expect(fmtClock(8076)).toBe('02:14:36'));
});
