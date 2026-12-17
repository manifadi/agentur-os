import { describe, expect, it } from 'vitest';
import { dueDay, parseAmount, receivable } from '../receivables';

const today = new Date(2026, 11, 10, 15);
const inv = (over: object = {}) => ({ id: 'a', status: 'sent', total_gross: 1200, invoice_date: '2026-12-01', ...over }) as any;
const pay = (amount: number, invoice_id = 'a') => ({ id: String(amount), invoice_id, amount, paid_on: '2026-12-05' }) as any;
const remind = (level: number, due_on: string) => ({ id: String(level), invoice_id: 'a', level, due_on }) as any;

describe('dueDay', () => {
    it('nimmt die gespeicherte Fälligkeit, sonst Rechnungsdatum plus Zahlungsziel', () => {
        expect(dueDay(inv({ due_date: '2026-12-31' }))).toBe('2026-12-31');
        expect(dueDay(inv(), 30)).toBe('2026-12-31');
        expect(dueDay(inv({ document_date: '2026-12-10' }), 14)).toBe('2026-12-24');
    });
});

describe('receivable', () => {
    it('ist am Fälligkeitstag noch nicht überfällig, am Tag danach schon', () => {
        expect(receivable(inv({ due_date: '2026-12-10' }), [], [], today).state).toBe('open');
        expect(receivable(inv({ due_date: '2026-12-09' }), [], [], today)).toMatchObject({ state: 'overdue', daysLate: 1, nextLevel: 1 });
    });
    it('rechnet Teilzahlungen in Cent und ignoriert fremde Zahlungen', () => {
        const r = receivable(inv({ total_gross: 0.3 }), [pay(0.1), pay(0.2)], [], today);
        expect(r).toMatchObject({ state: 'paid', open: 0 });
        expect(receivable(inv(), [pay(200), pay(999, 'b')], [], today)).toMatchObject({ state: 'partial', open: 1000, paid: 200 });
    });
    it('wird durch Überzahlung nicht negativ', () => {
        expect(receivable(inv(), [pay(1300)], [], today)).toMatchObject({ state: 'paid', open: 0, paid: 1300 });
    });
    it('verlängert die Frist mit der letzten Mahnung und zählt die Stufe hoch', () => {
        const late = inv({ due_date: '2026-11-01' });
        expect(receivable(late, [], [remind(1, '2026-12-20')], today)).toMatchObject({ state: 'open', due: '2026-12-20', nextLevel: 2 });
        expect(receivable(late, [], [remind(1, '2026-11-20'), remind(2, '2026-12-01'), remind(3, '2026-12-08')], today)).toMatchObject({ state: 'overdue', daysLate: 2, nextLevel: null });
    });
    it('behandelt Storno, Stornobeleg und Entwurf nicht als Forderung', () => {
        for (const [over, state] of [[{ status: 'canceled' }, 'canceled'], [{ status: 'final', cancels_invoice_id: 'x', total_gross: -1200 }, 'reversal'], [{ status: 'draft' }, 'draft']] as const)
            expect(receivable(inv({ due_date: '2026-01-01', ...over }), [], [], today)).toMatchObject({ state, open: 0, daysLate: 0 });
    });
    it('weist auf festgeschriebene, aber nicht versendete Rechnungen hin', () => {
        expect(receivable(inv({ status: 'final' }), [], [], today).state).toBe('unsent');
    });
    it('zählt Tage auch über die Zeitumstellung richtig', () => {
        expect(receivable(inv({ due_date: '2026-10-20' }), [], [], new Date(2026, 9, 30)).daysLate).toBe(10);
    });
});

describe('parseAmount', () => {
    it('versteht deutsche und englische Schreibweise', () => {
        expect(parseAmount('1.234,50')).toBe(1234.5);
        expect(parseAmount('1,234.50')).toBe(1234.5);
        expect(parseAmount('1234,5')).toBe(1234.5);
        expect(parseAmount('1234.5')).toBe(1234.5);
        expect(parseAmount('1.234')).toBe(1234);
        expect(parseAmount('€ 80')).toBe(80);
        expect(parseAmount('-50')).toBe(-50);
    });
    it('lehnt Unsinn ab', () => {
        for (const x of ['', 'abc', '1,234,5x', '1,234']) expect(parseAmount(x)).toBeNull();
    });
});
