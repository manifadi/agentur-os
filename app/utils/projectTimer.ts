import { ProjectTimer } from '../types';

/** Bisher gelaufene Sekunden: gesammelte Zeit plus laufender Abschnitt. */
export function timerSeconds(timer: ProjectTimer, now: number = Date.now()): number {
    const running = timer.started_at ? (now - new Date(timer.started_at).getTime()) / 1000 : 0;
    return Math.floor((timer.accumulated_seconds || 0) + Math.max(0, running));
}

/** Auf Viertelstunden gerundet, mindestens 0,25 h — Vorschlag fürs Buchen. */
export function bookableHours(seconds: number): number {
    return Math.max(0.25, Math.round(seconds / 900) / 4);
}

/** Sekunden als hh:mm:ss. */
export function fmtClock(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
