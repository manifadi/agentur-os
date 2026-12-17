import React from 'react';
import { Document, Page, Text, View } from '@react-pdf/renderer';
import { AgencySettings, Client, ClientContact, InvoiceReminder, ProjectInvoice } from '../../types';
import { parseIsoLocal } from '../../utils/date';
import { REMINDER_TITLE, invoiceDay } from '../../utils/receivables';
import { PdfFooter, PdfHeader, styles } from './InvoicePDF';

const fmt = (n: number) => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EUR';
const day = (d: Date) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function ReminderPDF({ reminder, invoice, agency, client, contact }: {
    reminder: Pick<InvoiceReminder, 'level' | 'sent_on' | 'due_on' | 'open_amount' | 'fee' | 'text'>;
    invoice: ProjectInvoice;
    agency: AgencySettings | null;
    client: Client | null;
    contact: ClientContact | null;
}) {
    const number = invoice.sequential_number || invoice.invoice_number;
    const open = Number(reminder.open_amount) || 0;
    const fee = Number(reminder.fee) || 0;
    const paid = Number(invoice.total_gross) - open;
    const rows: [string, string][] = [
        ['Datum', day(parseIsoLocal(reminder.sent_on))],
        ['Rechnungs-Nr.', number],
        ['Rechnung vom', day(invoiceDay(invoice))],
        ['Zahlbar bis', day(parseIsoLocal(reminder.due_on))],
    ];
    const sums: [string, number][] = [['Rechnungsbetrag', Number(invoice.total_gross)]];
    if (paid >= 0.01) sums.push(['Bereits bezahlt', -paid]);
    if (fee > 0) sums.push(['Mahnspesen', fee]);

    return (
        <Document title={`${REMINDER_TITLE[reminder.level]} ${number}`}>
            <Page size="A4" style={styles.page}>
                <PdfHeader agency={agency} />

                <View style={styles.metaContainer}>
                    <View style={styles.addressBlock}>
                        {(client?.full_name || client?.name) ? <Text style={{ fontSize: 9, marginTop: 4 }}>{client?.full_name || client?.name}</Text> : null}
                        {contact?.name ? <Text style={{ fontSize: 9 }}>{contact.name}</Text> : null}
                        {client?.address ? <Text style={{ fontSize: 9 }}>{client.address}</Text> : null}
                    </View>
                    <View style={styles.metaBlock}>
                        {rows.map(([label, value]) => (
                            <View key={label} style={styles.metaRow}>
                                <Text style={styles.metaLabel}>{label}</Text>
                                <Text style={styles.metaValue}>{value}</Text>
                            </View>
                        ))}
                    </View>
                </View>

                <View style={styles.titleBlock}>
                    <Text style={styles.mainTitle}>{REMINDER_TITLE[reminder.level]}</Text>
                </View>

                <View style={{ marginBottom: 24 }} wrap={false}>
                    {sums.map(([label, value]) => (
                        <View key={label} style={styles.totalRow}>
                            <Text style={styles.totalLabel}>{label}</Text>
                            <Text style={styles.totalValue}>{fmt(value)}</Text>
                        </View>
                    ))}
                    <View style={[styles.totalRow, { borderTopWidth: 1, borderTopColor: '#000', marginTop: 4, paddingTop: 4 }]}>
                        <Text style={styles.totalLabelBold}>Offener Betrag</Text>
                        <Text style={styles.totalValueBold}>{fmt(open + fee)}</Text>
                    </View>
                </View>

                <Text style={[styles.textBlock, { textAlign: 'left' }]}>{reminder.text}</Text>

                <PdfFooter agency={agency} />
            </Page>
        </Document>
    );
}
