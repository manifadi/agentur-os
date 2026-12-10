import { describe, it, expect } from 'vitest';
import { cityOf, clientHistory, hoursByPerson, revenueNet, webUrl } from '../clients';

describe('Kunden', () => {
    it('findet den Ort in der Anschrift', () => {
        expect(cityOf('Hauptstraße 12\n4020 Linz\nÖsterreich')).toBe('Linz');
        expect(cityOf('Ring 3, 80331 München')).toBe('München');
        expect(cityOf('Hauptplatz 1, A-1010 Wien')).toBe('Wien');
        expect(cityOf('Nur Text')).toBe('');
        expect(cityOf(null)).toBe('');
    });
    it('verlinkt nur Webseiten', () => {
        expect(webUrl('www.beispiel.at')).toBe('https://www.beispiel.at');
        expect(webUrl('http://beispiel.at')).toBe('http://beispiel.at');
        expect(webUrl('javascript:alert(1)')).toBeNull();
        expect(webUrl(' ')).toBeNull();
    });
    it('rechnet Umsatz ohne Entwürfe und mit Stornos', () => {
        const i = (status: string, total_net: number): any => ({ status, total_net });
        expect(revenueNet([i('final', 1000), i('draft', 500), i('canceled', 300), i('final', -300)])).toBe(1000);
    });
    it('mischt den Verlauf nach Datum', () => {
        const list = clientHistory([{ id: 'l', created_at: '2026-12-02T10:00:00Z' } as any], [{ id: 'p', created_at: '2026-12-01T10:00:00Z' } as any],
            [{ id: 'r', project_id: 'p', status: 'sent', created_at: '2026-12-03T10:00:00Z' } as any, { id: 'e', project_id: 'p', status: 'draft', created_at: '2026-12-04T10:00:00Z' } as any]);
        expect(list.map(x => x.id)).toEqual(['r', 'l', 'p']);
    });
    it('summiert Stunden je Person', () => {
        expect(hoursByPerson([{ employee_id: 'a', hours: 1 }, { employee_id: 'b', hours: 4 }, { employee_id: 'a', hours: 2.5 }] as any)).toEqual([{ id: 'b', hours: 4 }, { id: 'a', hours: 3.5 }]);
    });
});
