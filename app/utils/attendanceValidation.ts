import { AttendanceEntry } from '../types';

/**
 * Plausibilitäts-Prüfungen für Stempelzeiten.
 *
 * Bewusst als reine Funktion gehalten (keine DB, kein React), damit die Regeln
 * testbar sind und an jeder Eingabestelle identisch gelten.
 */

/** Längste plausible Session — darüber ist es fast sicher ein Tippfehler. */
export const MAX_SESSION_HOURS = 16;

export interface AttendanceDraft {
    clockIn: Date;
    /** null = offene Session (läuft noch). */
    clockOut: Date | null;
}

function fmtTime(d: Date): string {
    return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function fmtRange(from: Date, to: Date | null): string {
    return `${fmtTime(from)}–${to ? fmtTime(to) : 'offen'}`;
}

/**
 * Prüft einen Stempelzeit-Entwurf gegen die bereits erfassten Sessions.
 * Liefert die erste verletzte Regel als Meldung, sonst null.
 */
export function validateAttendanceEntry(args: {
    draft: AttendanceDraft;
    /** Bereits erfasste Sessions desselben Mitarbeiters (inkl. der bearbeiteten). */
    existing?: AttendanceEntry[];
    /** Beim Bearbeiten: eigene ID, damit man sich nicht mit sich selbst überschneidet. */
    editingId?: string | null;
    now?: Date;
    maxSessionHours?: number;
}): string | null {
    const {
        draft, existing = [], editingId = null,
        now = new Date(), maxSessionHours = MAX_SESSION_HOURS,
    } = args;
    const { clockIn, clockOut } = draft;

    if (Number.isNaN(clockIn.getTime())) return 'Bitte einen gültigen Beginn angeben.';
    if (clockOut && Number.isNaN(clockOut.getTime())) return 'Bitte ein gültiges Ende angeben.';

    // Zukunft: Arbeitszeit kann nur erfasst werden, nachdem sie stattgefunden hat.
    if (clockIn.getTime() > now.getTime()) {
        return 'Der Beginn darf nicht in der Zukunft liegen.';
    }
    if (clockOut && clockOut.getTime() > now.getTime()) {
        return 'Das Ende darf nicht in der Zukunft liegen.';
    }

    if (clockOut) {
        // Deckt „von jetzt bis vorhin" und Null-Dauer ab.
        if (clockOut.getTime() <= clockIn.getTime()) {
            return 'Das Ende muss nach dem Beginn liegen.';
        }
        const hours = (clockOut.getTime() - clockIn.getTime()) / 3_600_000;
        if (hours > maxSessionHours) {
            return `Ein Eintrag kann nicht länger als ${maxSessionHours} Stunden dauern (aktuell ${hours.toFixed(1)} h).`;
        }
    }

    const others = existing.filter(e => e.id !== editingId);

    // Zwei offene Sessions gleichzeitig ergeben keinen Sinn (und die DB verbietet es).
    if (!clockOut && others.some(e => !e.clock_out)) {
        return 'Es läuft bereits eine offene Session — bitte dort zuerst ein Ende eintragen.';
    }

    // Überschneidung: eine offene Gegen-Session gilt bis „jetzt".
    const draftStart = clockIn.getTime();
    const draftEnd = clockOut ? clockOut.getTime() : now.getTime();
    for (const e of others) {
        const otherStart = new Date(e.clock_in).getTime();
        const otherEnd = e.clock_out ? new Date(e.clock_out).getTime() : now.getTime();
        if (Number.isNaN(otherStart)) continue;
        if (draftStart < otherEnd && otherStart < draftEnd) {
            return `Überschneidet sich mit einer bestehenden Zeit (${fmtRange(new Date(e.clock_in), e.clock_out ? new Date(e.clock_out) : null)}).`;
        }
    }

    return null;
}
