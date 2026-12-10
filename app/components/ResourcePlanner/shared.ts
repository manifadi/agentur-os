import { Absence, Employee, Project, ResourceAllocation } from '../../types';
import { isoLocal } from '../../utils/date';
import { absencesOnDate, capacityFactorForAbsence } from '../../utils/absences';

// ─── Tage ─────────────────────────────────────────────────────────────────────
export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const;
export type Day = typeof DAYS[number];

// ─── Status ───────────────────────────────────────────────────────────────────
// `value` steht so in der Datenbank und darf sich nicht ändern, angezeigt wird
// die Übersetzung. „Geplant" ist der Standard und bewusst unauffällig (Ring).
export const ALLOCATION_STATUS = [
    { value: 'Geplant',                   i18n: 'resources.status.scheduled', color: 'transparent' },
    { value: 'Bearbeitung möglich',       i18n: 'resources.status.start',     color: 'var(--color-info)' },
    { value: 'Unterlagen fehlen',         i18n: 'resources.status.planned',   color: 'var(--text-placeholder)' },
    { value: 'Prio/Asap',                 i18n: 'resources.status.asap',      color: 'var(--color-danger)' },
    { value: 'Warten auf Kundenfeedback', i18n: 'resources.status.waiting',   color: 'var(--color-warning)' },
    { value: 'Erledigt',                  i18n: 'resources.status.done',      color: 'var(--color-success)' },
];
export const statusOf = (value?: string) => ALLOCATION_STATUS.find(s => s.value === value) ?? ALLOCATION_STATUS[0];

// ─── Stunden ──────────────────────────────────────────────────────────────────
/** "1,5" / "1.5" → 1.5. Leer → 0, ungültig → null. */
export function parseHours(input: string): number | null {
    const s = input.trim().replace(',', '.');
    if (!s) return 0;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 24) return null;
    return Math.round(n * 100) / 100;
}
export const fmtHours = (n: number) => n.toLocaleString('de-AT', { maximumFractionDigits: 2 });
export const allocTotal = (a: ResourceAllocation) => DAYS.reduce((s, d) => s + (Number(a[d]) || 0), 0);

// ─── Kapazität ────────────────────────────────────────────────────────────────
// Soll-Stunden eines Mitarbeiters für einen Wochentag-Index (0 = Mo … 6 = So).
// Quelle: employees.weekly_schedule (vom Admin gepflegt). Fallback 8 h.
export function dayCapacity(employee: Employee, dayIdx: number): number {
    const sched = employee.weekly_schedule;
    if (Array.isArray(sched) && sched.length > dayIdx && typeof sched[dayIdx] === 'number') {
        return sched[dayIdx];
    }
    return 8;
}

export interface DayPlan {
    date: Date;
    planned: number;
    capacity: number;      // Soll nach Abzug von Abwesenheiten
    over: boolean;
    absence: Absence | null;
    partial: boolean;      // Abwesenheit nur für einen Teil des Tages
    blocked: boolean;      // ganztägig weg
}

/** Verdichtet Planung, Soll und Abwesenheiten einer Person zu fünf Tagen. */
export function buildWeek(employee: Employee, allocations: ResourceAllocation[], absences: Absence[], days: Date[]): DayPlan[] {
    return days.map((date, i) => {
        const iso = isoLocal(date);
        const list = absencesOnDate(employee.id, date, absences);
        // Homeoffice mindert das Soll nicht, also zählt die andere Abwesenheit.
        const absence = list.find(a => a.type !== 'home_office') ?? list[0] ?? null;
        const partial = !!absence && (
            !!absence.start_time
            || (absence.half_day === 'start' && iso === absence.start_date)
            || (absence.half_day === 'end' && iso === absence.end_date)
        );
        const factor = !absence ? 1 : partial
            ? (1 + capacityFactorForAbsence(absence.type)) / 2
            : capacityFactorForAbsence(absence.type);
        const planned = allocations.reduce((s, a) => s + (Number(a[DAYS[i]]) || 0), 0);
        const capacity = dayCapacity(employee, i) * factor;
        return { date, planned, capacity, over: planned > capacity, absence, partial, blocked: factor === 0 };
    });
}

/** Einplanen dürfen Admins und alle, die ein Projekt leiten. */
export function canPlanResources(user: Employee | undefined, projects: Project[]): boolean {
    return !!user && (user.role === 'admin' || projects.some(p => p.project_manager_id === user.id));
}
