import { ClientLog, Project, ProjectInvoice, ProjectLink, TimeEntry } from '../types';

/** Ort aus der Anschrift: der Text nach der Postleitzahl. */
export function cityOf(address?: string | null): string {
    const m = (address ?? '').match(/(?:^|[\s,;-])\d{4,5}\s+([^\n,;]+)/);
    return m ? m[1].trim() : '';
}

/** Adresse einer Webseite. Nur http(s), damit nichts Ausführbares im Link landet. */
export function webUrl(value?: string | null): string | null {
    const v = (value ?? '').trim();
    if (!v) return null;
    if (/^https?:\/\//i.test(v)) return v;
    return /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^/]+:\d+/.test(v) ? null : `https://${v}`;
}

export type ClientInvoice = Pick<ProjectInvoice, 'id' | 'project_id' | 'invoice_number' | 'invoice_date' | 'total_net' | 'total_gross' | 'status' | 'created_at'>;
export type ClientFile = ProjectLink & { project: Project };

/** Ausgestellte Rechnungen. Stornobelege sind negativ und gleichen das Original aus. */
export const revenueNet = (invoices: ClientInvoice[]) =>
    invoices.filter(i => i.status !== 'draft').reduce((s, i) => s + (Number(i.total_net) || 0), 0);

export type ClientHistoryItem =
    | { kind: 'log'; id: string; date: string; log: ClientLog }
    | { kind: 'project'; id: string; date: string; project: Project }
    | { kind: 'invoice'; id: string; date: string; invoice: ClientInvoice; project?: Project };

/** Verlauf: Einträge, angelegte Projekte und ausgestellte Rechnungen, Neuestes zuerst. */
export function clientHistory(logs: ClientLog[], projects: Project[], invoices: ClientInvoice[]): ClientHistoryItem[] {
    const items: ClientHistoryItem[] = [
        ...logs.map(log => ({ kind: 'log' as const, id: log.id, date: log.created_at, log })),
        ...projects.filter(p => p.created_at).map(project => ({ kind: 'project' as const, id: project.id, date: project.created_at, project })),
        ...invoices.filter(i => i.status !== 'draft').map(invoice => ({
            kind: 'invoice' as const, id: invoice.id, date: invoice.created_at || invoice.invoice_date, invoice, project: projects.find(p => p.id === invoice.project_id),
        })),
    ];
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/** Gebuchte Stunden je Person, meiste zuerst. */
export function hoursByPerson(entries: Pick<TimeEntry, 'employee_id' | 'hours'>[]): { id: string; hours: number }[] {
    const sum = new Map<string, number>();
    entries.forEach(e => { if (e.employee_id) sum.set(e.employee_id, (sum.get(e.employee_id) ?? 0) + (Number(e.hours) || 0)); });
    return Array.from(sum, ([id, hours]) => ({ id, hours })).sort((a, b) => b.hours - a.hours);
}
