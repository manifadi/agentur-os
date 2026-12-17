'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { History, ListFilter, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { usePageTitle } from '../hooks/usePageTitle';
import { useTaskActions } from '../hooks/useTaskActions';
import { Todo } from '../types';
import { BUCKETS, Bucket, Task, bucketOf, collectTasks, dueLabel } from '../utils/tasks';
import MultiSelectDropdown from '../components/Dashboard/MultiSelectDropdown';
import TaskWeek from '../components/Tasks/TaskWeek';
import TaskBoard from '../components/Tasks/TaskBoard';
import TaskCreate from '../components/Tasks/TaskCreate';
import TaskHistoryModal from '../components/Tasks/TaskHistoryModal';
import TaskPanel from '../components/Tasks/TaskPanel';
import TaskRow from '../components/Tasks/TaskRow';
import ClientLogo from '../components/UI/ClientLogo';
import ViewSwitcher from '../components/UI/ViewSwitcher';

const GROUP_LIMIT = 30;
type Scope = 'mine' | 'given';
type Layout = 'list' | 'board' | 'week';
type Source = 'all' | 'project' | 'private';

export default function AufgabenPage() {
    const { t, i18n } = useTranslation();
    usePageTitle(t('tasks.title'));
    const { projects, personalTodos, employees, currentUser } = useApp();
    const actions = useTaskActions();
    const { isDone, isListed } = actions;

    const [scope, setScope] = useState<Scope>('mine');
    const [layout, setLayout] = useLocalStorage<Layout>('aufgaben:layout', 'list');
    const [source, setSource] = useLocalStorage<Source>('aufgaben:source', 'all');
    const [projectIds, setProjectIds] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [expanded, setExpanded] = useState<Bucket[]>([]);
    const [selected, setSelected] = useState<Todo | null>(null);
    const createRef = useRef<HTMLInputElement>(null);

    // Erst nach der Datenbank-Erweiterung weiß eine Aufgabe, wer sie angelegt hat.
    const knowsCreator = useMemo(() => projects.some(p => p.todos?.some(x => 'created_by' in x)), [projects]);
    const given = scope === 'given' && knowsCreator;

    const me = currentUser?.id;
    const scoped = useMemo(() => (me
        ? collectTasks(projects, given ? [] : personalTodos, x => isListed(x)
            && (given ? x.created_by === me && !!x.assigned_to && x.assigned_to !== me : x.assigned_to === me))
        : []), [projects, personalTodos, me, given, isListed]);

    const tasks = useMemo(() => {
        const q = query.trim().toLowerCase();
        return scoped.filter(x =>
            (given || source === 'all' || (source === 'private') === !x.project)
            && (!projectIds.length || projectIds.includes(x.project?.id ?? ''))
            && (!q || `${x.title} ${x.project?.title ?? ''} ${x.project?.job_number ?? ''} ${x.project?.clients?.name ?? ''}`.toLowerCase().includes(q)));
    }, [scoped, given, source, projectIds, query]);

    const groups = useMemo(() => {
        const g: Record<Bucket, Task[]> = { overdue: [], today: [], week: [], later: [] };
        tasks.forEach(x => g[bucketOf(x.deadline, new Date())].push(x));
        return g;
    }, [tasks]);

    const projectOptions = useMemo(() => {
        const ids = new Set(scoped.map(x => x.project?.id));
        return projects.filter(p => ids.has(p.id));
    }, [scoped, projects]);

    const filterCount = (given || source === 'all' ? 0 : 1) + projectIds.length + (query.trim() ? 1 : 0);
    const resetFilters = () => { setSource('all'); setProjectIds([]); setQuery(''); };

    const move = async (task: Task, deadline: string) => {
        if (!(await actions.update(task.id, { deadline }))) return;
        toast.success(t('tasks.moved', { date: dueLabel(deadline, new Date(), i18n.language, t) }), {
            action: { label: t('tasks.undo'), onClick: () => { actions.update(task.id, { deadline: task.deadline ?? null }); } },
        });
    };

    const focusCreate = () => { createRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); createRef.current?.focus({ preventScroll: true }); };

    // „+ Aufgabe" im Dashboard führt mit #neu direkt in die Eingabe. Die gemerkte Ansicht (Liste/Board)
    // wird erst nach dem Öffnen gesetzt und tauscht das Feld aus, dann muss der Cursor noch einmal hinein.
    const startNew = useRef(false);
    useEffect(() => {
        if (window.location.hash === '#neu') {
            startNew.current = true;
            window.history.replaceState(window.history.state, '', '/aufgaben');
            window.setTimeout(() => { startNew.current = false; }, 1000);
        }
        if (startNew.current) focusCreate();
    }, [layout]);

    const params = useSearchParams();
    const router = useRouter();
    useEffect(() => {
        const taskId = params.get('task_id');
        if (taskId) {
            const task = personalTodos.find(x => x.id === taskId && x.assigned_to === me);
            if (!task) return;
            setSelected(task);
        } else if (params.get('action') === 'create') {
            focusCreate();
        } else return;
        router.replace('/aufgaben', { scroll: false });
    }, [params, personalTodos, me, router]);

    const shown = BUCKETS.filter(b => groups[b].length > 0);

    return (
        <div className="page">
            <header className="page-head">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    <h1 className="ds-display">{t('tasks.title')}</h1>
                    {knowsCreator && (
                        <ViewSwitcher<Scope>
                            value={scope} onChange={setScope}
                            options={[{ value: 'mine', label: t('tasks.mine') }, { value: 'given', label: t('tasks.given') }]}
                        />
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <ViewSwitcher<Layout>
                        value={layout} onChange={setLayout}
                        options={[{ value: 'list', label: t('projects.list') }, { value: 'board', label: t('projects.board') }, { value: 'week', label: t('workflows.week') }]}
                    />
                    <button
                        onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters} title={t('projects.filter')} aria-label={t('projects.filter')}
                        className="btn-secondary h-9 w-9 p-0 relative"
                    >
                        <ListFilter size={15} />
                        {filterCount > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-danger" />}
                    </button>
                    <button onClick={focusCreate} className="btn-dark">{t('tasks.create')}</button>
                </div>
            </header>

            {showFilters && (
                <div className="flex flex-wrap items-center gap-2 mb-6">
                    {!given && (['all', 'project', 'private'] as Source[]).map(s => (
                        <button key={s} onClick={() => setSource(s)} aria-pressed={source === s} className={`filter-pill ${source === s ? 'active' : ''}`}>{t(`tasks.source.${s}`)}</button>
                    ))}
                    {projectOptions.length > 0 && (
                        <MultiSelectDropdown
                            label={t('projects.project')} selectedIds={projectIds} onChange={setProjectIds} searchable={projectOptions.length > 6} width={320}
                            items={projectOptions.map(p => ({ id: p.id, label: p.title, sublabel: p.job_number, leading: <ClientLogo src={p.clients?.logo_url} name={p.clients?.name || p.title} size={20} rounded="rounded" /> }))}
                        />
                    )}
                    <button onClick={() => setShowHistory(true)} className="btn-ghost"><History size={14} /> {t('tasks.history')}</button>
                    <label className="relative ml-auto">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('tasks.search')} aria-label={t('tasks.search')} className="input-field h-9 py-0 pl-9 w-64 bg-surface" />
                    </label>
                </div>
            )}

            {layout === 'week' ? (
                <>
                    <TaskWeek tasks={tasks} render={x => (
                        <TaskRow key={x.id} task={x} done={isDone(x)} person={employees.find(e => e.id === x.assigned_to)}
                            onToggle={() => actions.toggle(x)} onOpen={() => setSelected(x)} />
                    )} />
                    <div className="card overflow-visible p-4 mt-4"><TaskCreate ref={createRef} /></div>
                </>
            ) : layout === 'board' && tasks.length > 0 ? (
                <>
                    <TaskBoard groups={groups} employees={employees} isDone={isDone} onToggle={actions.toggle} onOpen={setSelected} onMove={move} />
                    <div className="card overflow-visible p-4 mt-4"><TaskCreate ref={createRef} /></div>
                </>
            ) : (
                <div className="card overflow-visible p-7">
                    {shown.length === 0 && (
                        <div className="py-16 text-center">
                            <p className="text-[14px] text-text-primary">{t(filterCount ? 'tasks.noMatches' : given ? 'tasks.emptyGiven' : 'tasks.empty')}</p>
                            {filterCount > 0 && <button onClick={resetFilters} className="btn-ghost mx-auto mt-3">{t('projects.clearFilters')}</button>}
                        </div>
                    )}
                    {shown.map((b, i) => {
                        const list = expanded.includes(b) ? groups[b] : groups[b].slice(0, GROUP_LIMIT);
                        return (
                            <section key={b} className={i ? 'mt-5 pt-6 border-t border-default' : ''}>
                                <h2 className={`mb-1 text-[14px] font-semibold ${b === 'overdue' ? 'text-danger-text' : 'text-text-primary'}`}>
                                    {t(`tasks.bucket.${b}`)} <span className="ml-1.5 font-normal text-text-muted">{groups[b].length}</span>
                                </h2>
                                <ul>
                                    {list.map(x => (
                                        <TaskRow
                                            key={x.id} task={x} done={isDone(x)} person={employees.find(e => e.id === x.assigned_to)}
                                            onToggle={() => actions.toggle(x)} onOpen={() => setSelected(x)}
                                        />
                                    ))}
                                </ul>
                                {list.length < groups[b].length && (
                                    <button onClick={() => setExpanded(v => [...v, b])} className="btn-ghost mt-2">{t('projects.more', { count: groups[b].length - list.length })}</button>
                                )}
                            </section>
                        );
                    })}
                    <TaskCreate ref={createRef} className={shown.length ? 'mt-8' : ''} />
                </div>
            )}

            {showHistory && (
                <TaskHistoryModal
                    projects={projects} personalTodos={personalTodos} onClose={() => setShowHistory(false)}
                    onToggle={async (id, done) => { await actions.update(id, { is_done: !done }); }}
                    onTaskClick={x => { setShowHistory(false); setSelected(x); }}
                />
            )}
            <TaskPanel task={selected} onChange={setSelected} actions={actions} />
        </div>
    );
}
