import { ProjectInvoice, ProjectPosition, ResourceAllocation } from '../types';
import { addDays, isoLocal, isoWeek, mondayOf, parseIsoLocal } from './date';

// Eine Quelle für alle Projektzahlen: Liste, Übersicht, Reporting und Rechnung
// rechnen hiermit, damit sie nie unterschiedliche Beträge zeigen.

type Position = Pick<ProjectPosition, 'id' | 'quantity' | 'unit_price'> & Partial<ProjectPosition>;
export type BillingInvoice = Pick<ProjectInvoice, 'id' | 'billing_type' | 'billing_fraction' | 'billed_data' | 'status' | 'created_at' | 'total_net'>
    & { cancels_invoice_id?: string | null; canceled_at?: string | null };
export interface CostEntry {
    hours: number | string;
    employees?: { hourly_rate?: number | string | null } | null;
    agency_positions?: { hourly_rate?: number | string | null } | null;
}

const HOURS_PER_DAY = 8;

export const positionNet = (p: Position) => (Number(p.quantity) || 0) * (Number(p.unit_price) || 0);
export const totalNet = (positions: Position[]) => positions.reduce((s, p) => s + positionNet(p), 0);

/** Budget der Eigenleistung. Fremdleistungen zählen nicht, weil darauf keine Stunden gebucht werden. */
export const laborBudget = (positions: Position[]) => totalNet(positions.filter(p => !p.is_external));

/** Kalkulierte Stunden. Pauschalen und Stück haben keine Stunden. */
export const positionHours = (p: Position) =>
    (p.is_external ? 0 : (Number(p.quantity) || 0) * (p.unit === 'Stunden' ? 1 : p.unit === 'Tage' ? HOURS_PER_DAY : 0));
export const plannedHours = (positions: Position[]) => positions.reduce((s, p) => s + positionHours(p), 0);

/** Stundensatz: erst die Agentur-Position, sonst der Satz der Person. */
export const entryRate = (e: CostEntry) => Number(e.agency_positions?.hourly_rate) || Number(e.employees?.hourly_rate) || 0;
export const entryCost = (e: CostEntry) => (Number(e.hours) || 0) * entryRate(e);

/**
 * Wie viel Prozent einer Position bereits abgerechnet sind.
 *
 * "Gesamt" und "Teilrechnung" beziehen sich immer auf den REST zum Zeitpunkt der
 * Rechnung. Darum werden sie der Reihe nach durchgerechnet. Stornierte Rechnungen
 * zählen am Ende nicht mehr, haben den Rest für spätere Rechnungen aber gemindert,
 * solange sie gültig waren. Stornobelege selbst sind nur die Gegenbuchung.
 */
export function billedPercent(positionId: string, invoices: BillingInvoice[]): number {
    const shares: { invoice: BillingInvoice; share: number }[] = [];
    const ordered = invoices
        .filter(i => !i.cancels_invoice_id)
        .sort((a, b) => time(a.created_at) - time(b.created_at));

    for (const invoice of ordered) {
        const before = shares
            .filter(s => s.invoice.status !== 'canceled' || time(s.invoice.canceled_at) > time(invoice.created_at))
            .reduce((sum, s) => sum + s.share, 0);
        const rest = Math.max(0, 100 - before);
        const share = invoice.billing_type === 'full' ? rest
            : invoice.billing_type === 'fraction' ? rest * (Number(invoice.billing_fraction) || 0)
                : Number(invoice.billed_data?.items?.find(x => x.position_id === positionId)?.percentage) || 0;
        shares.push({ invoice, share });
    }
    const sum = shares.filter(s => s.invoice.status !== 'canceled').reduce((x, s) => x + s.share, 0);
    return Math.min(100, Math.round(sum * 100) / 100);
}
const time = (iso?: string | null) => (iso ? new Date(iso).getTime() : 0);

/** Tatsächlich verrechneter Nettobetrag. Stornierte Rechnungen und ihre Gegenbuchung heben sich auf. */
export const billedNet = (invoices: BillingInvoice[]) =>
    invoices.filter(i => i.status !== 'canceled' && !i.cancels_invoice_id).reduce((s, i) => s + (Number(i.total_net) || 0), 0);

/**
 * Noch nicht abgerechneter Nettobetrag. Zählt die Beträge auf den Rechnungen und
 * nicht die Prozente, sonst verschiebt eine spätere Änderung der Kalkulation
 * rückwirkend, was schon verrechnet wurde.
 */
export const openNet = (positions: Position[], invoices: BillingInvoice[]) =>
    Math.max(0, Math.round((totalNet(positions) - billedNet(invoices)) * 100) / 100);

export const fmtEur = (n: number) => `€ ${Math.round(n).toLocaleString('de-DE')}`;

// ─── Auswertung eines Projekts ───────────────────────────────────────────────
export interface ProjectEntry extends CostEntry {
    id: string;
    employee_id: string;
    date: string;
    description?: string | null;
    employees?: { id: string; name: string; initials?: string; avatar_url?: string; hourly_rate?: number | null } | null;
    agency_positions?: { id: string; title: string; hourly_rate?: number | null } | null;
}

export interface ServiceHours { title: string | null; planned: number | null; booked: number }

/**
 * Gebuchte gegen kalkulierte Stunden je Leistung. Kalkulation und Buchung haben
 * keine gemeinsame ID, darum zählt der gleiche Name. Ohne Gegenstück in der
 * Kalkulation bleibt `planned` null, statt einen Sollwert zu erfinden.
 */
export function hoursByService(positions: Position[], entries: ProjectEntry[]): ServiceHours[] {
    const rows = new Map<string, ServiceHours>();
    const key = (title?: string | null) => (title ?? '').trim().toLowerCase();
    for (const p of positions) {
        const hours = positionHours(p);
        if (!hours) continue;
        const row = rows.get(key(p.title)) ?? { title: p.title || null, planned: 0, booked: 0 };
        rows.set(key(p.title), { ...row, planned: (row.planned ?? 0) + hours });
    }
    for (const e of entries) {
        const title = e.agency_positions?.title || null;
        const row = rows.get(key(title)) ?? { title, planned: null, booked: 0 };
        rows.set(key(title), { ...row, booked: row.booked + (Number(e.hours) || 0) });
    }
    return Array.from(rows.values());
}

/** Gebuchte Stunden je Kalenderwoche, lückenlos bis heute, höchstens `max` Wochen. */
export function weeklyHours(entries: ProjectEntry[], today: Date, max = 12): { monday: string; hours: number }[] {
    if (!entries.length) return [];
    const sums = new Map<string, number>();
    for (const e of entries) {
        const monday = isoLocal(mondayOf(parseIsoLocal(e.date)));
        sums.set(monday, (sums.get(monday) ?? 0) + (Number(e.hours) || 0));
    }
    const first = Array.from(sums.keys()).sort()[0];
    const weeks: { monday: string; hours: number }[] = [];
    for (let d = mondayOf(today); weeks.length < max && (isoLocal(d) >= first || !weeks.length); d = addDays(d, -7)) {
        weeks.unshift({ monday: isoLocal(d), hours: sums.get(isoLocal(d)) ?? 0 });
    }
    return weeks;
}

const allocHours = (a: ResourceAllocation) =>
    [a.monday, a.tuesday, a.wednesday, a.thursday, a.friday].reduce((s, h) => s + (Number(h) || 0), 0);

/**
 * Was laut Ressourcenplan noch dazukommt. In der laufenden Woche zählt nur, was
 * über die schon gebuchten Stunden der Person hinausgeht. Als Satz gilt der
 * bisherige Schnitt der Person in diesem Projekt, sonst ihr eigener Satz.
 */
export function remainingPlan(
    allocations: ResourceAllocation[], entries: ProjectEntry[],
    rateOf: (employeeId: string) => number, today: Date,
): { hours: number; cost: number } {
    const now = isoWeek(today);
    const monday = isoLocal(mondayOf(today));
    const sunday = isoLocal(addDays(mondayOf(today), 6));
    const sum = (list: ProjectEntry[], f: (e: ProjectEntry) => number) => list.reduce((s, e) => s + f(e), 0);

    const perPerson = new Map<string, { current: number; later: number }>();
    for (const a of allocations) {
        const diff = a.year - now.year || a.week_number - now.week;
        if (diff < 0) continue;
        const p = perPerson.get(a.employee_id) ?? { current: 0, later: 0 };
        if (diff === 0) p.current += allocHours(a); else p.later += allocHours(a);
        perPerson.set(a.employee_id, p);
    }

    let hours = 0, cost = 0;
    perPerson.forEach(({ current, later }, id) => {
        const own = entries.filter(e => e.employee_id === id);
        const bookedNow = sum(own.filter(e => e.date.slice(0, 10) >= monday && e.date.slice(0, 10) <= sunday), e => Number(e.hours) || 0);
        const ownHours = sum(own, e => Number(e.hours) || 0);
        const rest = Math.max(0, current - bookedNow) + later;
        hours += rest;
        cost += rest * ((ownHours ? sum(own, entryCost) / ownHours : 0) || rateOf(id));
    });
    return { hours, cost };
}
