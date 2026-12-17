import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Download, Trash2, X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { AgencySettings, Client, ClientContact, InvoicePayment, InvoiceReminder, ProjectInvoice } from '../../types';
import { parseIsoLocal } from '../../utils/date';
import { Receivable, invoiceDay } from '../../utils/receivables';
import { eur } from '../Projects/documentTabShared';
import ConfirmModal from '../Modals/ConfirmModal';
import SidePanel from '../UI/SidePanel';
import PaymentDialog from './PaymentDialog';
import PaymentPill from './PaymentPill';
import ReminderDialog from './ReminderDialog';

export async function openInvoicePdf(invoice: Pick<ProjectInvoice, 'pdf_url'>, errorText: string) {
    if (!invoice.pdf_url) return;
    const { data, error } = await supabase.storage.from('invoices').createSignedUrl(invoice.pdf_url, 3600);
    if (error || !data?.signedUrl) { toast.error(errorText); return; }
    window.open(data.signedUrl, '_blank');
}

export type InvoiceAction = 'payment' | 'reminder';

/** Eine festgeschriebene Rechnung: was ist offen, was kam herein, was wurde gemahnt. */
export default function InvoicePanel({ invoice, value, payments, reminders, ready, client, agency, subtitle, start, onOpenProject, onChanged, onClose }: {
    invoice: ProjectInvoice;
    value: Receivable;
    payments: InvoicePayment[];
    reminders: InvoiceReminder[];
    /** false: Zahlungen sind nicht verfügbar, dann gibt es auch keine Aktionen dafür. */
    ready: boolean;
    client: Client | null;
    agency: AgencySettings | null;
    subtitle?: string;
    /** Öffnet gleich den passenden Dialog. */
    start?: InvoiceAction;
    onOpenProject?: () => void;
    onChanged: () => void;
    onClose: () => void;
}) {
    const { t, i18n } = useTranslation();
    const [dialog, setDialog] = useState<InvoiceAction | null>(start ?? null);
    const [remove, setRemove] = useState<{ table: 'invoice_payments' | 'invoice_reminders'; id: string } | null>(null);
    const [contact, setContact] = useState<ClientContact | null>(null);
    const [contactLoaded, setContactLoaded] = useState(!invoice.invoice_contact_id);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!invoice.invoice_contact_id) return;
        let current = true;
        supabase.from('client_contacts').select('*').eq('id', invoice.invoice_contact_id).maybeSingle()
            .then(({ data }) => { if (current) { setContact(data); setContactLoaded(true); } });
        return () => { current = false; };
    }, [invoice.invoice_contact_id]);

    const date = (iso: string | Date) => (typeof iso === 'string' ? parseIsoLocal(iso) : iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' });
    const own = payments.filter(p => p.invoice_id === invoice.id).sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    const sent = reminders.filter(r => r.invoice_id === invoice.id).sort((a, b) => a.level - b.level);
    const claim = ready && value.open > 0;

    const markSent = async () => {
        setBusy(true);
        const { error } = await supabase.rpc('mark_invoice_sent', { p_invoice_id: invoice.id });
        setBusy(false);
        if (error) { console.error('[Rechnung]', error.message); toast.error(t('receivables.saveError')); return; }
        onChanged();
    };
    const confirmRemove = async () => {
        if (!remove) return;
        const { error } = await supabase.from(remove.table).delete().eq('id', remove.id);
        setRemove(null);
        if (error) { console.error('[Zahlung]', error.message); toast.error(t('receivables.deleteError')); return; }
        onChanged();
    };
    const reminderPdf = async (reminder: InvoiceReminder) => {
        try {
            const { downloadReminder } = await import('./reminderPdf');
            await downloadReminder({ reminder, invoice, agency, client, contact });
        } catch (e) { console.error('[Mahnung] PDF', e); toast.error(t('receivables.pdfError')); }
    };

    const iconButton = (label: string, icon: React.ReactNode, onClick: () => void) => (
        <button type="button" onClick={onClick} title={label} aria-label={label} className="side-icon-btn !w-8 !h-8">{icon}</button>
    );
    const row = 'flex items-center gap-2 min-h-[48px] border-t border-subtle first-of-type:border-0 text-[13px]';

    return (
        <SidePanel label={invoice.sequential_number || invoice.invoice_number} onClose={onClose} width={400}>
            <div className="flex-1 min-h-0 overflow-y-auto p-7">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="ds-heading tabular-nums">{invoice.sequential_number || invoice.invoice_number}</h2>
                        {subtitle && <p className="ds-callout text-text-muted truncate">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2 -mt-1" title={t('common.close')} aria-label={t('common.close')}><X size={16} /></button>
                </div>

                <div className="flex items-center justify-between gap-3 mt-6">
                    <span className="ds-display tabular-nums">{eur(claim ? value.open : invoice.total_gross)}</span>
                    {ready ? <PaymentPill value={value} /> : <span className="text-text-muted text-sm">{t('workflows.unavailable')}</span>}
                </div>

                <dl className="mt-5 text-[13px]">
                    {([
                        claim && value.paid > 0 && [t('invoices.gross'), eur(invoice.total_gross)],
                        [t('invoices.date'), date(invoiceDay(invoice))],
                        claim && [t('receivables.due'), date(value.due)],
                    ].filter(Boolean) as [string, string][]).map(([label, text]) => (
                        <div key={label} className="flex items-center justify-between min-h-[40px] border-t border-subtle"><dt className="text-text-muted">{label}</dt><dd className="tabular-nums text-text-primary">{text}</dd></div>
                    ))}
                </dl>

                {own.length > 0 && (
                    <section className="mt-7">
                        <h3 className="ds-title mb-2">{t('receivables.payments')}</h3>
                        {own.map(p => (
                            <div key={p.id} className={row}>
                                <span className="flex-1 min-w-0 text-text-secondary"><span className="tabular-nums">{date(p.paid_on)}</span>{p.note && <span className="block truncate text-[12px] text-text-muted">{p.note}</span>}</span>
                                <span className="tabular-nums font-semibold text-text-primary">{eur(p.amount)}</span>
                                {iconButton(t('receivables.deletePayment'), <Trash2 size={14} />, () => setRemove({ table: 'invoice_payments', id: p.id }))}
                            </div>
                        ))}
                    </section>
                )}

                {sent.length > 0 && (
                    <section className="mt-7">
                        <h3 className="ds-title mb-2">{t('receivables.reminders')}</h3>
                        {sent.map(r => (
                            <div key={r.id} className={row}>
                                <span className="flex-1 min-w-0 text-text-primary">{t(`receivables.level.${r.level}`)}<span className="block text-[12px] text-text-muted tabular-nums">{date(r.sent_on)}</span></span>
                                {contactLoaded && iconButton(t('receivables.downloadReminder'), <Download size={14} />, () => reminderPdf(r))}
                                {/* Nur die letzte Stufe lässt sich zurücknehmen, sonst fehlt eine in der Reihe. */}
                                {r === sent[sent.length - 1] && iconButton(t('receivables.deleteReminder'), <Trash2 size={14} />, () => setRemove({ table: 'invoice_reminders', id: r.id }))}
                            </div>
                        ))}
                    </section>
                )}
            </div>

            <div className="grid gap-2 p-5 border-t border-default">
                {ready && claim && <button type="button" onClick={() => setDialog('payment')} className="btn-dark">{t('receivables.addPayment')}</button>}
                {invoice.status === 'final' && claim && <button type="button" onClick={markSent} disabled={busy} className="btn-secondary">{t('invoice.markSent')}</button>}
                {ready && value.state === 'overdue' && value.nextLevel && <button type="button" onClick={() => setDialog('reminder')} className="btn-secondary">{t(`receivables.create.${value.nextLevel}`)}</button>}
                <div className="flex gap-2">
                    {invoice.pdf_url && <button type="button" onClick={() => openInvoicePdf(invoice, t('invoices.pdfError'))} className="btn-ghost flex-1">{t('invoices.openPdf')}</button>}
                    {onOpenProject && <button type="button" onClick={onOpenProject} className="btn-ghost flex-1">{t('receivables.toProject')}</button>}
                </div>
            </div>

            {ready && dialog === 'payment' && <PaymentDialog invoice={invoice} open={value.open} onClose={() => setDialog(null)} onSaved={onChanged} />}
            {ready && dialog === 'reminder' && value.nextLevel && contactLoaded && (
                <ReminderDialog invoice={invoice} level={value.nextLevel} open={value.open} client={client} contact={contact} agency={agency} onClose={() => setDialog(null)} onSaved={onChanged} />
            )}
            <ConfirmModal
                isOpen={!!remove} type="danger" confirmText={t('common.delete')}
                title={t(remove?.table === 'invoice_reminders' ? 'receivables.deleteReminderAsk' : 'receivables.deletePaymentAsk')}
                message={t('receivables.deleteText')} onConfirm={confirmRemove} onCancel={() => setRemove(null)}
            />
        </SidePanel>
    );
}
