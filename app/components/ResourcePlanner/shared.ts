import { Employee } from '../../types';

// ─── Allocation-Status — Single Source of Truth für Karten- UND Tabellen-Ansicht ──
// Beide Ansichten nutzen exakt dieselben Optionen, Labels und Farben.
export const ALLOCATION_STATUS_OPTIONS = [
    'Prio/Asap',
    'Bearbeitung möglich',
    'Geplant',
    'Warten auf Kundenfeedback',
    'Erledigt',
] as const;

export type AllocStatus = typeof ALLOCATION_STATUS_OPTIONS[number];

// Farben über semantische Tokens (theme-/dark-aware via CSS-Vars) statt Palette-Literale.
export const STATUS_CONFIG: Record<AllocStatus, { border: string; badge: string; label: string }> = {
    'Prio/Asap':                 { border: 'border-l-danger',  badge: 'bg-danger-subtle text-danger-text',   label: 'Prio/Asap' },
    'Bearbeitung möglich':       { border: 'border-l-success', badge: 'bg-success-subtle text-success-text', label: 'Bearbeitung möglich' },
    'Geplant':                   { border: 'border-l-strong',  badge: 'bg-subtle text-text-muted',           label: 'Geplant' },
    'Warten auf Kundenfeedback': { border: 'border-l-warning', badge: 'bg-warning-subtle text-warning-text', label: 'Warten auf Kundenfeedback' },
    'Erledigt':                  { border: 'border-l-info',    badge: 'bg-info-subtle text-info-text',       label: 'Erledigt' },
};

export function getStatusConfig(s?: string) {
    return STATUS_CONFIG[(s as AllocStatus)] ?? STATUS_CONFIG['Geplant'];
}

// ─── Kapazität ────────────────────────────────────────────────────────────────
// Soll-Stunden eines Mitarbeiters für einen Wochentag-Index (0 = Mo … 4 = Fr).
// Quelle: employees.weekly_schedule [Mo,Di,Mi,Do,Fr,Sa,So] (vom Admin gepflegt).
// Fallback 8h, wenn kein Wochenplan hinterlegt ist.
export function dayCapacity(employee: Employee, dayIdx: number): number {
    const sched = employee.weekly_schedule;
    if (Array.isArray(sched) && sched.length > dayIdx && typeof sched[dayIdx] === 'number') {
        return sched[dayIdx];
    }
    return 8;
}
