import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CalendarDays, FolderOpen, Settings, ChartNoAxesCombined, Users, Receipt, Home, Building2, Umbrella, CheckSquare, Clock, FileText, Plus, Search } from 'lucide-react';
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
    const [partial, setPartial] = useState(false);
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

    const employeeId = currentUser?.id;
    const commandsOnly = query.trimStart().startsWith('>');
    // Respect the same visibility rules as the project log and personal task list.
    useEffect(() => {
        setRemote({ todos: [], logs: [] });
        setPartial(false);
        // Diese Zeichen haben in der Filter-Syntax der Abfrage eine eigene Bedeutung.
        const term = query.trim().replace(/[%,()"\\]/g, ' ').trim();
        if (!open || commandsOnly || !term || !orgId || !employeeId) { setLoading(false); return; }
        let stale = false;
        setLoading(true);
        const timer = setTimeout(async () => {
            try {
                const [logs, todos] = await Promise.all([
                    supabase.from('project_logs').select('id, title, project_id, projects(title)').eq('organization_id', orgId)
                        .or(`is_public.eq.true,employee_id.eq.${employeeId}`).or(`title.ilike.%${term}%,content.ilike.%${term}%`).limit(MAX),
                    supabase.from('todos').select('id, title, is_done, project_id, projects(title)').eq('organization_id', orgId)
                        .or(`project_id.not.is.null,assigned_to.eq.${employeeId}`).ilike('title', `%${term}%`).limit(MAX),
                ]);
                if (stale) return;
                setPartial(!!(logs.error || todos.error));
                setRemote({ todos: todos.data ?? [], logs: logs.data ?? [] });
            } catch {
                if (!stale) setPartial(true);
            } finally {
                if (!stale) setLoading(false);
            }
        }, 300);
        return () => { stale = true; clearTimeout(timer); };
    }, [query, orgId, open, commandsOnly, employeeId]);

    const groups = useMemo<{ label?: string; hits: Hit[] }[]>(() => {
        const q = query.trim().replace(/^>\s*/, '').toLowerCase();
        const shortcuts = [
            { key: 'new', href: '/uebersicht?action=create', title: t('search.newProject'), icon: iconBox(Plus) },
            { key: 'time', href: '/zeiterfassung?action=create', title: t('search.bookTime'), sub: t('time.log'), icon: iconBox(Clock) },
            { key: 'create-event', href: '/kalender?action=create', title: t('calendar.event'), icon: iconBox(CalendarDays) },
            { key: 'create-client', href: '/clients?action=create', title: t('clients.new'), icon: iconBox(Building2) },
            { key: 'request', href: '/abwesenheiten?action=create', title: t('shiftUi.request'), icon: iconBox(Umbrella) },
            { key: 'time-view', href: '/zeiterfassung', title: t('nav.timeTracking'), icon: iconBox(Clock) },
            { key: 'tasks', href: '/aufgaben', title: t('search.myTasks'), icon: iconBox(CheckSquare) },
            { key: 'create-task', href: '/aufgaben?action=create', title: t('tasks.create'), icon: iconBox(Plus) },
            { key: 'projects', href: '/uebersicht', title: t('projects.title'), icon: iconBox(FolderOpen) },
            { key: 'home', href: '/dashboard', title: t('nav.dashboard'), icon: iconBox(Home) },
            { key: 'clients', href: '/clients', title: t('nav.clients'), icon: iconBox(Building2) },
            { key: 'resources', href: '/ressourcen', title: t('nav.resources'), icon: iconBox(Users) },
            { key: 'invoices', href: '/rechnungen', title: t('nav.invoicesRegister'), icon: iconBox(Receipt) },
            { key: 'absences', href: '/abwesenheiten', title: t('nav.absences'), icon: iconBox(Umbrella) },
            { key: 'reporting', href: '/reporting', title: t('nav.reporting'), icon: iconBox(ChartNoAxesCombined) },
            { key: 'settings', href: '/einstellungen', title: t('nav.settings'), icon: iconBox(Settings) },
            { key: 'calendar', href: '/kalender', title: t('nav.calendar'), icon: iconBox(CalendarDays) },
        ].filter(item => [item.title, item.sub].join(' ').toLowerCase().includes(q));
        const actions = { label: t('workflows.shortcuts'), hits: shortcuts };
        if (!q || commandsOnly) return shortcuts.length ? [actions] : [];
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
            { label: t('project.tab.protokolle'), hits: remote.logs.map(x => ({ key: x.id, href: `/projekte/${x.project_id}?tab=protokolle`, title: x.title, sub: x.projects?.title, icon: iconBox(FileText) })) },
            actions,
        ].filter(g => g.hits.length);
    }, [query, clients, projects, remote, t, commandsOnly]);

    const flat = groups.flatMap(g => g.hits);
    useEffect(() => { list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

    if (!open) return null;
    const go = (href: string) => { setOpen(false); router.push(href); };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'ArrowDown' && flat.length) { e.preventDefault(); setActive(i => Math.min(i + 1, flat.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
        else if (e.key === 'Enter' && e.target instanceof HTMLInputElement && flat[active]) { e.preventDefault(); go(flat[active].href); }
        else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    };

    return createPortal(
        <div className="fixed inset-0 z-[150] flex items-start justify-center pt-[14vh] px-4 bg-black/40 animate-in fade-in duration-150" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
            <div role="dialog" aria-modal="true" aria-label={t('nav.search')} onKeyDown={onKeyDown} className="w-full max-w-[600px] rounded-2xl bg-surface border border-default shadow-2xl overflow-hidden">
                <div className="flex items-center gap-3 px-6 h-16 border-b border-default">
                    <Search size={18} className="text-text-muted shrink-0" />
                    <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('shiftUi.search')} aria-label={t('shiftUi.search')} className="flex-1 min-w-0 bg-transparent border-none outline-none focus:ring-0 p-0 text-[16px] text-text-primary placeholder:text-text-placeholder" />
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
                    {partial && <p role="status" className="p-3 text-[13px] text-text-muted">{t('workflows.partial')}</p>}
                    {!flat.length && !partial && <p className="py-12 text-center text-[13px] text-text-muted">{t(loading ? 'common.loading' : 'search.empty')}</p>}
                </div>
            </div>
        </div>,
        document.body,
    );
}
