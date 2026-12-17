'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCreateShortcut } from '../hooks/useCreateShortcut';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import ClientModal from '../components/Modals/ClientModal';
import ClientLogo from '../components/UI/ClientLogo';
import ViewSwitcher from '../components/UI/ViewSwitcher';
import { useApp } from '../context/AppContext';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { supabase } from '../supabaseClient';
import { CLOSED_STATUS } from '../utils';
import { cityOf } from '../utils/clients';

/** Liste links, gewählter Kunde rechts. Auf schmalen Schirmen nacheinander. */
export default function ClientsLayout({ children }: { children: React.ReactNode }) {
    const { t } = useTranslation();
    const router = useRouter();
    const selected = usePathname()?.split('/')[2];
    const { clients, projects, setClients, activeOrganizationId, loading } = useApp();
    const [query, setQuery] = useState('');
    const [scope, setScope] = useLocalStorage<'all' | 'active'>('clients:scope', 'all');
    const [creating, setCreating] = useState(false);

    useCreateShortcut(() => { setCreating(true); });
    const active = useMemo(() => {
        const m = new Map<string, number>();
        projects.forEach(p => { if (!CLOSED_STATUS.includes(p.status)) m.set(p.client_id, (m.get(p.client_id) ?? 0) + 1); });
        return m;
    }, [projects]);
    const q = query.trim().toLowerCase();
    // Die Suche findet immer alle, auch Kunden ohne laufendes Projekt.
    const rows = clients.filter(c => (q ? `${c.name} ${c.full_name ?? ''} ${cityOf(c.address)}`.toLowerCase().includes(q) : scope === 'all' || active.has(c.id)));

    const create = async (form: any) => {
        const { data, error } = await supabase.from('clients').insert([{ ...form, organization_id: activeOrganizationId }]).select().single();
        if (error) throw error;
        // Das Live-Update kann schneller gewesen sein → nicht doppelt einfügen.
        setClients([...clients.filter(c => c.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)));
        router.push(`/clients/${data.id}`);
    };

    return (
        <div className="page">
            <header className={`page-head ${selected ? 'hidden lg:flex' : ''}`}>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <h1 className="ds-display">{t('clients.title')}</h1>
                    <ViewSwitcher value={scope} onChange={setScope} options={[{ value: 'all' as const, label: t('clients.all') }, { value: 'active' as const, label: t('clients.active') }]} />
                </div>
                <button type="button" onClick={() => setCreating(true)} className="btn-dark">{t('clients.new')}</button>
            </header>

            <div className="grid lg:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
                <aside className={`card p-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] flex-col ${selected ? 'hidden lg:flex' : 'flex'}`}>
                    <label className="relative block">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('clients.search')} aria-label={t('clients.search')} className="input-field !pl-10" />
                    </label>
                    <nav className="mt-3 space-y-0.5 overflow-y-auto custom-scrollbar" aria-label={t('clients.title')}>
                        {rows.map(c => (
                            <Link key={c.id} href={`/clients/${c.id}`} scroll={false} aria-current={selected === c.id ? 'page' : undefined} className={`flex items-center gap-3 px-3 py-2.5 rounded-sm transition-colors ${selected === c.id ? 'bg-hover' : 'hover:bg-hover'}`}>
                                <ClientLogo src={c.logo_url} name={c.name} size={36} rounded="rounded-[10px]" />
                                <span className="min-w-0">
                                    <span className="block truncate text-[14px] font-medium text-text-primary">{c.name}</span>
                                    <span className="block truncate text-[12px] text-text-muted">{cityOf(c.address) || (active.has(c.id) && t('clients.projectCount', { count: active.get(c.id) }))}</span>
                                </span>
                            </Link>
                        ))}
                        {!rows.length && !loading && <p className="px-3 py-6 text-[13px] text-text-muted">{t(clients.length ? 'clients.noResults' : 'clients.empty')}</p>}
                    </nav>
                </aside>
                <div className={`min-w-0 ${selected ? '' : 'hidden lg:block'}`}>{children}</div>
            </div>

            <ClientModal isOpen={creating} client={null} onClose={() => setCreating(false)} onSave={create} />
        </div>
    );
}
