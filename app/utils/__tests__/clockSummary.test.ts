import { describe, expect, it } from 'vitest';
import { clockSummary } from '../clockSummary';
import type { AttendanceEntry } from '../../types';

const at = (day: number, hour: number) => new Date(2026, 11, day, hour);
const session = (start: Date, end?: Date) => ({
    clock_in: start.toISOString(), clock_out: end?.toISOString() ?? null,
} as AttendanceEntry);

describe('clock summary', () => {
    it('sums only work and orders sessions without mutating the source', () => {
        const morning = session(at(17, 8), at(17, 12));
        const afternoon = session(at(17, 13));
        const rows = [afternoon, morning];
        const summary = clockSummary(rows, +at(17, 15));
        expect(summary.seconds).toBe(6 * 3600);
        expect(summary.review).toBe(false);
        expect(summary.open).toBe(afternoon);
        expect(rows[0]).toBe(afternoon);
    });
    it('flags an old timer and never reports 58 hours as today', () => {
        const s = clockSummary([session(at(15, 8))], +at(17, 18));
        expect(s.review).toBe(true);
        expect(s.seconds).toBe(18 * 3600);
    });
    it('counts only the part after midnight when a night shift ends', () => {
        expect(clockSummary([session(at(16, 22), at(17, 2))], +at(17, 9)).seconds).toBe(7200);
    });
    it('flags implausibly long sessions on the same day', () => {
        expect(clockSummary([session(at(17, 1))], +at(17, 19)).review).toBe(true);
    });
});
