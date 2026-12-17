export type PricingRule = 'margin' | 'markup' | 'discount';

/** Margin uses the selling price as denominator. Markup uses cost. */
export function priceFromPercent(rule: PricingRule, base: number, input: string): number | null {
    if (!/^\d{1,5}([.,]\d{1,2})?$/.test(input.trim()) || !Number.isFinite(base) || base <= 0) return null;
    const points = Math.round(Number(input.replace(',', '.')) * 100);
    if ((rule === 'margin' && points >= 10000) || (rule === 'discount' && points > 10000)) return null;
    const cents = Math.round((base + Number.EPSILON) * 100);
    const numerator = cents * (rule === 'margin' ? 10000 : rule === 'markup' ? 10000 + points : 10000 - points);
    if (!Number.isSafeInteger(numerator)) return null;
    return Math.round(numerator / (rule === 'margin' ? 10000 - points : 10000)) / 100;
}
