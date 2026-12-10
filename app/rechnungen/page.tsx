'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../supabaseClient';
import { useApp } from '../context/AppContext';
import { ProjectInvoice } from '../types';
import { usePageTitle } from '../hooks/usePageTitle';
import { spaLinkClick } from '../lib/navlink';
import ClientLogo from '../components/UI/ClientLogo';

type Row = ProjectInvoice & { projects?: { title?: string; job_number?: string; client_id?: string } };
type Status = 'final' | 'sent' | 'canceled';
type Filter = 'all' | Status;

const FILTERS: Filter[] = ['all', 'final', 'sent', 'canceled'];
const BADGE: Record<Status, string> = { final: 'badge-info', sent: 'badge-success', canceled: 'badge-default' };
const HEAD = 'h-[52px] px-3 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';

const fmtEUR = (n: number) => new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' }).format(n || 0);

export default function RechnungsausgangPage() {
    const { t, i18n } = useTranslation();
    usePageTitle(t('nav.invoicesRegister'));
    const router = useRouter();
    const { session, clients } = useApp();

    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<Filter>('all');

    useEffect(() => {
        if (!session) return;
        (async () => {
            setLoading(true);
            const { data, error } = await supabase
                .from('project_invoices')
                .select('*, projects(title, job_number, client_id)')
                .neq('status', 'draft')
                .order('finalized_at', { ascending: false, nullsFirst: false });
            if (error) toast.error(t('invoices.loadError'));
            setRows((data as Row[]) || []);
            setLoading(false);
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session]);

    const searched = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter(r => {
            const client = clients.find(c => c.id === r.projects?.client_id)?.name || '';
            return `${r.sequential_number || r.invoice_number} ${r.projects?.title || ''} ${r.projects?.job_number || ''} ${client}`.toLowerCase().includes(q);
        });
    }, [rows, search, clients]);
    const filtered = filter === 'all' ? searched : searched.filter(r => r.status === filter);

    // Stornobelege sind negativ und gleichen das stornierte Original aus.
    const total = filtered.reduce((s, r) => s + (Number(r.total_gross) || 0), 0);

    const openPdf = async (r: Row) => {
        if (!r.pdf_url) return;
        const { data, error } = await supabase.storage.from('invoices').createSignedUrl(r.pdf_url, 3600);
        if (error || !data?.signedUrl) { toast.error(t('invoices.pdfError')); return; }
        window.open(data.signedUrl, '_blank');
    };

    return (
        <div className="page">
            <div className="page-head">
                <h1 className="ds-display">{t('nav.invoicesRegister')}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-5">
                {FILTERS.map(f => (
                    <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`filter-pill ${filter === f ? 'active' : ''}`}>
                        {t(`invoices.filter.${f}`)}
                        {!loading && <span className="tabular-nums opacity-60">{f === 'all' ? searched.length : searched.filter(r => r.status === f).length}</span>}
                    </button>
                ))}
                <div className="relative w-full sm:w-64 sm:ml-auto">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-placeholder pointer-events-none" />
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('invoices.search')} aria-label={t('invoices.search')} className="input-field !pl-9" />
                </div>
            </div>

            {loading ? (
                <div className="card empty-state"><div className="empty-state-subtitle !mb-0">{t('common.loading')}</div></div>
            ) : !filtered.length ? (
                <div className="card empty-state">
                    <div className="empty-state-title">{t(rows.length ? 'invoices.noMatch' : 'invoices.empty')}</div>
                    {!rows.length && <div className="empty-state-subtitle !mb-0">{t('invoices.emptyHint')}</div>}
                </div>
            ) : (
                <div className="card overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-[13px]">
                        <thead>
                            <tr className="border-b border-default">
                                <th className={`${HEAD} pl-7`}>{t('invoices.number')}</th>
                                <th className={HEAD}>{t('invoices.clientProject')}</th>
                                <th className={HEAD}>{t('invoices.date')}</th>
                                <th className={HEAD}>{t('invoices.status')}</th>
                                <th className={`${HEAD} text-right`}>{t('invoices.gross')}</th>
                                <th className="w-14" />
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map(r => {
                                const client = clients.find(c => c.id === r.projects?.client_id);
                                const href = `/projekte/${r.project_id}?tab=rechnung`;
                                const open = () => router.push(href);
                                return (
                                    <tr key={r.id} onClick={open} className="ds-table-row group h-14">
                                        <td className="pl-7 pr-3 whitespace-nowrap font-semibold tabular-nums text-text-primary">{r.sequential_number || r.invoice_number}</td>
                                        <td className="px-3 max-w-[380px]">
                                            <div className="flex items-center gap-3">
                                                <ClientLogo cover src={client?.logo_url} name={client?.name} size={32} rounded="rounded-sm" />
                                                <div className="min-w-0">
                                                    <a href={href} onClick={e => spaLinkClick(e, open, { stopPropagation: true })} className="block truncate text-[14px] font-semibold text-text-primary">{r.projects?.title || '–'}</a>
                                                    <span className="block truncate text-[12px] text-text-muted">{client?.name ?? '–'}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-3 whitespace-nowrap tabular-nums text-text-secondary">
                                            {new Date(r.finalized_at || r.invoice_date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                        </td>
                                        <td className="px-3">
                                            {r.cancels_invoice_id
                                                ? <span className="badge badge-default">{t('invoices.reversal')}</span>
                                                : <span className={`badge ${BADGE[r.status as Status] ?? 'badge-default'}`}>{t(`invoices.state.${r.status}`)}</span>}
                                        </td>
                                        <td className="px-3 text-right whitespace-nowrap tabular-nums text-[14px] font-semibold text-text-primary">{fmtEUR(Number(r.total_gross) || 0)}</td>
                                        <td className="pr-4 text-right">
                                            {r.pdf_url && (
                                                <button type="button" onClick={e => { e.stopPropagation(); openPdf(r); }} title={t('invoices.openPdf')} aria-label={t('invoices.openPdf')} className="side-icon-btn !w-8 !h-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:!bg-surface">
                                                    <Download size={15} />
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr className="h-14 bg-subtle border-t border-default">
                                <td colSpan={4} className="pl-7 text-text-muted">{t('invoices.sum')}</td>
                                <td className="px-3 text-right whitespace-nowrap tabular-nums text-[14px] font-semibold text-text-primary">{fmtEUR(total)}</td>
                                <td />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}
