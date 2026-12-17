'use client';
import { LoadingRows } from '../components/UI/Skeleton';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { BellRing, Check, Download, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../supabaseClient';
import { useApp } from '../context/AppContext';
import { ProjectInvoice } from '../types';
import { useInvoiceFollowups } from '../hooks/useInvoiceFollowups';
import { usePageTitle } from '../hooks/usePageTitle';
import { isoLocal, parseIsoLocal } from '../utils/date';
import { registerCsv } from '../utils/registerCsv';
import { fetchAll } from '../utils/fetchAll';
import { Receivable, invoiceDay, receivable } from '../utils/receivables';
import InvoicePanel, { InvoiceAction, openInvoicePdf } from '../components/Invoices/InvoicePanel';
import PaymentPill from '../components/Invoices/PaymentPill';
import { eur } from '../components/Projects/documentTabShared';
import ClientLogo from '../components/UI/ClientLogo';

type Row = ProjectInvoice & { projects?: { title?: string; job_number?: string; client_id?: string } };
type Filter = 'open' | 'overdue' | 'paid' | 'canceled' | 'all';

const FILTERS: Filter[] = ['open', 'overdue', 'paid', 'canceled', 'all'];
const HEAD = 'h-[52px] px-3 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';

const matches = (v: Receivable, f: Filter) =>
    f === 'all' ? true
        : f === 'open' ? v.open > 0
            : f === 'canceled' ? v.state === 'canceled' || v.state === 'reversal'
                : v.state === f;

export default function RechnungsausgangPage() {
    const { activeOrganizationId } = useApp();
    return <Register key={activeOrganizationId} />;
}

function Register() {
    const { t, i18n } = useTranslation();
    usePageTitle(t('nav.invoicesRegister'));
    const router = useRouter();
    const { clients, activeOrganizationId, agencySettings } = useApp();
    const { payments, reminders, ready, refresh, failed } = useInvoiceFollowups(activeOrganizationId);

    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [selectedFilter, setFilter] = useState<Filter>('open');
    const filter = !ready && selectedFilter !== 'canceled' ? 'all' : selectedFilter;
    const [panel, setPanel] = useState<{ id: string; start?: InvoiceAction } | null>(null);
    const [selected, setSelected] = useState<string[]>([]);
    const [paidOn, setPaidOn] = useState(isoLocal(new Date()));
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        if (!activeOrganizationId) return;
        try {
            const data = await fetchAll<Row>('project_invoices', '*, projects(title, job_number, client_id)', 'organization_id', activeOrganizationId);
            setRows(data.filter(r => r.status !== 'draft').sort((a, b) => (b.finalized_at || b.created_at).localeCompare(a.finalized_at || a.created_at)));
        } catch (e: any) {
            console.error('[Buchhaltung]', e.message);
            toast.error(t('invoices.loadError'));
        }
        setLoading(false);
    }, [activeOrganizationId, t]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => { setSelected([]); }, [filter, search]);
    const reload = () => { load(); refresh(); };

    const terms = agencySettings?.payment_terms_days;
    const values = useMemo(() => {
        const today = new Date();
        return new Map(rows.map(r => {
            const value = receivable(r, payments, reminders, today, terms);
            // Ohne geladene Zahlungen wäre jede alte Rechnung fälschlich überfällig.
            return [r.id, ready || value.state !== 'overdue' ? value : { ...value, state: 'open' as const, daysLate: 0 }];
        }));
    }, [rows, payments, reminders, ready, terms]);
    const of = (r: Row) => values.get(r.id)!;

    const searched = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter(r => {
            const client = clients.find(c => c.id === r.projects?.client_id)?.name || '';
            return `${r.sequential_number || r.invoice_number} ${r.projects?.title || ''} ${r.projects?.job_number || ''} ${client}`.toLowerCase().includes(q);
        });
    }, [rows, search, clients]);
    const filtered = searched.filter(r => matches(of(r), filter));
    if (filter === 'overdue') filtered.sort((a, b) => of(b).daysLate - of(a).daysLate);

    // Stornobelege sind negativ und gleichen das stornierte Original aus.
    const total = filtered.reduce((s, r) => s + (Number(r.total_gross) || 0), 0);
    const totalOpen = filtered.reduce((s, r) => s + of(r).open, 0);
    const selectable = ready ? filtered.filter(r => of(r).open > 0) : [];
    const picked = selectable.filter(r => selected.includes(r.id));

    const downloadRegister = () => {
        if (!ready || !filtered.length) return;
        const csv = registerCsv([
            [t('invoices.number'), t('workflows.client'), t('workflows.project'), t('invoices.date'), t('invoices.status'),
                t('receivables.due'), t('invoices.gross'), t('workflows.paid'), t('receivables.openAmount')],
            ...filtered.map(row => [
                String(row.sequential_number || row.invoice_number || ''), clientOf(row)?.name ?? '', row.projects?.title ?? '',
                isoLocal(invoiceDay(row)), of(row).state === 'overdue' ? t('receivables.late', { count: of(row).daysLate }) : t('receivables.state.' + of(row).state), of(row).due, Number(row.total_gross) || 0, of(row).paid, of(row).open,
            ]),
        ]);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Vela-' + filter + '-' + isoLocal(new Date()) + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const payPicked = async () => {
        if (busy || !ready || !picked.length) return;
        if (!paidOn || paidOn > isoLocal(new Date())) { toast.error(t('receivables.dateError')); return; }
        setBusy(true);
        const { error } = await supabase.from('invoice_payments').insert(picked.map(r => ({
            organization_id: r.organization_id, invoice_id: r.id, amount: of(r).open, paid_on: paidOn,
        })));
        setBusy(false);
        if (error) { console.error('[Zahlung]', error.message); toast.error(t('receivables.saveError')); return; }
        toast.success(t('receivables.paidMany', { count: picked.length }));
        setSelected([]);
        refresh();
    };

    const date = (d: Date) => d.toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' });
    const opened = panel && rows.find(r => r.id === panel.id);
    const clientOf = (r: Row) => clients.find(c => c.id === r.projects?.client_id) ?? null;

    return (
        <div className="page">
            <div className="page-head">
                <h1 className="ds-display">{t('nav.invoicesRegister')}</h1>
                <button className="btn-secondary" disabled={!ready || loading || !filtered.length} onClick={downloadRegister}>
                    <Download size={15} />{t('workflows.export')}
                </button>
            </div>
            {failed && <div role="alert" className="card mb-4 p-4 text-sm flex flex-wrap items-center gap-3">
                {t('workflows.unavailable')}
                <button className="btn-secondary" onClick={refresh}>{t('workflows.retry')}</button>
            </div>}

            <div className="flex flex-wrap items-center gap-2 mb-5">
                {FILTERS.map(f => (
                    <button key={f} type="button" disabled={!ready && f !== 'all' && f !== 'canceled'} onClick={() => setFilter(f)} aria-pressed={filter === f} className={`filter-pill ${filter === f ? 'active' : ''}`}>
                        {t(`invoices.filter.${f}`)}
                        {!loading && ready && <span className="tabular-nums opacity-60">{searched.filter(r => matches(of(r), f)).length}</span>}
                    </button>
                ))}
                <div className="relative w-full sm:w-64 sm:ml-auto">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-placeholder pointer-events-none" />
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('invoices.search')} aria-label={t('invoices.search')} className="input-field !pl-9" />
                </div>
            </div>

            {picked.length > 0 && (
                <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-7 py-3 mb-5 text-[13px]">
                    <span className="mr-auto text-text-primary"><span className="font-semibold">{t('receivables.selected', { count: picked.length })}</span> <span className="text-text-muted tabular-nums">{eur(picked.reduce((s, r) => s + of(r).open, 0))}</span></span>
                    <label className="flex items-center gap-2 text-text-muted">{t('receivables.receivedOn')}<input type="date" value={paidOn} max={isoLocal(new Date())} onChange={e => setPaidOn(e.target.value)} className="input-field !w-40" /></label>
                    <button type="button" onClick={payPicked} disabled={busy} className="btn-dark">{t('receivables.markPaid')}</button>
                    <button type="button" onClick={() => setSelected([])} className="side-icon-btn" title={t('common.cancel')} aria-label={t('common.cancel')}><X size={15} /></button>
                </div>
            )}

            {loading || (!ready && !failed) ? (
                <LoadingRows label={t('common.loading')} />
            ) : !filtered.length ? (
                <div className="card empty-state">
                    <div className="empty-state-title">{t(!rows.length ? 'invoices.empty' : search.trim() ? 'invoices.noMatch' : `invoices.none.${filter}`)}</div>
                    {!rows.length && <div className="empty-state-subtitle !mb-0">{t('invoices.emptyHint')}</div>}
                </div>
            ) : (
                <div className="card overflow-x-auto">
                    <table className="stack-table invoice-register w-full min-w-[920px] text-left text-[13px]">
                        <thead>
                            <tr className="border-b border-default">
                                <th className="w-12 pl-5">
                                    {selectable.length > 0 && (
                                        <input
                                            type="checkbox" aria-label={t('receivables.selectAll')} className="block w-4 h-4 mx-auto ![appearance:auto] accent-[var(--action)] cursor-pointer"
                                            checked={picked.length === selectable.length} ref={el => { if (el) el.indeterminate = picked.length > 0 && picked.length < selectable.length; }}
                                            onChange={e => setSelected(e.target.checked ? selectable.map(r => r.id) : [])}
                                        />
                                    )}
                                </th>
                                <th className={HEAD}>{t('invoices.number')}</th>
                                <th className={HEAD}>{t('invoices.clientProject')}</th>
                                <th className={HEAD}>{t('invoices.date')}</th>
                                <th className={HEAD}>{t('receivables.due')}</th>
                                <th className={HEAD}>{t('invoices.status')}</th>
                                <th className={`${HEAD} text-right`}>{t('invoices.gross')}</th>
                                <th className={`${HEAD} text-right`}>{t('receivables.openAmount')}</th>
                                <th className="w-[124px]" />
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map(r => {
                                const value = of(r);
                                const client = clientOf(r);
                                const number = r.sequential_number || r.invoice_number;
                                const action = (label: string, icon: React.ReactNode, onClick: () => void) => (
                                    <button type="button" onClick={onClick} title={label} aria-label={`${number}: ${label}`} className="side-icon-btn !w-8 !h-8 hover:!bg-surface">{icon}</button>
                                );
                                return (
                                    <tr key={r.id} onClick={() => setPanel({ id: r.id })} className="ds-table-row group h-14">
                                        <td className="pl-5 cursor-default" onClick={e => e.stopPropagation()}>
                                            {ready && value.open > 0 && (
                                                <input
                                                    type="checkbox" aria-label={t('receivables.select', { number })} checked={selected.includes(r.id)}
                                                    onChange={e => setSelected(s => (e.target.checked ? [...s, r.id] : s.filter(id => id !== r.id)))}
                                                    className="block w-4 h-4 mx-auto ![appearance:auto] accent-[var(--action)] cursor-pointer"
                                                />
                                            )}
                                        </td>
                                        <td className="px-3 whitespace-nowrap">
                                            <button type="button" onClick={e => { e.stopPropagation(); setPanel({ id: r.id }); }} className="font-semibold tabular-nums text-text-primary">{number}</button>
                                        </td>
                                        <td className="px-3 max-w-[320px]">
                                            <div className="flex items-center gap-3">
                                                <ClientLogo cover src={client?.logo_url} name={client?.name} size={32} rounded="rounded-sm" />
                                                <div className="min-w-0">
                                                    <span className="block truncate text-[14px] font-semibold text-text-primary">{r.projects?.title || '–'}</span>
                                                    <span className="block truncate text-[12px] text-text-muted">{client?.name ?? '–'}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td data-label={t('invoices.date')} className="px-3 whitespace-nowrap tabular-nums text-text-secondary">{date(invoiceDay(r))}</td>
                                        <td data-label={t('receivables.due')} className="px-3 whitespace-nowrap tabular-nums text-text-secondary">{ready && value.open > 0 ? date(parseIsoLocal(value.due)) : <span className="text-text-placeholder">–</span>}</td>
                                        <td className="px-3">{ready || value.state === 'canceled' || value.state === 'reversal' ? <PaymentPill value={value} /> : '–'}</td>
                                        <td data-label={t('invoices.gross')} className="px-3 text-right whitespace-nowrap tabular-nums text-text-secondary">{eur(Number(r.total_gross))}</td>
                                        <td data-label={t('receivables.openAmount')} className="px-3 text-right whitespace-nowrap tabular-nums text-[14px] font-semibold text-text-primary">{ready && value.open > 0 ? eur(value.open) : <span className="font-normal text-text-placeholder">–</span>}</td>
                                        <td className="pr-4 cursor-default" onClick={e => e.stopPropagation()}>
                                            <div className="flex justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                                                {ready && value.state === 'overdue' && value.nextLevel && action(t(`receivables.create.${value.nextLevel}`), <BellRing size={15} />, () => setPanel({ id: r.id, start: 'reminder' }))}
                                                {ready && value.open > 0 && action(t('receivables.addPayment'), <Check size={16} />, () => setPanel({ id: r.id, start: 'payment' }))}
                                                {r.pdf_url && action(t('invoices.openPdf'), <Download size={15} />, () => openInvoicePdf(r, t('invoices.pdfError')))}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr className="h-14 bg-subtle border-t border-default">
                                <td />
                                <td colSpan={5} className="px-3 text-text-muted">{t('invoices.sum')}</td>
                                <td data-label={t('invoices.gross')} className="px-3 text-right whitespace-nowrap tabular-nums text-text-secondary">{eur(total)}</td>
                                <td data-label={t('receivables.openAmount')} className="px-3 text-right whitespace-nowrap tabular-nums text-[14px] font-semibold text-text-primary">{ready ? eur(totalOpen) : '–'}</td>
                                <td />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}

            {opened && (
                <InvoicePanel
                    key={opened.id} invoice={opened} value={of(opened)} payments={payments} reminders={reminders} ready={ready} start={panel!.start}
                    client={clientOf(opened)} agency={agencySettings} subtitle={[clientOf(opened)?.name, opened.projects?.title].filter(Boolean).join(' · ')}
                    onOpenProject={() => router.push(`/projekte/${opened.project_id}?tab=rechnung`)} onChanged={reload} onClose={() => setPanel(null)}
                />
            )}
        </div>
    );
}
