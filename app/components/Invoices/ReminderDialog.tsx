import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '../../supabaseClient';
import { AgencySettings, Client, ClientContact, ProjectInvoice } from '../../types';
import { addDays, isoLocal, parseIsoLocal } from '../../utils/date';
import { buildGreeting } from '../../utils/placeholders';
import { invoiceDay, parseAmount, reminderText } from '../../utils/receivables';
import { eur } from '../Projects/documentTabShared';
import Dialog, { Field } from '../UI/Dialog';

const day = (d: Date) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Nächste Mahnstufe: Text prüfen, Frist setzen, PDF herunterladen. Verschickt wird sie selbst. */
export default function ReminderDialog({ invoice, level, open, client, contact, agency, onClose, onSaved }: {
    invoice: ProjectInvoice;
    level: 1 | 2 | 3;
    open: number;
    client: Client | null;
    contact: ClientContact | null;
    agency: AgencySettings | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const [dueOn, setDueOn] = useState(isoLocal(addDays(new Date(), 7)));
    const [fee, setFee] = useState('');
    const [text, setText] = useState('');
    const [edited, setEdited] = useState(false);
    const [busy, setBusy] = useState(false);
    const feeValue = fee.trim() ? parseAmount(fee) : 0;

    // Frist und Spesen stehen im Text. Solange niemand ihn bearbeitet hat, zieht er mit.
    useEffect(() => {
        if (edited) return;
        setText(reminderText(level, {
            greeting: buildGreeting(contact), number: invoice.sequential_number || invoice.invoice_number,
            date: day(invoiceDay(invoice)), amount: eur(open + (feeValue || 0)), deadline: dueOn ? day(parseIsoLocal(dueOn)) : '…',
            sender: agency?.company_name,
        }));
    }, [edited, level, contact, invoice, open, feeValue, dueOn, agency?.company_name]);

    const save = async () => {
        if (!dueOn) { toast.error(t('receivables.dateError')); return; }
        if (feeValue === null || feeValue < 0) { toast.error(t('receivables.amountError')); return; }
        setBusy(true);
        const reminder = { level, sent_on: isoLocal(new Date()), due_on: dueOn, open_amount: open, fee: feeValue, text: text.trim() };
        const { error } = await supabase.from('invoice_reminders').insert([{ ...reminder, organization_id: invoice.organization_id, invoice_id: invoice.id }]);
        if (error) {
            console.error('[Mahnung]', error.message);
            toast.error(t('receivables.saveError'));
            setBusy(false);
            return;
        }
        try {
            const { downloadReminder } = await import('./reminderPdf');
            await downloadReminder({ reminder, invoice, agency, client, contact });
        } catch (e) { console.error('[Mahnung] PDF', e); toast.error(t('receivables.pdfError')); }
        onSaved();
        onClose();
    };

    return (
        <Dialog
            title={t(`receivables.level.${level}`)} onClose={onClose} onSubmit={save} dismissable={!busy && !edited} width={600} className="space-y-5"
            footer={<>
                <button type="button" onClick={onClose} disabled={busy} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={busy || !text.trim()} className="btn-dark disabled:opacity-40">{t('receivables.createPdf')}</button>
            </>}
        >
            <div className="grid grid-cols-2 gap-4">
                <Field label={t('receivables.newDeadline')}><input type="date" value={dueOn} min={isoLocal(new Date())} onChange={e => setDueOn(e.target.value)} className="input-field" /></Field>
                <Field label={t('receivables.fee')}><input inputMode="decimal" value={fee} placeholder="0,00" onChange={e => setFee(e.target.value)} className="input-field tabular-nums" /></Field>
            </div>
            <Field label={t('receivables.text')}><textarea value={text} onChange={e => { setText(e.target.value); setEdited(true); }} className="input-field h-64 resize-y" /></Field>
        </Dialog>
    );
}
