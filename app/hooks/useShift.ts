import { useCallback, useEffect, useState } from 'react';
import { AttendanceEntry } from '../types';
import { isoLocal } from '../utils/date';

// Schicht = Klammer um die Stempel-Sessions eines Tages (Start … Stopp, mit
// Pausen dazwischen). Sie lebt nur im localStorage und steuert ausschließlich
// den Zustand (läuft / pausiert / aus). Die Zeiten selbst kommen immer aus
// attendance_entries. Wird einmal in der App-Shell gehalten, damit Seitenleiste,
// Dashboard und Zeiterfassung nie unterschiedliche Zustände zeigen.

export type ShiftStatus = 'idle' | 'running' | 'paused';

interface ShiftState {
    date: string;           // YYYY-MM-DD (lokal) — gilt nur für heute
    startedAt: string | null;
    ended: boolean;
}
const EMPTY: ShiftState = { date: '', startedAt: null, ended: false };
const key = (employeeId: string) => `vela:shift:${employeeId}`;

function read(employeeId: string): ShiftState {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(key(employeeId)) || 'null') as ShiftState | null;
        return parsed?.date === isoLocal(new Date()) ? parsed : EMPTY;
    } catch {
        return EMPTY;
    }
}

function write(employeeId: string, shift: ShiftState) {
    try { window.localStorage.setItem(key(employeeId), JSON.stringify(shift)); } catch { /* ignore */ }
}

interface Args {
    employeeId?: string;
    openAttendance: AttendanceEntry | null;
    /** Liefern true, wenn das Stempeln gespeichert wurde. */
    clockIn: (at?: Date) => Promise<boolean>;
    clockOut: (at?: Date) => Promise<boolean>;
}

export function useShift({ employeeId, openAttendance, clockIn, clockOut }: Args) {
    const [shift, setShift] = useState<ShiftState>(EMPTY);

    // Lesen und Heilen in EINEM Effekt: getrennt liefen sie in ein Race, bei dem
    // der Schicht-Start nach einer Pause überschrieben wurde.
    useEffect(() => {
        if (!employeeId) { setShift(EMPTY); return; }
        const persisted = read(employeeId);
        if (persisted.startedAt && !(openAttendance && persisted.ended)) { setShift(persisted); return; }
        if (openAttendance) {
            const healed = { date: isoLocal(new Date()), startedAt: openAttendance.clock_in, ended: false };
            setShift(healed);
            write(employeeId, healed);
        } else {
            setShift(EMPTY);
        }
    }, [employeeId, openAttendance]);

    const persist = useCallback((next: ShiftState) => {
        if (!employeeId) return;
        setShift(next);
        write(employeeId, next);
    }, [employeeId]);

    const shiftStatus: ShiftStatus = openAttendance
        ? 'running'
        : shift.date === isoLocal(new Date()) && shift.startedAt && !shift.ended ? 'paused' : 'idle';

    const startShift = useCallback(async (startAt?: Date) => {
        const startedAt = (startAt ?? new Date()).toISOString();
        const ok = await clockIn(startAt);
        if (ok) persist({ date: isoLocal(new Date()), startedAt, ended: false });
        return ok;
    }, [clockIn, persist]);

    const pauseShift = clockOut;

    // Weiter = neue Session, die Klammer bleibt bestehen.
    const resumeShift = useCallback(async () => {
        const ok = await clockIn();
        if (ok && shift.startedAt) persist({ ...shift, ended: false });
        return ok;
    }, [clockIn, persist, shift]);

    const stopShift = useCallback(async (at?: Date) => {
        const ok = openAttendance ? await clockOut(at) : true;
        if (ok) persist({ ...shift, ended: true });
        return ok;
    }, [openAttendance, clockOut, persist, shift]);

    return { shiftStatus, startShift, pauseShift, resumeShift, stopShift };
}
