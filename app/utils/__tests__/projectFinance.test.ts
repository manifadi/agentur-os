import { describe, it, expect } from 'vitest';
import { billedNet, billedPercent, entryCost, fmtEur, hoursByService, laborBudget, openNet, plannedHours, remainingPlan, weeklyHours } from '../projectFinance';

const inv = (id: string, day: number, type: string, x: any = {}): any => ({
    id, billing_type: type, status: 'final', created_at: `2026-11-${String(day).padStart(2, '0')}T10:00:00Z`, billed_data: { title: '' }, ...x,
});
const pos = (id: string, quantity: number, unit_price: number, x: any = {}): any => ({ id, quantity, unit_price, unit: 'Stunden', ...x });

describe('billedPercent', () => {
    it('rechnet Teilrechnungen vom jeweiligen Rest', () => {
        const a = inv('a', 1, 'fraction', { billing_fraction: 0.5 });
        const b = inv('b', 2, 'fraction', { billing_fraction: 0.5 });
        expect(billedPercent('p', [a])).toBe(50);
        expect(billedPercent('p', [b, a])).toBe(75); // Reihenfolge der Liste egal
        expect(billedPercent('p', [a, b, inv('c', 3, 'full')])).toBe(100);
    });
    it('gibt nach einem Storno wieder alles frei', () => {
        const orig = inv('a', 1, 'full', { status: 'canceled', canceled_at: '2026-11-05T10:00:00Z' });
        const storno = inv('s', 5, 'full', { cancels_invoice_id: 'a' });
        expect(billedPercent('p', [orig, storno])).toBe(0);
        expect(billedPercent('p', [orig, storno, inv('n', 6, 'full')])).toBe(100);
    });
    it('kennt nur den Anteil des Stornos, wenn danach weiter abgerechnet wurde', () => {
        const orig = inv('a', 1, 'fraction', { billing_fraction: 0.3, status: 'canceled', canceled_at: '2026-11-05T10:00:00Z' });
        const rest = inv('b', 2, 'full'); // hat nur die übrigen 70 % abgerechnet
        expect(billedPercent('p', [orig, rest, inv('s', 5, 'fraction', { cancels_invoice_id: 'a' })])).toBe(70);
    });
    it('zählt Einzelpositionen nur für die genannte Position', () => {
        const i = inv('a', 1, 'positions', { billed_data: { title: '', items: [{ position_id: 'p', percentage: 40, amount: 0 }] } });
        expect(billedPercent('p', [i])).toBe(40);
        expect(billedPercent('q', [i])).toBe(0);
    });
});

describe('Projektzahlen', () => {
    const positions = [pos('p', 10, 100), pos('q', 2, 800, { unit: 'Tage' }), pos('x', 1, 500, { unit: 'Pauschal', is_external: true })];
    it('trennt Eigenleistung von Fremdleistung', () => {
        expect(laborBudget(positions)).toBe(2600);
        expect(plannedHours(positions)).toBe(26);
        expect(openNet(positions, [inv('a', 1, 'fraction', { billing_fraction: 0.5, total_net: 1550 })])).toBe(1550);
    });
    it('rechnet den offenen Betrag nach einer geänderten Kalkulation richtig', () => {
        const half = inv('a', 1, 'fraction', { billing_fraction: 0.5, total_net: 500 });
        expect(openNet([pos('p', 10, 100)], [half])).toBe(500);
        expect(openNet([pos('p', 20, 100)], [half])).toBe(1500); // aufgestockt: nicht 1.000
        expect(openNet([pos('p', 3, 100)], [half])).toBe(0);     // gekürzt: nie negativ
    });
    it('zählt stornierte Rechnungen und ihre Gegenbuchung nicht', () => {
        const orig = inv('a', 1, 'full', { status: 'canceled', total_net: 1000 });
        const storno = inv('s', 2, 'full', { cancels_invoice_id: 'a', total_net: -1000 });
        expect(billedNet([orig, storno])).toBe(0);
        expect(openNet([pos('p', 10, 100)], [orig, storno])).toBe(1000);
    });
    it('nimmt den Satz der Agentur-Position vor dem der Person', () => {
        expect(entryCost({ hours: '2', agency_positions: { hourly_rate: 120 }, employees: { hourly_rate: 80 } })).toBe(240);
        expect(entryCost({ hours: 2, agency_positions: null, employees: { hourly_rate: 80 } })).toBe(160);
        expect(entryCost({ hours: 2 })).toBe(0);
    });
    it('formatiert Beträge', () => expect(fmtEur(2760.4)).toBe('€ 2.760'));
});

describe('Auswertung', () => {
    const entry = (employee_id: string, date: string, hours: number, title: string | null = 'Grafik', rate = 100): any => ({
        id: date + employee_id, employee_id, date, hours, agency_positions: title ? { id: 't', title, hourly_rate: rate } : null,
    });
    const today = new Date(2026, 11, 10); // Donnerstag, KW 50
    const alloc = (employee_id: string, week_number: number, monday: number, year = 2026): any =>
        ({ employee_id, year, week_number, monday, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 });

    it('stellt Gebuchtes dem gleichnamigen Soll gegenüber', () => {
        const rows = hoursByService([pos('p', 10, 100, { title: 'Grafik' }), pos('q', 1, 900, { title: 'Druck', unit: 'Pauschal' })],
            [entry('a', '2026-12-07', 3, 'grafik '), entry('a', '2026-12-08', 2, null), entry('a', '2026-12-08', 1, 'Text')]);
        expect(rows).toEqual([
            { title: 'Grafik', planned: 10, booked: 3 },
            { title: null, planned: null, booked: 2 },
            { title: 'Text', planned: null, booked: 1 },
        ]);
    });
    it('füllt Wochen ohne Buchung auf', () => {
        expect(weeklyHours([entry('a', '2026-11-25', 4), entry('a', '2026-12-09', 2)], today)).toEqual([
            { monday: '2026-11-23', hours: 4 }, { monday: '2026-11-30', hours: 0 }, { monday: '2026-12-07', hours: 2 },
        ]);
        expect(weeklyHours([entry('a', '2025-01-08', 4)], today)).toHaveLength(12);
        expect(weeklyHours([], today)).toEqual([]);
    });
    it('zählt nur, was nach den Buchungen dieser Woche noch offen ist', () => {
        const plan = [alloc('a', 49, 40), alloc('a', 50, 8), alloc('a', 51, 5), alloc('b', 1, 2, 2027)];
        expect(remainingPlan(plan, [entry('a', '2026-12-07', 6)], () => 80, today)).toEqual({ hours: 9, cost: 7 * 100 + 2 * 80 });
        expect(remainingPlan([alloc('a', 50, 4)], [entry('a', '2026-12-07', 6)], () => 80, today)).toEqual({ hours: 0, cost: 0 });
    });
});
