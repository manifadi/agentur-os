import { describe, it, expect } from 'vitest';
import { projectSignals } from '../projectSignals';
import { registerCsv } from '../registerCsv';

describe('Project alerts', () => {
    const alerts = (used: number, budget = 100, toBill: number | null = null) =>
        projectSignals(null, false, '2026-12-17', { used, budget, usedPct: null, toBill });
    it('does not round before testing the threshold', () => {
        expect(alerts(89.99)).toEqual([]);
        expect(alerts(90)).toEqual(['nearBudget']);
        expect(alerts(100)).toEqual(['nearBudget']);
        expect(alerts(100.01)).toEqual(['overBudget']);
    });
    it('does not interpret missing budgets as overruns', () => {
        expect(alerts(120, 0)).toEqual([]);
        expect(alerts(120, 0, .01)).toEqual(['unbilled']);
    });
    it('ignores closed projects and today for late deadlines', () => {
        expect(projectSignals('2026-12-16', true, '2026-12-17')).toEqual([]);
        expect(projectSignals('2026-12-17', false, '2026-12-17')).toEqual([]);
        expect(projectSignals('2026-12-16T18:00', false, '2026-12-17')).toEqual(['late']);
    });
});
describe('Register export', () => {
    it('escapes separators and quotes, keeps numbers numeric', () => {
        expect(registerCsv([['A;"B"', -5.5]])).toBe('\uFEFF"A;""B""";-5,50');
    });
    it('guards spreadsheet formulas in text fields', () => {
        for (const prefix of ['=', '+', '-', '@']) {
            expect(registerCsv([['\t' + prefix + '1']])).toContain("'" + ' ' + prefix);
        }
    });
});

import { priceFromPercent } from '../pricing';
describe('Pricing', () => {
    it('distinguishes target margin from markup', () => {
        expect(priceFromPercent('margin', 80, '20')).toBe(100);
        expect(priceFromPercent('markup', 80, '20')).toBe(96);
    });
    it('rounds discounted cents only after the calculation', () => {
        expect(priceFromPercent('discount', 1.01, '50')).toBe(.51);
        expect(priceFromPercent('discount', 100, '12,5')).toBe(87.5);
        expect(priceFromPercent('discount', 100, '100')).toBe(0);
    });
    it('rejects invalid bases, percentages and division by zero', () => {
        expect(priceFromPercent('discount', 0, '10')).toBeNull();
        for (const raw of ['100', '-5', '110', '', 'foo', '1e3']) {
            expect(priceFromPercent('margin', 15, raw)).toBeNull();
        }
    });
});

import { provider, linkAllowed } from '../projectLinks';
describe('Document links', () => {
    it('matches the host and path, ignoring query strings', () => {
        expect(provider('https://www.figma.com/board/123')).toBe('FigJam');
        expect(provider('https://docs.google.com/spreadsheets/d/id')).toBe('Google Sheets');
        expect(provider('https://teams.microsoft.com/l/meetup-join/test')).toBe('Microsoft Teams');
        expect(provider('https://example.com/?ref=figma.com')).toBeUndefined();
        expect(provider('https://figma.com.example.com')).toBeUndefined();
    });
    it('keeps network paths and blocks executable schemes', () => {
        expect(linkAllowed('smb://files/projects')).toBe(true);
        expect(linkAllowed('\\\\server\\path')).toBe(true);
        expect(linkAllowed('javascript:void(0)')).toBe(false);
        expect(linkAllowed('https://user:password@example.org')).toBe(false);
    });
});
