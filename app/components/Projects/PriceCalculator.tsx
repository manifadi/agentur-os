import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PricingRule, priceFromPercent } from '../../utils/pricing';
import { eur } from './documentTabShared';

export default function PriceCalculator({ cost, price, onApply }: {
    cost: number | null; price: number; onApply: (price: number) => void;
}) {
    const { t } = useTranslation();
    const [rule, setRule] = useState<PricingRule>(cost === null ? 'discount' : 'margin');
    const [input, setInput] = useState('');
    const base = rule === 'discount' ? price : cost ?? 0;
    const result = priceFromPercent(rule, base, input);
    const apply = () => {
        if (result === null) return;
        onApply(result);
        setInput('');
    };
    return (
        <details className="rounded-md border border-default p-3 text-[13px]">
            <summary className="cursor-pointer font-semibold">{t('workflows.calculate')}</summary>
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_88px] gap-2">
                <select aria-label={t('workflows.calculate')} className="input-field" value={rule}
                    onChange={e => setRule(e.target.value as PricingRule)}>
                    {cost !== null && <option value="margin">{t('workflows.margin')}</option>}
                    {cost !== null && <option value="markup">{t('workflows.markup')}</option>}
                    <option value="discount">{t('workflows.discount')}</option>
                </select>
                <input aria-label={t('workflows.percent')} className="input-field" inputMode="decimal" placeholder="%"
                    value={input} onChange={e => setInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
            </div>
            <div className="my-3 text-text-muted text-[12px]">
                {t(rule === 'discount' ? 'calc.price' : 'calc.purchase')} · {eur(base)}. {t('workflows.onlyPrice')}
            </div>
            <div className="flex items-center justify-between flex-wrap gap-2">
                <output className="font-semibold tabular-nums">
                    {result !== null ? eur(result) : base <= 0 ? t('workflows.baseMissing') : input ? t('workflows.invalid') : '–'}
                </output>
                <button type="button" className="btn-secondary" disabled={result === null} onClick={apply}>{t('workflows.usePrice')}</button>
            </div>
        </details>
    );
}
