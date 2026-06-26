'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../supabaseClient';
import { useApp } from '../context/AppContext';
import { ProjectInvoice } from '../types';
import { usePageTitle } from '../hooks/usePageTitle';
import { spaLinkClick } from '../lib/navlink';
import { BookText, Search, Download, ArrowRight, Lock, RotateCcw, FileText } from 'lucide-react';
import { toast } from 'sonner';

type Row = ProjectInvoice & { projects?: { title?: string; job_number?: string; client_id?: string } };

const STATUS_META: Record<string, { label: string; pill: string }> = {
    final:    { label: 'Festgeschrieben', pill: 'bg-info-subtle text-info-text' },
    sent:     { label: 'Gesendet',         pill: 'bg-success-subtle text-success-text' },
    canceled: { label: 'Storniert',        pill: 'bg-danger-subtle text-danger-text' },
};

function fmtEUR(n: number) {
    return new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' }).format(n || 0);
}

export default function RechnungsausgangPage() {
    usePageTitle('Rechnungsausgang');
    const router = useRouter();
    const { session, clients } = useApp();

    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'final' | 'sent' | 'canceled'>('all');

    useEffect(() => {
        if (!session) return;
        (async () => {
            setLoading(true);
            const { data } = await supabase
                .from('project_invoices')
                .select('*, projects(title, job_number, client_id)')
                .neq('status', 'draft')
                .order('finalized_at', { ascending: false, nullsFirst: false });
            setRows((data as Row[]) || []);
            setLoading(false);
        })();
    }, [session]);

    const clientName = (r: Row) => clients.find(c => c.id === r.projects?.client_id)?.name || '—';

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return rows.filter(r => {
            if (statusFilter !== 'all' && r.status !== statusFilter) return false;
            if (!q) return true;
            const hay = `${r.sequential_number || r.invoice_number} ${r.projects?.title || ''} ${r.projects?.job_number || ''} ${clientName(r)}`.toLowerCase();
            return hay.includes(q);
        });
    }, [rows, search, statusFilter, clients]);

    // Summe netto über Storni hinweg (canceled-Originale + negative Storni netten sich)
    const totalGross = useMemo(() => filtered.reduce((s, r) => s + (Number(r.total_gross) || 0), 0), [filtered]);

    const openPdf = async (r: Row) => {
        if (!r.pdf_url) { toast.error('Kein archiviertes PDF vorhanden.'); return; }
        const { data, error } = await supabase.storage.from('invoices').createSignedUrl(r.pdf_url, 3600);
        if (error || !data?.signedUrl) { toast.error('PDF konnte nicht geöffnet werden.'); return; }
        window.open(data.signedUrl, '_blank');
    };

    const STATUS_TABS: { id: typeof statusFilter; label: string }[] = [
        { id: 'all', label: 'Alle' },
        { id: 'final', label: 'Festgeschrieben' },
        { id: 'sent', label: 'Gesendet' },
        { id: 'canceled', label: 'Storniert' },
    ];

    return (
        <div className="min-h-screen p-6 lg:p-10 max-w-6xl mx-auto animate-in fade-in duration-300">
            {/* Header */}
            <div className="flex items-start gap-3 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-accent-subtle flex items-center justify-center text-accent shrink-0">
                    <BookText size={22} />
                </div>
                <div>
                    <h1 className="ds-display">Rechnungsausgang</h1>
                    <p className="ds-callout mt-1">Alle ausgestellten Rechnungen (festgeschrieben, gesendet, storniert) — fortlaufend & unveränderbar.</p>
                </div>
            </div>

            {/* Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                <div className="card"><div className="card-body">
                    <div className="ds-caption text-text-placeholder mb-1">Rechnungen</div>
                    <div className="ds-display">{filtered.length}</div>
                </div></div>
                <div className="card"><div className="card-body">
                    <div className="ds-caption text-text-placeholder mb-1">Summe (brutto)</div>
                    <div className="ds-display">{fmtEUR(totalGross)}</div>
                </div></div>
                <div className="card hidden sm:block"><div className="card-body">
                    <div className="ds-caption text-text-placeholder mb-1">Storniert</div>
                    <div className="ds-display">{rows.filter(r => r.status === 'canceled').length}</div>
                </div></div>
            </div>

            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
                <div className="relative flex-1">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-placeholder pointer-events-none" />
                    <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Suche: Nummer, Kunde, Projekt…"
                        className="input-field !pl-9"
                    />
                </div>
                <div className="segmented-control shrink-0">
                    {STATUS_TABS.map(t => (
                        <button
                            key={t.id}
                            onClick={() => setStatusFilter(t.id)}
                            className={`segmented-control-item ${statusFilter === t.id ? 'active' : ''}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* List */}
            <div className="card">
                {loading ? (
                    <div className="card-body text-center py-16 text-text-placeholder text-sm">Lade Rechnungen…</div>
                ) : filtered.length === 0 ? (
                    <div className="card-body flex flex-col items-center py-16 text-center">
                        <div className="w-12 h-12 rounded-2xl bg-subtle border border-default flex items-center justify-center mb-3">
                            <FileText size={20} className="text-text-placeholder" />
                        </div>
                        <p className="text-sm font-semibold text-text-primary mb-1">Keine ausgestellten Rechnungen</p>
                        <p className="text-xs text-text-muted">{search || statusFilter !== 'all' ? 'Keine Treffer für die aktuellen Filter.' : 'Schreibe im Projekt eine Rechnung fest, dann erscheint sie hier.'}</p>
                    </div>
                ) : (
                    <div className="divide-y divide-default">
                        {filtered.map(r => {
                            const meta = STATUS_META[r.status] || STATUS_META.final;
                            const isStorno = !!r.cancels_invoice_id;
                            const num = r.sequential_number || r.invoice_number;
                            return (
                                <div key={r.id} className="flex items-center gap-4 px-5 py-4 hover:bg-hover transition-colors group">
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.pill}`}>
                                        {isStorno ? <RotateCcw size={15} /> : <Lock size={15} />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                                            <span className="font-bold text-sm text-text-primary">{num}</span>
                                            <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${meta.pill}`}>{meta.label}</span>
                                            {isStorno && <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-danger-subtle text-danger-text">Storno</span>}
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-text-muted font-medium min-w-0">
                                            <span className="truncate">{clientName(r)}</span>
                                            <span className="text-text-placeholder">·</span>
                                            <a
                                                href={`/projekte/${r.project_id}`}
                                                onClick={(e) => spaLinkClick(e, () => router.push(`/projekte/${r.project_id}`))}
                                                className="truncate hover:text-accent transition-colors"
                                            >{r.projects?.title || 'Projekt'}</a>
                                            <span className="text-text-placeholder">·</span>
                                            <span className="shrink-0">{new Date(r.finalized_at || r.invoice_date).toLocaleDateString('de-DE')}</span>
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-sm font-black text-text-primary tabular-nums">{fmtEUR(Number(r.total_gross) || 0)}</div>
                                        <div className="text-[9px] text-text-muted uppercase tracking-widest font-bold">Brutto</div>
                                    </div>
                                    {r.pdf_url ? (
                                        <button onClick={() => openPdf(r)} className="p-2 text-text-muted hover:text-accent hover:bg-accent/10 rounded-lg transition-colors shrink-0" title="Archiviertes PDF öffnen">
                                            <Download size={16} />
                                        </button>
                                    ) : (
                                        <span className="w-9 shrink-0" />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
