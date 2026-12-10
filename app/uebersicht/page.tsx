'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronDown, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { Project } from '../types';
import { CLOSED_STATUS, STATUS_OPTIONS, getStatusDot, getStatusSortRank } from '../utils';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { usePageTitle } from '../hooks/usePageTitle';
import { useProjectFigures } from '../hooks/useProjectFigures';
import MultiSelectDropdown from '../components/Dashboard/MultiSelectDropdown';
import ConfirmModal from '../components/Modals/ConfirmModal';
import CreateProjectModal from '../components/Modals/CreateProjectModal';
import ProjectBoard from '../components/Projects/ProjectBoard';
import ProjectList from '../components/Projects/ProjectList';
import ProjectViewPanel, { DEFAULT_VIEW, ProjectViewPrefs, SortOrder } from '../components/Projects/ProjectViewPanel';
import ClientLogo from '../components/UI/ClientLogo';
import UserAvatar from '../components/UI/UserAvatar';
import ViewSwitcher from '../components/UI/ViewSwitcher';

const PAGE_SIZE = 50;
const PHASES = ['active', 'planned', 'closed', 'all'] as const;
type Phase = typeof PHASES[number];
type Layout = 'list' | 'board';

/** Im Board ist „Geplant" eine eigene Spalte und gehört darum zu den aktiven Projekten. */
const inPhase = (p: Project, phase: Phase, board: boolean) => {
    const closed = CLOSED_STATUS.includes(p.status);
    if (phase === 'all') return true;
    if (phase === 'closed') return closed;
    if (board) return !closed;
    if (phase === 'planned') return p.status === 'Geplant';
    return !closed && p.status !== 'Geplant';
};

const compareBy: Record<SortOrder, (a: Project, b: Project) => number> = {
    title_asc: (a, b) => a.title.localeCompare(b.title),
    created_desc: (a, b) => (b.created_at || '').localeCompare(a.created_at || ''),
    // Ohne Deadline immer ans Ende
    deadline_asc: (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'),
    deadline_desc: (a, b) => (b.deadline || '').localeCompare(a.deadline || ''),
};

export default function ProjektePage() {
    const { t } = useTranslation();
    usePageTitle(t('projects.title'));
    const { currentUser, projects, setProjects, clients, employees, members, allocations, fetchData, activeOrganizationId } = useApp();
    const searchParams = useSearchParams();
    const router = useRouter();

    // Bleibt beim Öffnen und Zurückkehren erhalten
    const [query, setQuery] = useLocalStorage('uebersicht:search', '');
    const [clientIds, setClientIds] = useLocalStorage<string[]>('uebersicht:clients', []);
    const [statuses, setStatuses] = useLocalStorage<string[]>('uebersicht:status', []);
    const [pmIds, setPmIds] = useLocalStorage<string[]>('uebersicht:pms', []);
    const [sort, setSort] = useLocalStorage<SortOrder>('uebersicht:sort', 'created_desc');
    const [phase, setPhase] = useLocalStorage<Phase>('uebersicht:phase', 'active');
    const [layout, setLayout] = useLocalStorage<Layout>('uebersicht:layout', 'list');
    const board = layout === 'board';
    const [prefs, setPrefs] = useLocalStorage<ProjectViewPrefs>('uebersicht:view', DEFAULT_VIEW);

    const [showFilters, setShowFilters] = useState(false);
    const [showView, setShowView] = useState(false);
    const [createOpen, setCreateOpen] = useState(false);
    const [joinTarget, setJoinTarget] = useState<Project | null>(null);
    const [limit, setLimit] = useState(PAGE_SIZE);

    useEffect(() => { setLimit(PAGE_SIZE); }, [query, clientIds, statuses, pmIds, sort, phase]);

    // ?action=create öffnet das Modal, alte ?project_id-Links führen zum Projekt.
    useEffect(() => {
        const params = new URLSearchParams(searchParams.toString());
        const projectId = params.get('project_id') || params.get('projectId');
        if (params.get('action') === 'create') {
            setCreateOpen(true);
            params.delete('action');
            router.replace(`/uebersicht${params.toString() ? `?${params}` : ''}`);
        } else if (projectId) {
            params.delete('project_id');
            params.delete('projectId');
            router.replace(`/projekte/${projectId}${params.toString() ? `?${params}` : ''}`);
        }
    }, [searchParams, router]);

    const memberOf = useMemo(
        () => new Set<string>(members.filter((m: any) => m.employee_id === currentUser?.id).map((m: any) => m.project_id)),
        [members, currentUser?.id]);
    const isMember = (p: Project) => p.project_manager_id === currentUser?.id || memberOf.has(p.id);

    const scoped = useMemo(() => {
        if (!currentUser || prefs.allProjects) return projects;
        const planned = new Set(allocations
            .filter(a => a.employee_id === currentUser.id && a.monday + a.tuesday + a.wednesday + a.thursday + a.friday > 0)
            .map(a => a.project_id));
        return projects.filter(p => p.project_manager_id === currentUser.id || memberOf.has(p.id) || planned.has(p.id)
            || p.todos?.some(x => x.assigned_to === currentUser.id && !x.is_done));
    }, [projects, currentUser, prefs.allProjects, allocations, memberOf]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return scoped.filter(p =>
            (!clientIds.length || clientIds.includes(p.client_id))
            && (!pmIds.length || pmIds.includes(p.project_manager_id || ''))
            && (!q || `${p.title} ${p.job_number} ${p.clients?.name ?? ''}`.toLowerCase().includes(q)));
    }, [scoped, clientIds, pmIds, query]);

    // Ein konkret gewählter Status geht vor der groben Phase.
    const matches = useMemo(() => filtered
        .filter(p => (statuses.length ? statuses.includes(p.status) : inPhase(p, phase, board)))
        .sort((a, b) => getStatusSortRank(a.status) - getStatusSortRank(b.status) || compareBy[sort](a, b)),
    [filtered, statuses, phase, board, sort]);
    const visible = matches.slice(0, limit);

    const needsFigures = layout === 'list' && (prefs.columns.includes('budget') || prefs.columns.includes('toBill'));
    const figures = useProjectFigures(scoped, activeOrganizationId, needsFigures);

    const filterCount = clientIds.length + statuses.length + pmIds.length;
    const filtersOpen = showFilters || filterCount > 0;
    const pmOptions = useMemo(() => {
        const ids = new Set(scoped.map(p => p.project_manager_id));
        return employees.filter(e => ids.has(e.id));
    }, [scoped, employees]);

    const open = (p: Project) => (isMember(p) ? router.push(`/projekte/${p.id}`) : setJoinTarget(p));

    const join = async (projectId: string): Promise<boolean> => {
        if (!currentUser) return false;
        const { error } = await supabase.from('project_members').insert([{
            project_id: projectId, employee_id: currentUser.id, organization_id: currentUser.organization_id, role: 'member',
        }]);
        if (error) { toast.error(t('projects.joinError')); return false; }
        await fetchData();
        toast.success(t('projects.joined'));
        return true;
    };

    const changeStatus = async (project: Project, status: string) => {
        const apply = (s: string) => setProjects(projects.map(p => (p.id === project.id ? { ...p, status: s } : p)));
        apply(status);
        const { error } = await supabase.from('projects').update({ status }).eq('id', project.id);
        if (error) { apply(project.status); toast.error(t('projects.saveError')); }
    };

    const create = async (d: { title: string; jobNr: string; clientId: string; pmId: string; deadline?: string }) => {
        const { data, error } = await supabase.from('projects').insert([{
            title: d.title, job_number: d.jobNr, client_id: d.clientId, project_manager_id: d.pmId || null,
            status: 'Bearbeitung', deadline: d.deadline || null, organization_id: currentUser?.organization_id,
        }]).select().single();
        if (error) { toast.error(t('projects.createError')); return; }
        if (currentUser) {
            await supabase.from('project_members').insert([{
                project_id: data.id, employee_id: currentUser.id, organization_id: currentUser.organization_id, role: 'member',
            }]);
        }
        fetchData();
        setCreateOpen(false);
        toast.success(t('projects.created', { title: d.title }));
    };

    return (
        <div className="page">
            <header className="page-head">
                <h1 className="ds-display">{t('projects.title')} <span className="ml-2 text-text-placeholder">{matches.length}</span></h1>
                <div className="flex flex-wrap items-center gap-2">
                    <ViewSwitcher<Layout>
                        value={layout} onChange={setLayout}
                        options={[{ value: 'list', label: t('projects.list') }, { value: 'board', label: t('projects.board') }]}
                    />
                    <button onClick={() => setShowView(true)} className="btn-secondary bg-surface h-10 w-10 p-0" title={t('projects.viewTitle')} aria-label={t('projects.viewTitle')}>
                        <SlidersHorizontal size={15} />
                    </button>
                    <button onClick={() => setCreateOpen(true)} className="btn-create"><Plus size={15} /> {t('projects.project')}</button>
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-2 mb-6">
                {PHASES.filter(p => !board || p !== 'planned').map(p => {
                    const active = !statuses.length && (phase === p || (board && phase === 'planned' && p === 'active'));
                    return (
                        <button key={p} onClick={() => { setPhase(p); setStatuses([]); }} aria-pressed={active} className={`filter-pill ${active ? 'active' : ''}`}>
                            {t(`projects.phase.${p}`)} {filtered.filter(x => inPhase(x, p, board)).length}
                        </button>
                    );
                })}
                {!filtersOpen && (
                    <button onClick={() => setShowFilters(true)} className="filter-pill border-dashed bg-transparent text-text-muted">+ {t('projects.filter')}</button>
                )}
                {filtersOpen && (
                    <>
                        <MultiSelectDropdown
                            label={t('projects.clients')} selectedIds={clientIds} onChange={setClientIds} searchable={clients.length > 6} width={300}
                            items={clients.map(c => ({ id: c.id, label: c.name, leading: <ClientLogo src={c.logo_url} name={c.name} size={20} rounded="rounded" /> }))}
                        />
                        <MultiSelectDropdown
                            label={t('projects.statusLabel')} selectedIds={statuses} onChange={setStatuses}
                            items={STATUS_OPTIONS.map(s => ({ id: s, label: t(`projects.status.${s}`, s), leading: <span className={`block w-2 h-2 rounded-full ${getStatusDot(s)}`} /> }))}
                        />
                        <MultiSelectDropdown
                            label={t('projects.pm')} selectedIds={pmIds} onChange={setPmIds} searchable={pmOptions.length > 6}
                            items={pmOptions.map(e => ({ id: e.id, label: e.name, leading: <UserAvatar src={e.avatar_url} name={e.name} initials={e.initials} size="xs" /> }))}
                        />
                        <button
                            onClick={() => { setShowFilters(false); setClientIds([]); setStatuses([]); setPmIds([]); }}
                            className="side-icon-btn" title={t('projects.clearFilters')} aria-label={t('projects.clearFilters')}
                        >
                            <X size={15} />
                        </button>
                    </>
                )}
                <label className="relative ml-auto">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                    <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} className="input-field h-9 py-0 pl-9 w-64 bg-surface" />
                </label>
            </div>

            {layout === 'board'
                ? <ProjectBoard projects={matches} onSelectProject={open} onStatusChange={changeStatus} />
                : (
                    <>
                        <ProjectList projects={visible} onSelectProject={open} columns={prefs.columns} density={prefs.density} figures={figures} />
                        {matches.length > limit && (
                            <button onClick={() => setLimit(l => l + PAGE_SIZE)} className="btn-ghost mx-auto mt-5">
                                <ChevronDown size={14} /> {t('projects.more', { count: matches.length - limit })}
                            </button>
                        )}
                    </>
                )}

            {showView && <ProjectViewPanel prefs={prefs} onChange={setPrefs} sort={sort} onSort={setSort} onClose={() => setShowView(false)} />}
            <CreateProjectModal
                isOpen={createOpen} clients={clients} employees={employees} projects={projects}
                joinedProjectIds={Array.from(memberOf)} currentUserId={currentUser?.id || ''}
                onClose={() => setCreateOpen(false)} onCreate={create} onJoin={async id => { await join(id); }}
            />
            <ConfirmModal
                isOpen={!!joinTarget} type="info"
                title={t('projects.joinTitle')} message={t('projects.joinText', { title: joinTarget?.title })}
                confirmText={t('projects.join')} cancelText={t('common.cancel')}
                onConfirm={async () => { const p = joinTarget!; setJoinTarget(null); if (await join(p.id)) router.push(`/projekte/${p.id}`); }}
                onCancel={() => setJoinTarget(null)}
            />
        </div>
    );
}
