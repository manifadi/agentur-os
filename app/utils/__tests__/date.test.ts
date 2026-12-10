import { describe, it, expect } from 'vitest';
import { isoLocal, parseIsoLocal, mondayOf, addDays, isoWeek } from '../date';

describe('date', () => {
    it('lokale Mitternacht bleibt am selben Tag', () => {
        expect(isoLocal(new Date(2026, 11, 7, 0, 0))).toBe('2026-12-07');
        expect(isoLocal(parseIsoLocal('2026-12-07'))).toBe('2026-12-07');
    });
    it('findet den Montag, auch vom Sonntag aus', () => {
        expect(isoLocal(mondayOf(new Date(2026, 11, 13, 23, 30)))).toBe('2026-12-07');
        expect(isoLocal(mondayOf(new Date(2026, 11, 7)))).toBe('2026-12-07');
    });
    it('rechnet Tage über die Zeitumstellung korrekt', () => {
        expect(isoLocal(addDays(new Date(2026, 2, 28), 2))).toBe('2026-03-30');
    });
    it('liefert am Jahreswechsel das ISO-Jahr', () => {
        expect(isoWeek(new Date(2025, 11, 29))).toEqual({ year: 2026, week: 1 });
        expect(isoWeek(new Date(2027, 0, 1))).toEqual({ year: 2026, week: 53 });
        expect(isoWeek(new Date(2026, 11, 10))).toEqual({ year: 2026, week: 50 });
    });
});
