import { InvoicePayment, InvoiceReminder, ProjectInvoice } from '../types';
import { addDays, isoLocal, parseIsoLocal } from './date';

// Offene Rechnungen. Die Rechnung selbst ist nach dem Festschreiben unveränderbar,
// darum ergibt sich ihr Zahlungsstand immer aus Betrag minus Zahlungen.

export const DEFAULT_TERMS = 14;
export const MAX_REMINDER_LEVEL = 3;

type Invoice = Pick<ProjectInvoice, 'id' | 'status' | 'total_gross' | 'invoice_date'>
    & Partial<Pick<ProjectInvoice, 'document_date' | 'due_date' | 'cancels_invoice_id' | 'created_at'>>;

export type PaymentState = 'draft' | 'canceled' | 'reversal' | 'paid' | 'overdue' | 'partial' | 'unsent' | 'open';

const cents = (n: number | string | null | undefined) => Math.round((Number(n) || 0) * 100);

/** Datum, das auf der Rechnung steht. Zeitstempel zählen in lokaler Zeit. */
export function invoiceDay(inv: Invoice): Date {
    if (inv.document_date) return parseIsoLocal(inv.document_date);
    const raw = inv.invoice_date || inv.created_at;
    if (!raw) return parseIsoLocal(isoLocal(new Date()));
    return raw.length <= 10 ? parseIsoLocal(raw) : new Date(raw);
}

/** Fälligkeit (YYYY-MM-DD). Ältere Rechnungen haben keine gespeichert, dort gilt das Zahlungsziel der Agentur. */
export const dueDay = (inv: Invoice, terms = DEFAULT_TERMS) =>
    inv.due_date?.slice(0, 10) || isoLocal(addDays(invoiceDay(inv), terms));

export interface Receivable {
    state: PaymentState;
    due: string;
    paid: number;
    open: number;
    /** Tage über der Frist, sonst 0. Eine Mahnung verlängert die Frist. */
    daysLate: number;
    /** Nächste Mahnstufe, null wenn die letzte schon verschickt ist. */
    nextLevel: 1 | 2 | 3 | null;
}

export function receivable(inv: Invoice, payments: InvoicePayment[], reminders: InvoiceReminder[], today: Date, terms = DEFAULT_TERMS): Receivable {
    const paidCents = payments.filter(p => p.invoice_id === inv.id).reduce((s, p) => s + cents(p.amount), 0);
    const own = reminders.filter(r => r.invoice_id === inv.id);
    const due = dueDay(inv, terms);
    // Stornierte Rechnungen, Stornobelege und Entwürfe sind keine Forderungen.
    const claim = inv.status !== 'draft' && inv.status !== 'canceled' && !inv.cancels_invoice_id;
    const openCents = claim ? Math.max(0, cents(inv.total_gross) - paidCents) : 0;
    const deadline = own.reduce((latest, r) => (r.due_on.slice(0, 10) > latest ? r.due_on.slice(0, 10) : latest), due);
    const daysLate = openCents > 0
        ? Math.max(0, Math.round((parseIsoLocal(isoLocal(today)).getTime() - parseIsoLocal(deadline).getTime()) / 86400000))
        : 0;
    const level = own.reduce((max, r) => Math.max(max, r.level), 0) + 1;

    const state: PaymentState = inv.status === 'draft' ? 'draft'
        : inv.cancels_invoice_id ? 'reversal'
            : inv.status === 'canceled' ? 'canceled'
                : openCents === 0 ? 'paid'
                    : daysLate > 0 ? 'overdue'
                        : paidCents > 0 ? 'partial'
                            : inv.status === 'final' && !own.length ? 'unsent' : 'open';

    return { state, due: deadline, paid: paidCents / 100, open: openCents / 100, daysLate, nextLevel: level <= MAX_REMINDER_LEVEL ? level as 1 | 2 | 3 : null };
}

/** Liest „1.234,50“, „1234.5“ und „1234,5“. Ungültiges ergibt null. */
export function parseAmount(input: string): number | null {
    const raw = input.replace(/[\s€']/g, '');
    const comma = raw.lastIndexOf(','), dot = raw.lastIndexOf('.');
    const decimal = comma > dot ? ',' : dot > comma && !/^-?\d{1,3}(\.\d{3})+$/.test(raw) ? '.' : '';
    const normalized = decimal === ',' ? raw.replace(/\./g, '').replace(',', '.') : decimal === '.' ? raw.replace(/,/g, '') : raw.replace(/[.,]/g, '');
    return /^-?\d+(\.\d{1,2})?$/.test(normalized) ? Number(normalized) : null;
}

// ─── Mahnschreiben ───────────────────────────────────────────────────────────
// Wie Angebot und Rechnung sind Mahnungen ein deutsches Dokument, unabhängig von der Sprache der Oberfläche.
export const REMINDER_TITLE: Record<number, string> = { 1: 'Zahlungserinnerung', 2: 'Mahnung', 3: 'Letzte Mahnung' };

export function reminderText(level: number, v: { greeting: string; number: string; date: string; amount: string; deadline: string; sender?: string | null }): string {
    const body = level === 1
        ? `sicher ist es Ihrer Aufmerksamkeit entgangen, dass unsere Rechnung ${v.number} vom ${v.date} noch offen ist. Wir bitten Sie, den Betrag von ${v.amount} bis ${v.deadline} zu überweisen.`
        : level === 2
            ? `unsere Rechnung ${v.number} vom ${v.date} ist trotz unserer Erinnerung noch nicht beglichen. Bitte überweisen Sie den offenen Betrag von ${v.amount} bis spätestens ${v.deadline}.`
            : `auf unsere bisherigen Schreiben zur Rechnung ${v.number} vom ${v.date} haben wir keinen Zahlungseingang feststellen können. Wir fordern Sie letztmalig auf, den offenen Betrag von ${v.amount} bis ${v.deadline} zu überweisen. Danach behalten wir uns weitere Schritte vor.`;
    const end = level === 3 ? '' : '\n\nSollten Sie inzwischen bezahlt haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.';
    return `${v.greeting}\n\n${body}${end}\n\nMit freundlichen Grüßen${v.sender ? `\n${v.sender}` : ''}`;
}
