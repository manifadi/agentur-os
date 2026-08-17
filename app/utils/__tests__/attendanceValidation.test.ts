import { describe, it, expect } from 'vitest';
import { validateAttendanceEntry, MAX_SESSION_HOURS } from '../attendanceValidation';
import type { AttendanceEntry } from '../../types';

const NOW = new Date('2026-08-17T15:00:00.000Z');
const at = (iso: string) => new Date(iso);

function session(id: string, clockIn: string, clockOut: string | null): AttendanceEntry {
    return { id, clock_in: clockIn, clock_out: clockOut } as AttendanceEntry;
}

describe('validateAttendanceEntry', () => {
    it('akzeptiert einen plausiblen Eintrag', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T08:00:00Z'), clockOut: at('2026-08-17T12:00:00Z') },
            now: NOW,
        })).toBeNull();
    });

    it('akzeptiert eine offene Session in der Vergangenheit', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T14:00:00Z'), clockOut: null },
            now: NOW,
        })).toBeNull();
    });

    // ── Der vom Nutzer gemeldete Fall ──────────────────────────────────────
    it('lehnt „von jetzt bis vorhin" ab', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T15:00:00Z'), clockOut: at('2026-08-17T09:00:00Z') },
            now: NOW,
        })).toMatch(/Ende muss nach dem Beginn/);
    });

    it('lehnt Null-Dauer ab', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T09:00:00Z'), clockOut: at('2026-08-17T09:00:00Z') },
            now: NOW,
        })).toMatch(/Ende muss nach dem Beginn/);
    });

    it('lehnt einen Beginn in der Zukunft ab', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T16:00:00Z'), clockOut: null },
            now: NOW,
        })).toMatch(/Beginn darf nicht in der Zukunft/);
    });

    it('lehnt ein Ende in der Zukunft ab', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T14:00:00Z'), clockOut: at('2026-08-17T18:00:00Z') },
            now: NOW,
        })).toMatch(/Ende darf nicht in der Zukunft/);
    });

    it('lehnt unrealistisch lange Sessions ab', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-16T12:00:00Z'), clockOut: at('2026-08-17T12:00:00Z') }, // 24 h
            now: NOW,
        })).toMatch(new RegExp(`länger als ${MAX_SESSION_HOURS} Stunden`));
    });

    it('erkennt Überschneidungen mit bestehenden Sessions', () => {
        const existing = [session('a', '2026-08-17T08:00:00Z', '2026-08-17T12:00:00Z')];
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T11:00:00Z'), clockOut: at('2026-08-17T13:00:00Z') },
            existing, now: NOW,
        })).toMatch(/Überschneidet sich/);
    });

    it('erlaubt lückenlos anschließende Sessions', () => {
        const existing = [session('a', '2026-08-17T08:00:00Z', '2026-08-17T12:00:00Z')];
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T12:00:00Z'), clockOut: at('2026-08-17T14:00:00Z') },
            existing, now: NOW,
        })).toBeNull();
    });

    it('überschneidet sich beim Bearbeiten nicht mit sich selbst', () => {
        const existing = [session('a', '2026-08-17T08:00:00Z', '2026-08-17T12:00:00Z')];
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T08:30:00Z'), clockOut: at('2026-08-17T12:00:00Z') },
            existing, editingId: 'a', now: NOW,
        })).toBeNull();
    });

    it('verhindert eine zweite offene Session', () => {
        const existing = [session('a', '2026-08-17T08:00:00Z', null)];
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T09:00:00Z'), clockOut: null },
            existing, now: NOW,
        })).toMatch(/bereits eine offene Session/);
    });

    it('erkennt Überschneidung mit einer laufenden Session', () => {
        const existing = [session('a', '2026-08-17T13:00:00Z', null)];
        expect(validateAttendanceEntry({
            draft: { clockIn: at('2026-08-17T14:00:00Z'), clockOut: at('2026-08-17T14:30:00Z') },
            existing, now: NOW,
        })).toMatch(/Überschneidet sich/);
    });

    it('meldet ungültige Eingaben', () => {
        expect(validateAttendanceEntry({
            draft: { clockIn: new Date('kaputt'), clockOut: null },
            now: NOW,
        })).toMatch(/gültigen Beginn/);
    });
});
