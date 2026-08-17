import { describe, it, expect } from 'vitest';
import { attendanceHours } from '../reporting';
import type { AttendanceEntry } from '../../types';

/**
 * Regression: Der große Stempeluhr-Timer muss nach „Pause → Weiter" die gesamte
 * heute gearbeitete Zeit zeigen (Vormittag + Zeit nach der Pause).
 *
 * Ursprünglicher Fehler: die Summe wurde über den im localStorage vermerkten
 * Schicht-Start gefiltert (`clock_in >= shift.startedAt`). Dieser Wert ist
 * unzuverlässig — bei leerem Storage (Reload, anderes Gerät) heilt er sich aus
 * der gerade laufenden Session, also aus der Zeit NACH der Pause. Der Vormittag
 * fiel damit aus der Summe.
 *
 * Jetzt kommt die Zahl aus den heutigen Sessions der Datenbank.
 */

function entry(clockIn: string, clockOut: string | null): AttendanceEntry {
    return { clock_in: clockIn, clock_out: clockOut } as AttendanceEntry;
}

/** Nachbau der Summenlogik aus UserDashboard (shiftTotal). */
function shiftTotal(todaySessions: AttendanceEntry[], now: Date): number {
    return todaySessions.reduce((acc, e) => acc + attendanceHours(e, now), 0);
}

/** Die alte, fehlerhafte Logik — dient als Gegenprobe. */
function legacyShiftTotal(sessions: AttendanceEntry[], startedAt: string, now: Date): number {
    const start = new Date(startedAt).getTime();
    return sessions
        .filter(e => new Date(e.clock_in).getTime() >= start)
        .reduce((acc, e) => acc + attendanceHours(e, now), 0);
}

describe('Stempeluhr — Tages-Summe nach Pause', () => {
    // Szenario des Bug-Reports: 08:45–12:00 gearbeitet, Pause, ab 12:51 weiter.
    const now = new Date('2026-08-17T14:18:00.000Z');
    const sessions = [
        entry('2026-08-17T08:45:00.000Z', '2026-08-17T12:00:00.000Z'), // 3,25 h vormittags
        entry('2026-08-17T12:51:00.000Z', null),                        // 1,45 h seit Pause, läuft
    ];

    it('summiert Vormittag + Zeit nach der Pause', () => {
        expect(shiftTotal(sessions, now)).toBeCloseTo(3.25 + 1.45, 5);
    });

    it('zählt die Pausen-Lücke selbst nicht mit', () => {
        // 08:45–14:18 wären 5,55 h Wanduhr; die 51 min Pause dürfen nicht zählen.
        expect(shiftTotal(sessions, now)).toBeLessThan(5.5);
    });

    it('reproduziert den Bug mit der alten Filter-Logik', () => {
        // Schicht-Start aus dem localStorage auf die Resume-Zeit geheilt →
        // nur noch die Zeit seit der Pause.
        const healedToResume = '2026-08-17T12:51:00.000Z';
        expect(legacyShiftTotal(sessions, healedToResume, now)).toBeCloseTo(1.45, 5);
        // Die neue Logik lässt sich davon nicht beirren.
        expect(shiftTotal(sessions, now)).toBeCloseTo(4.7, 5);
    });

    it('bleibt korrekt, wenn der Schicht-Start gar nicht bekannt ist', () => {
        expect(shiftTotal(sessions, now)).toBeCloseTo(4.7, 5);
    });

    it('zählt auch mehrere Pausen über den Tag zusammen', () => {
        const many = [
            entry('2026-08-17T08:00:00.000Z', '2026-08-17T10:00:00.000Z'), // 2 h
            entry('2026-08-17T10:30:00.000Z', '2026-08-17T12:00:00.000Z'), // 1,5 h
            entry('2026-08-17T13:00:00.000Z', '2026-08-17T14:00:00.000Z'), // 1 h
        ];
        expect(shiftTotal(many, now)).toBeCloseTo(4.5, 5);
    });
});
