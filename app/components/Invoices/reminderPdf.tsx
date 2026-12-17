import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { AgencySettings, Client, ClientContact, InvoiceReminder, ProjectInvoice } from '../../types';
import { REMINDER_TITLE } from '../../utils/receivables';
import ReminderPDF from '../Contracts/ReminderPDF';

/** Erzeugt die Mahnung aus dem gespeicherten Stand und lädt sie herunter. */
export async function downloadReminder(args: {
    reminder: Pick<InvoiceReminder, 'level' | 'sent_on' | 'due_on' | 'open_amount' | 'fee' | 'text'>;
    invoice: ProjectInvoice;
    agency: AgencySettings | null;
    client: Client | null;
    contact: ClientContact | null;
}) {
    const blob = await pdf(<ReminderPDF {...args} />).toBlob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${REMINDER_TITLE[args.reminder.level]} ${args.invoice.sequential_number || args.invoice.invoice_number}.pdf`.replace(/[/\\]/g, '-');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
