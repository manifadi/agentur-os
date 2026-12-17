import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '../../supabaseClient';
import { ProjectInvoice } from '../../types';
import { isoLocal } from '../../utils/date';
import { parseAmount } from '../../utils/receivables';
import Dialog, { Field } from '../UI/Dialog';

/** Zahlungseingang buchen. Vorausgefüllt mit dem offenen Betrag, meist reicht Enter. */
export default function PaymentDialog({ invoice, open, onClose, onSaved }: {
    invoice: ProjectInvoice;
    open: number;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const [amount, setAmount] = useState(open.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const [paidOn, setPaidOn] = useState(isoLocal(new Date()));
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    const save = async () => {
        const value = parseAmount(amount);
        if (!value) { toast.error(t('receivables.amountError')); return; }
        if (!paidOn) { toast.error(t('receivables.dateError')); return; }
        setBusy(true);
        const { error } = await supabase.from('invoice_payments').insert([{
            organization_id: invoice.organization_id, invoice_id: invoice.id, amount: value, paid_on: paidOn, note: note.trim() || null,
        }]);
        setBusy(false);
        if (error) { console.error('[Zahlung]', error.message); toast.error(t('receivables.saveError')); return; }
        toast.success(t('receivables.paymentSaved'));
        onSaved();
        onClose();
    };

    return (
        <Dialog
            title={t('receivables.addPayment')} onClose={onClose} onSubmit={save} dismissable={!busy} width={420} className="space-y-5"
            footer={<>
                <button type="button" onClick={onClose} disabled={busy} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={busy} className="btn-dark">{t('common.save')}</button>
            </>}
        >
            <div className="grid grid-cols-2 gap-4">
                <Field label={t('receivables.amount')}><input autoFocus inputMode="decimal" value={amount} onFocus={e => e.target.select()} onChange={e => setAmount(e.target.value)} className="input-field tabular-nums" /></Field>
                <Field label={t('receivables.receivedOn')}><input type="date" value={paidOn} max={isoLocal(new Date())} onChange={e => setPaidOn(e.target.value)} className="input-field" /></Field>
            </div>
            <Field label={t('receivables.note')}><input value={note} onChange={e => setNote(e.target.value)} className="input-field" /></Field>
        </Dialog>
    );
}
