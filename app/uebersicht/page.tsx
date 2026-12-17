'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Calculator, CheckSquare, ChevronDown, Clock, Copy, Link as LinkIcon, MoreHorizontal, Pencil, Play, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { Project } from '../types';
import { CLOSED_STATUS, STATUS_OPTIONS, getStatusDot, getStatusSortRank } from '../utils';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { usePageTitle } from '../hooks/usePageTitle';
import { projectSignals, signals } from '../utils/projectSignals';
import { isoLocal } from '../utils/date';
import { LoadingRows } from '../components/UI/Skeleton';
import { useProjectFigures } from '../hooks/useProjectFigures';
import MultiSelectDropdown from '../components/Dashboard/MultiSelectDropdown';
import ConfirmModal from '../components/Modals/ConfirmModal';
import CreateProjectModal from '../components/Modals/CreateProjectModal';
import DuplicateProjectModal from '../components/Modals/DuplicateProjectModal';
import TimeEntryModal from '../components/Modals/TimeEntryModal';
import ProjectBoard from '../components/Projects/ProjectBoard';
import ProjectList from '../components/Projects/ProjectList';
import ProjectEditModal from '../components/Projects/ProjectEditModal';
import { copyProjectLink, duplicateProject, isFavorite, toggleFavorite } from '../components/Projects/projectActions';
import ProjectViewPanel, { DEFAULT_VIEW, ProjectViewPrefs, SortOrder } from '../components/Projects/ProjectViewPanel';
import ClientLogo from '../components/UI/ClientLogo';
import UserAvatar from '../components/UI/UserAvatar';
import PopMenu, { PopMenuItem } from '../components/UI/PopMenu';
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
    const { currentUser, projects, setProjects, clients, employees, members, allocations, fetchData, activeOrganizationId, projectTimer, startProjectTimer, openTimerBooking } = useApp();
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
    const [bookTarget, setBookTarget] = useState<Project | null>(null);
    const [editTarget, setEditTarget] = useState<Project | null>(null);
    const [copyTarget, setCopyTarget] = useState<Project | null>(null);
    const [limit, setLimit] = useState(PAGE_SIZE);

    useEffect(() => { setLimit(PAGE_SIZE); }, [query, clientIds, statuses, pmIds, sort, phase]);

    // ?action=create öffnet das Modal, alte ?project_id-Links führen zum Projekt.
    useEffect(() => {
        const params = new URLSearchParams(searchParams.toString());
        const projectId = params.get('project_id') || params.get('projectId') || params.get('projekt');
        if (params.get('action') === 'create') {
            setCreateOpen(true);
            params.delete('action');
            router.replace(`/uebersicht${params.toString() ? `?${params}` : ''}`);
        } else if (projectId) {
            params.delete('project_id');
            params.delete('projectId');
            params.delete('projekt');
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

    const [alerts, setAlerts] = useState<string[]>([]);
    const financeFilter = alerts.some(a => a !== 'late');
    const needsFigures = financeFilter || (layout === 'list' && (prefs.columns.includes('budget') || prefs.columns.includes('toBill')));
    const { figures, failed } = useProjectFigures(scoped, activeOrganizationId, needsFigures);
    const today = isoLocal(new Date());
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return scoped.filter(p =>
            (!alerts.length || projectSignals(p.deadline, CLOSED_STATUS.includes(p.status), today, figures?.get(p.id)).some(a => alerts.includes(a)))
            && (!clientIds.length || clientIds.includes(p.client_id))
            && (!pmIds.length || pmIds.includes(p.project_manager_id || ''))
            && (!q || `${p.title} ${p.job_number} ${p.clients?.name ?? ''}`.toLowerCase().includes(q)));
    }, [scoped, clientIds, pmIds, query, alerts, figures, today]);

    // Ein konkret gewählter Status geht vor der groben Phase.
    const matches = useMemo(() => filtered
        .filter(p => (statuses.length ? statuses.includes(p.status) : inPhase(p, phase, board)))
        .sort((a, b) => getStatusSortRank(a.status) - getStatusSortRank(b.status) || compareBy[sort](a, b)),
    [filtered, statuses, phase, board, sort]);
    const visible = useMemo(() => matches.slice(0, limit), [matches, limit]);

    const filterCount = alerts.length + clientIds.length + statuses.length + pmIds.length;
    const filtersOpen = showFilters || filterCount > 0;
    const pmOptions = useMemo(() => {
        const ids = new Set(scoped.map(p => p.project_manager_id));
        return employees.filter(e => ids.has(e.id));
    }, [scoped, employees]);

    const open = (p: Project, tab?: string) => (isMember(p) ? router.push(`/projekte/${p.id}${tab ? `?tab=${tab}` : ''}`) : setJoinTarget(p));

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

    const save = async (project: Project, updates: Partial<Project>): Promise<boolean> => {
        const { error } = await supabase.from('projects').update(updates).eq('id', project.id);
        if (error) { toast.error(t('projects.saveError')); return false; }
        await fetchData();
        toast.success(t('common.saved'));
        return true;
    };

    const rowActions = (p: Project) => {
        const iconButton = 'side-icon-btn !w-8 !h-8 hover:!bg-surface';
        const favorite = isFavorite(currentUser, p.id);
        const action = (label: string, icon: React.ReactNode, onClick: () => void) => (
            <button type="button" onClick={onClick} title={label} aria-label={`${label}: ${p.title}`} className={iconButton}>{icon}</button>
        );
        return (
            <>
                {projectTimer?.project_id === p.id
                    ? action(t('project.bookTimer'), <Clock size={15} />, openTimerBooking)
                    : (
                        <>
                            {action(t('project.startTimer'), <Play size={14} />, () => startProjectTimer(p.id))}
                            {action(t('project.bookTime'), <Clock size={15} />, () => setBookTarget(p))}
                        </>
                    )}
                {action(t('project.copyLink'), <LinkIcon size={15} />, () => copyProjectLink(p.id))}
                <PopMenu floating align="right" title={t('project.options')} buttonClass={iconButton} button={<MoreHorizontal size={16} />}>
                    <PopMenuItem onClick={() => open(p, 'aufgaben')}><CheckSquare size={14} /> {t('project.tab.aufgaben')}</PopMenuItem>
                    <PopMenuItem onClick={() => open(p, 'leistungen')}><Calculator size={14} /> {t('project.tab.leistungen')}</PopMenuItem>
                    <div className="my-1.5 border-t border-default" />
                    <PopMenuItem onClick={() => (isMember(p) ? setEditTarget(p) : setJoinTarget(p))}><Pencil size={14} /> {t('project.editTitle')}</PopMenuItem>
                    <PopMenuItem onClick={() => currentUser && toggleFavorite(currentUser, p.id)}><Star size={14} /> {t(favorite ? 'project.unfavorite' : 'project.favorite')}</PopMenuItem>
                    <PopMenuItem onClick={() => setCopyTarget(p)}><Copy size={14} /> {t('project.duplicate')}</PopMenuItem>
                </PopMenu>
            </>
        );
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
                <h1 className="ds-display">{t('projects.title')}</h1>
                <div className="flex flex-wrap items-center gap-2">
                    <ViewSwitcher<Layout>
                        value={layout} onChange={setLayout}
                        options={[{ value: 'list', label: t('projects.list') }, { value: 'board', label: t('projects.board') }]}
                    />
                    <button onClick={() => setShowView(true)} className="btn-secondary h-9 w-9 p-0" title={t('projects.viewTitle')} aria-label={t('projects.viewTitle')}>
                        <SlidersHorizontal size={15} />
                    </button>
                    <button onClick={() => setCreateOpen(true)} className="btn-dark">{t('projects.create')}</button>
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
                        <MultiSelectDropdown
                            label={t('workflows.signals')} selectedIds={alerts} onChange={setAlerts}
                            items={signals.map(id => ({ id, label: t('workflows.' + id) }))}
                        />
                        <button
                            onClick={() => { setAlerts([]); setShowFilters(false); setClientIds([]); setStatuses([]); setPmIds([]); }}
                            className="side-icon-btn" title={t('projects.clearFilters')} aria-label={t('projects.clearFilters')}
                        >
                            <X size={15} />
                        </button>
                    </>
                )}
                <label className="relative w-full sm:w-auto sm:ml-auto">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                    <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} className="input-field h-9 py-0 pl-9 w-full sm:w-64 bg-surface" />
                </label>
            </div>

            {financeFilter && !figures ? (
                failed ? <div role="alert" className="card p-5">{t('projects.figuresError')}</div>
                    : <LoadingRows label={t('common.loading')} />
            ) : layout === 'board'
                ? <ProjectBoard projects={matches} onSelectProject={open} onStatusChange={changeStatus} />
                : (
                    <>
                        <ProjectList
                            projects={visible} onSelectProject={p => open(p)} renderActions={rowActions}
                            columns={prefs.columns} density={prefs.density} figures={figures}
                        />
                        {matches.length > limit && (
                            <button onClick={() => setLimit(l => l + PAGE_SIZE)} className="btn-ghost mx-auto mt-5">
                                <ChevronDown size={14} /> {t('projects.more', { count: matches.length - limit })}
                            </button>
                        )}
                    </>
                )}

            {showView && <ProjectViewPanel prefs={prefs} onChange={setPrefs} sort={sort} onSort={setSort} onClose={() => setShowView(false)} />}
            {editTarget && (
                <ProjectEditModal project={editTarget} clients={clients} employees={employees} onSave={u => save(editTarget, u)} onClose={() => setEditTarget(null)} />
            )}
            {bookTarget && currentUser && (
                <TimeEntryModal isOpen currentUser={currentUser} projects={[bookTarget]} preselectedProject={bookTarget} onClose={() => setBookTarget(null)} onEntryCreated={() => setBookTarget(null)} />
            )}
            {copyTarget && (
                <DuplicateProjectModal
                    isOpen clients={clients} currentClientId={copyTarget.client_id} onClose={() => setCopyTarget(null)}
                    onConfirm={async clientId => {
                        const id = await duplicateProject(copyTarget, clientId);
                        if (id) { setCopyTarget(null); router.push(`/projekte/${id}`); }
                    }}
                />
            )}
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
