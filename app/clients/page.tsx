'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Plus, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import ClientModal from '../components/Modals/ClientModal';
import ClientLogo from '../components/UI/ClientLogo';
import { usePageTitle } from '../hooks/usePageTitle';

const CLOSED = ['Erledigt', 'Abgebrochen'];
const COLS = 'grid grid-cols-[minmax(0,1fr)_110px] md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_130px_130px] gap-4 items-center px-7';

export default function ClientsPage() {
    const { t } = useTranslation();
    usePageTitle(t('clients.title'));
    const { clients, projects, setClients, activeOrganizationId, loading } = useApp();
    const [query, setQuery] = useState('');
    const [creating, setCreating] = useState(false);

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return clients
            .filter(c => !q || `${c.name} ${c.full_name ?? ''}`.toLowerCase().includes(q))
            .map(c => {
                const own = projects.filter(p => p.client_id === c.id && !CLOSED.includes(p.status));
                return { client: c, active: own.length, tasks: own.reduce((s, p) => s + (p.todos ?? []).filter(x => !x.is_done).length, 0) };
            });
    }, [clients, projects, query]);

    const create = async (form: any) => {
        const { data, error } = await supabase.from('clients').insert([{ ...form, organization_id: activeOrganizationId }]).select().single();
        if (error) { toast.error(t('clients.saveError')); return; }
        // Das Live-Update kann schneller gewesen sein → nicht doppelt einfügen.
        setClients([...clients.filter(c => c.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)));
        setCreating(false);
    };

    return (
        <div className="page">
            <header className="page-head">
                <h1 className="ds-display">{t('clients.title')}</h1>
                <div className="flex items-center gap-2">
                    <label className="relative">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('clients.search')} aria-label={t('clients.search')} className="input-field h-10 pl-9 w-60 bg-surface" />
                    </label>
                    <button onClick={() => setCreating(true)} className="btn-create"><Plus size={15} /> {t('clients.new')}</button>
                </div>
            </header>

            <div className="card">
                <div className={`${COLS} h-12 text-[11px] font-semibold uppercase text-text-muted`} style={{ borderBottom: '1px solid var(--border-default)' }}>
                    <span>{t('clients.client')}</span>
                    <span className="hidden md:block">{t('clients.contact')}</span>
                    <span className="text-right">{t('clients.activeProjects')}</span>
                    <span className="hidden md:block text-right">{t('clients.openTasks')}</span>
                </div>
                {rows.map(({ client, active, tasks }) => (
                    <Link key={client.id} href={`/clients/${client.id}`} className={`${COLS} ds-table-row min-h-[64px] py-2`}>
                        <span className="flex items-center gap-3 min-w-0">
                            <ClientLogo src={client.logo_url} name={client.name} size={36} rounded="rounded-[10px]" />
                            <span className="min-w-0">
                                <span className="block text-[14px] font-medium truncate text-text-primary">{client.name}</span>
                                {client.full_name && client.full_name !== client.name && <span className="block text-[12px] truncate text-text-muted">{client.full_name}</span>}
                            </span>
                        </span>
                        <span className="hidden md:block text-[13px] truncate text-text-muted">{client.general_email || client.general_phone || '–'}</span>
                        <span className="text-right text-[13px] tabular-nums text-text-primary">{active || '–'}</span>
                        <span className="hidden md:block text-right text-[13px] tabular-nums text-text-primary">{tasks || '–'}</span>
                    </Link>
                ))}
                {!rows.length && !loading && (
                    <div className="empty-state"><div className="empty-state-title">{t(query ? 'clients.noResults' : 'clients.empty')}</div></div>
                )}
            </div>

            <ClientModal isOpen={creating} client={null} onClose={() => setCreating(false)} onSave={create} />
        </div>
    );
}
