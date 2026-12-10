import { describe, it, expect } from 'vitest';
import { bannerBars, dayBlocks, eventSpan, monthGrid, toItem, viennaToIso } from '../calendar';
import { isoLocal } from '../date';

const ev = (id: string, start_at: string, end_at: string, all_day = false): any => ({ id, title: id, start_at, end_at, all_day, color: 'blue' });
const local = (m: number, d: number, h = 0, min = 0, s = 0) => new Date(2026, m, d, h, min, s).toISOString();
const span = (e: any) => { const s = eventSpan(e); return [isoLocal(s.first), isoLocal(s.last)]; };

describe('Kalender', () => {
    it('liest ganztägige Termine ohne Zusatztag', () => {
        expect(span(ev('anbieter', '2026-12-07T00:00:00.000Z', '2026-12-10T00:00:00.000Z', true))).toEqual(['2026-12-07', '2026-12-09']);
        expect(span(ev('eintägig', '2026-12-07T00:00:00.000Z', '2026-12-08T00:00:00.000Z', true))).toEqual(['2026-12-07', '2026-12-07']);
        expect(span(ev('eigen', local(11, 7), local(11, 8, 23, 59, 59), true))).toEqual(['2026-12-07', '2026-12-08']);
        expect(span(ev('bis Mitternacht', local(11, 7, 20), local(11, 8)))).toEqual(['2026-12-07', '2026-12-07']);
    });
    it('legt mehrtägige Balken übereinander', () => {
        const days = [7, 8, 9, 10, 11].map(d => new Date(2026, 11, d));
        const items = [
            ev('a', '2026-12-05T00:00:00Z', '2026-12-09T00:00:00Z', true), ev('b', '2026-12-08T00:00:00Z', '2026-12-09T00:00:00Z', true),
            ev('c', '2026-12-09T00:00:00Z', '2026-12-20T00:00:00Z', true), ev('vorbei', '2026-12-04T00:00:00Z', '2026-12-07T00:00:00Z', true), ev('zeit', local(11, 8, 9), local(11, 8, 10)),
        ].map(e => toItem('own', e, 'blue'));
        expect(bannerBars(items, days).map(b => [b.item.id, b.from, b.to, b.lane])).toEqual([['a', 0, 1, 0], ['b', 1, 1, 1], ['c', 2, 4, 0]]);
    });
    it('teilt Termine über Mitternacht auf beide Tage', () => {
        const items = [toItem('own', ev('nacht', local(11, 7, 22), local(11, 8, 2)), 'blue')];
        expect(dayBlocks(items, new Date(2026, 11, 7))[0]).toMatchObject({ from: 1320, to: 1440 });
        expect(dayBlocks(items, new Date(2026, 11, 8))[0]).toMatchObject({ from: 0, to: 120 });
        expect(dayBlocks(items, new Date(2026, 11, 9))).toEqual([]);
    });
    it('zeigt nur nötige Wochen im Monat', () => {
        const grid = (m: number, y = 2026) => { const g = monthGrid(new Date(y, m, 15)); return [g.length / 7, isoLocal(g[0]), isoLocal(g[g.length - 1])]; };
        expect(grid(11)).toEqual([5, '2026-11-30', '2027-01-03']);
        expect(grid(1)).toEqual([5, '2026-01-26', '2026-03-01']);
        expect(grid(1, 2027)).toEqual([4, '2027-02-01', '2027-02-28']);
        expect(grid(7)).toEqual([6, '2026-07-27', '2026-09-06']);
    });
    it('rechnet Wiener Uhrzeiten um', () => {
        expect(viennaToIso('2026-12-07T09:00:00.0000000')).toBe('2026-12-07T08:00:00.000Z');
        expect(viennaToIso('2026-07-07T09:00:00')).toBe('2026-07-07T07:00:00.000Z');
    });
});
