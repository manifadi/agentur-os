import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PriceCalculator from '../Projects/PriceCalculator';
import { eur } from '../Projects/documentTabShared';
import { UNITS } from '../Projects/units';
import Dialog, { Field } from '../UI/Dialog';

interface Position {
    id: string;
    title: string;
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    isExternal: boolean;
    purchasePrice: number;
}

interface PositionEditModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (updatedPos: Position) => void;
    position: Position | null;
}

export default function PositionEditModal({ isOpen, onClose, onSave, position }: PositionEditModalProps) {
    const { t } = useTranslation();
    const [form, setForm] = useState<Position | null>(null);
    useEffect(() => { if (position) setForm({ ...position }); }, [position]);
    if (!isOpen || !form) return null;

    const set = (patch: Partial<Position>) => setForm({ ...form, ...patch });
    const number = (key: 'quantity' | 'unitPrice' | 'purchasePrice') => (
        <input type="number" step="any" className="input-field tabular-nums" value={form[key]} onChange={e => set({ [key]: parseFloat(e.target.value) || 0 })} />
    );
    const total = form.quantity * form.unitPrice;

    return (
        <Dialog
            title={t('calc.editPosition')} onClose={onClose} onSubmit={() => onSave(form)} width={560} className="space-y-5"
            footer={<>
                <span className="mr-auto text-[13px] text-text-muted">
                    {t('calc.total')} <strong className="font-semibold text-text-primary tabular-nums">{eur(total)}</strong>
                    {form.isExternal && <> · {t('calc.margin')} <strong className="font-semibold text-text-primary tabular-nums">{eur(total - form.quantity * form.purchasePrice)}</strong></>}
                </span>
                <button type="button" onClick={onClose} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" className="btn-dark">{t('common.apply')}</button>
            </>}
        >
            <Field label={t('calc.service')}><input autoFocus className="input-field" value={form.title} onChange={e => set({ title: e.target.value })} /></Field>
            <Field label={t('calc.description')}><textarea className="input-field h-28 resize-y" value={form.description} onChange={e => set({ description: e.target.value })} /></Field>
            <div className="flex items-center justify-between gap-4 text-[13px] text-text-primary">
                {t('calc.external')}
                <button type="button" role="switch" aria-checked={form.isExternal} aria-label={t('calc.external')} onClick={() => set({ isExternal: !form.isExternal })} className="switch" />
            </div>
            <div className={`grid grid-cols-2 gap-5 ${form.isExternal ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                <Field label={t('calc.quantity')}>{number('quantity')}</Field>
                <Field label={t('calc.unit')}>
                    <select className="input-field" value={form.unit} onChange={e => set({ unit: e.target.value })}>
                        {UNITS.map(u => <option key={u.value} value={u.value}>{t(u.label)}</option>)}
                        {!UNITS.some(u => u.value === form.unit) && <option value={form.unit}>{form.unit}</option>}
                    </select>
                </Field>
                {form.isExternal && <Field label={t('calc.purchase')}>{number('purchasePrice')}</Field>}
                <Field label={t('calc.price')}>{number('unitPrice')}</Field>
            </div>
            <PriceCalculator key={form.id + String(form.isExternal)}
                cost={form.isExternal ? form.purchasePrice : null} price={form.unitPrice}
                onApply={unitPrice => set({ unitPrice })} />
        </Dialog>
    );
}
