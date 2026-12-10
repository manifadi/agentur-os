import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Clock, FileText, Plus, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { spaLinkClick } from '../lib/navlink';
import { supabase } from '../supabaseClient';
import ClientLogo from './UI/ClientLogo';

interface Hit { key: string; href: string; title: string; sub?: string; icon: React.ReactNode; muted?: boolean }

const MAX = 6;
const iconBox = (Icon: typeof Search) => <span className="w-8 h-8 shrink-0 rounded-sm bg-subtle flex items-center justify-center text-text-muted"><Icon size={15} /></span>;

/** Suche über Projekte, Kunden, Aufgaben und Protokolle. Öffnet mit ⌘K. */
export default function GlobalSearch() {
    const { t } = useTranslation();
    const router = useRouter();
    const { projects, clients, currentUser } = useApp();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [remote, setRemote] = useState<{ todos: any[]; logs: any[] }>({ todos: [], logs: [] });
    const [loading, setLoading] = useState(false);
    const [active, setActive] = useState(0);
    const list = useRef<HTMLDivElement>(null);
    const orgId = currentUser?.organization_id;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setOpen(v => !v); }
        };
        const onOpen = () => setOpen(true);
        document.addEventListener('keydown', onKey);
        window.addEventListener('agentur-os-open-search', onOpen);
        return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('agentur-os-open-search', onOpen); };
    }, []);

    useEffect(() => { if (!open) setQuery(''); }, [open]);
    useEffect(() => { setActive(0); }, [query]);

    // Aufgaben und Protokolle liegen nicht im Kontext, daher die Abfrage.
    useEffect(() => {
        setRemote({ todos: [], logs: [] });
        // Diese Zeichen haben in der Filter-Syntax der Abfrage eine eigene Bedeutung.
        const term = query.trim().replace(/[%,()"\\]/g, ' ').trim();
        if (!term || !orgId) { setLoading(false); return; }
        let stale = false;
        setLoading(true);
        const timer = setTimeout(async () => {
            const [logs, todos] = await Promise.all([
                supabase.from('project_logs').select('id, title, project_id, projects(title)').eq('organization_id', orgId).or(`title.ilike.%${term}%,content.ilike.%${term}%`).limit(MAX),
                supabase.from('todos').select('id, title, is_done, project_id, projects(title)').eq('organization_id', orgId).ilike('title', `%${term}%`).limit(MAX),
            ]);
            if (stale) return;
            setRemote({ todos: todos.data ?? [], logs: logs.data ?? [] });
            setLoading(false);
        }, 300);
        return () => { stale = true; clearTimeout(timer); };
    }, [query, orgId]);

    const groups = useMemo<{ label?: string; hits: Hit[] }[]>(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [{ hits: [
            { key: 'new', href: '/uebersicht?action=create', title: t('search.newProject'), icon: iconBox(Plus) },
            { key: 'time', href: '/zeiterfassung', title: t('search.bookTime'), icon: iconBox(Clock) },
            { key: 'tasks', href: '/aufgaben', title: t('search.myTasks'), icon: iconBox(CheckSquare) },
        ] }];
        const foundClients = clients.filter(c => c.name.toLowerCase().includes(q));
        const clientIds = new Set(foundClients.map(c => c.id));
        const hit = (p: typeof projects[number]) => p.title.toLowerCase().includes(q) || !!p.job_number?.toLowerCase().includes(q);
        const foundProjects = [...projects.filter(hit), ...projects.filter(p => !hit(p) && clientIds.has(p.client_id))];
        return [
            { label: t('nav.clients'), hits: foundClients.slice(0, MAX).map(c => ({ key: c.id, href: `/clients/${c.id}`, title: c.name, icon: <ClientLogo src={c.logo_url} name={c.name} size={32} /> })) },
            { label: t('projects.title'), hits: foundProjects.slice(0, MAX).map(p => {
                const client = clients.find(c => c.id === p.client_id);
                return { key: p.id, href: `/projekte/${p.id}`, title: p.title, sub: [client?.name, p.job_number].filter(Boolean).join(' · '), icon: <ClientLogo src={client?.logo_url} name={client?.name} size={32} /> };
            }) },
            { label: t('tasks.title'), hits: remote.todos.map(x => ({ key: x.id, href: x.project_id ? `/projekte/${x.project_id}?highlight_task_id=${x.id}` : `/aufgaben?task_id=${x.id}`, title: x.title, sub: x.project_id ? x.projects?.title : t('tasks.private'), icon: iconBox(CheckSquare), muted: x.is_done })) },
            { label: t('project.tab.protokolle'), hits: remote.logs.map(x => ({ key: x.id, href: `/projekte/${x.project_id}`, title: x.title, sub: x.projects?.title, icon: iconBox(FileText) })) },
        ].filter(g => g.hits.length);
    }, [query, clients, projects, remote, t]);

    const flat = groups.flatMap(g => g.hits);
    useEffect(() => { list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

    if (!open) return null;
    const go = (href: string) => { setOpen(false); router.push(href); };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, flat.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
        else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); go(flat[active].href); }
        else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    };

    return createPortal(
        <div className="fixed inset-0 z-[150] flex items-start justify-center pt-[14vh] px-4 bg-black/40 animate-in fade-in duration-150" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
            <div role="dialog" aria-modal="true" aria-label={t('nav.search')} onKeyDown={onKeyDown} className="w-full max-w-[600px] rounded-2xl bg-surface border border-default shadow-2xl overflow-hidden">
                <div className="flex items-center gap-3 px-6 h-16 border-b border-default">
                    <Search size={18} className="text-text-muted shrink-0" />
                    <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} className="flex-1 min-w-0 bg-transparent border-none outline-none focus:ring-0 p-0 text-[16px] text-text-primary placeholder:text-text-placeholder" />
                </div>
                <div ref={list} className="max-h-[56vh] overflow-y-auto p-3">
                    {groups.map((group, g) => (
                        <div key={group.label ?? g} className={g ? 'mt-3' : ''}>
                            {group.label && <div className="section-header-label px-3 py-2">{group.label}</div>}
                            {group.hits.map(h => {
                                const index = flat.indexOf(h);
                                return (
                                    <a
                                        key={h.key} href={h.href} data-active={index === active} onMouseMove={() => setActive(index)} onClick={e => spaLinkClick(e, () => go(h.href))}
                                        className={`flex items-center gap-3 min-h-[48px] px-3 py-1.5 rounded-sm ${index === active ? 'bg-hover' : ''}`}
                                    >
                                        {h.icon}
                                        <span className="min-w-0">
                                            <span className={`block truncate text-[14px] ${h.muted ? 'text-text-muted line-through' : 'font-medium text-text-primary'}`}>{h.title}</span>
                                            {h.sub && <span className="block truncate text-[12px] text-text-muted">{h.sub}</span>}
                                        </span>
                                    </a>
                                );
                            })}
                        </div>
                    ))}
                    {!flat.length && <p className="py-12 text-center text-[13px] text-text-muted">{t(loading ? 'common.loading' : 'search.empty')}</p>}
                </div>
            </div>
        </div>,
        document.body,
    );
}
