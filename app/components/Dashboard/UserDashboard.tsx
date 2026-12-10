import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
// @ts-ignore
import { Responsive } from 'react-grid-layout/legacy';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { Check, EyeOff, FileText, FolderPlus, Plus, Receipt, SlidersHorizontal, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCalendarData } from '../../context/CalendarDataContext';
import { useTaskActions } from '../../hooks/useTaskActions';
import { supabase } from '../../supabaseClient';
import { Absence, DashboardWidgetConfig, ResourceAllocation, Todo, WidgetId } from '../../types';
import { addDays, isoLocal, isoWeek, mondayOf } from '../../utils/date';
import { DEFAULT_WIDGETS, eventsOnDay, freeSpot, savedWidgets } from '../../utils/dashboard';
import { collectTasks } from '../../utils/tasks';
import { allocTotal } from '../ResourcePlanner/shared';
import TaskPanel from '../Tasks/TaskPanel';
import PopMenu, { PopMenuItem } from '../UI/PopMenu';
import { DashboardSkeleton } from '../UI/Skeleton';
import ClientPicker from './ClientPicker';
import { BookedToday, CardLink, ClockCard, Deadlines, Favorites, MyWeekCard, TaskList, TeamToday, TodayEvents, TodayPlan } from './widgets';

const WIDGETS: WidgetId[] = ['today_plan', 'calendar', 'assigned_todos', 'team_today', 'resource_planning', 'private_todos', 'deadlines', 'favorite_projects', 'time_tracking', 'time_clock'];
// Karten, die nur mit freigeschalteter Funktion Sinn ergeben
const FEATURE: Partial<Record<WidgetId, string>> = { today_plan: 'resource_planning', resource_planning: 'resource_planning' };
type Item = { i: string; x: number; y: number; w: number; h: number };

export default function UserDashboard({ onCreateProject, onCreateClient }: { onCreateProject: () => void; onCreateClient: () => void }) {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const { currentUser, projects, personalTodos, allocations, loading, isFeatureEnabled, fetchData, activeOrganizationId } = useApp();
    const { ownEvents, externalEvents, hiddenEventIds, hiddenExternalKeys, rangeFrom, rangeTo, setRange } = useCalendarData();
    const actions = useTaskActions();

    const [editing, setEditing] = useState(false);
    const [selected, setSelected] = useState<Todo | null>(null);
    const [collective, setCollective] = useState<'invoice' | 'offer' | null>(null);
    const [absences, setAbsences] = useState<Absence[]>([]);
    const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => savedWidgets(currentUser?.dashboard_config));

    // Breite vor dem ersten Zeichnen messen: das Raster nimmt sonst 1280 px an und ragt kurz über den Rand.
    const [width, setWidth] = useState(0);
    const observer = useRef<ResizeObserver | null>(null);
    const measure = useCallback((node: HTMLDivElement | null) => {
        observer.current?.disconnect();
        if (!node) return;
        setWidth(node.offsetWidth);
        observer.current = new ResizeObserver(() => setWidth(node.offsetWidth));
        observer.current.observe(node);
    }, []);

    const saved = JSON.stringify(savedWidgets(currentUser?.dashboard_config));
    useEffect(() => { setWidgets(JSON.parse(saved)); }, [saved]);

    const todayIso = isoLocal(new Date());
    useEffect(() => {
        if (!activeOrganizationId) return;
        let stale = false;
        supabase.from('absences').select('*').eq('organization_id', activeOrganizationId).eq('status', 'approved')
            .lte('start_date', todayIso).gte('end_date', todayIso)
            .then(({ data, error }) => {
                if (stale) return;
                if (error) toast.error(t('dashboard.teamError'));
                else setAbsences(data as Absence[]);
            });
        return () => { stale = true; };
    }, [activeOrganizationId, todayIso, t]);

    // Wer im Kalender weit geblättert hat, hat den heutigen Tag eventuell nicht mehr geladen.
    useEffect(() => {
        const now = new Date();
        if (now < rangeFrom || now > rangeTo) { const monday = mondayOf(now); setRange(monday, new Date(addDays(monday, 7).getTime() - 1)); }
    }, [rangeFrom, rangeTo, setRange]);

    const week = useMemo(() => {
        const now = isoWeek(new Date());
        return (allocations as ResourceAllocation[]).filter(a => a.employee_id === currentUser?.id && a.year === now.year && a.week_number === now.week);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allocations, currentUser?.id, todayIso]);
    const events = useMemo(() => eventsOnDay(new Date(), ownEvents, externalEvents, hiddenEventIds, hiddenExternalKeys),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [ownEvents, externalEvents, hiddenEventIds, hiddenExternalKeys, todayIso]);

    if (loading && !currentUser) return <DashboardSkeleton />;
    if (!currentUser) return null;

    const tasks = collectTasks(projects, personalTodos, x => x.assigned_to === currentUser.id && actions.isListed(x));
    const openCount = tasks.filter(x => !actions.isDone(x)).length;
    const jobs = new Set(week.filter(a => allocTotal(a) > 0 || a.scope_open).map(a => a.project_id)).size;

    const allowed = (id: WidgetId) => !FEATURE[id] || isFeatureEnabled(FEATURE[id]!);
    const visible = widgets.filter(w => WIDGETS.includes(w.id) && allowed(w.id));

    const save = async (next: DashboardWidgetConfig[]) => {
        const before = widgets;
        setWidgets(next);
        const { error } = await supabase.from('employees')
            .update({ dashboard_config: { ...currentUser.dashboard_config, widgets: next, dashboard_v3: true } }).eq('id', currentUser.id);
        if (error) { setWidgets(before); toast.error(t('dashboard.saveError')); return; }
        fetchData();
    };
    // Gesperrte Karten werden nicht gezeichnet, ihre Position bleibt aber gespeichert.
    const saveLayout = (layout: Item[]) => save([
        ...layout.map(l => ({ id: l.i as WidgetId, x: l.x, y: l.y, w: l.w, h: l.h })),
        ...widgets.filter(w => !visible.includes(w)),
    ]);
    const toggle = (id: WidgetId) => {
        if (widgets.some(w => w.id === id)) return save(widgets.filter(w => w.id !== id));
        const { w, h } = DEFAULT_WIDGETS.find(x => x.id === id) ?? { w: id === 'resource_planning' ? 8 : 4, h: 5 };
        // Gesperrte Karten belegen keinen sichtbaren Platz.
        return save([...widgets, { id, w, h, ...freeSpot(visible, w, h) }]);
    };

    const content = (id: WidgetId): { aside?: React.ReactNode; body: React.ReactNode } => {
        switch (id) {
            case 'today_plan': return { aside: <CardLink href="/ressourcen">{t('dashboard.myWeek')}</CardLink>, body: <TodayPlan week={week} absences={absences} /> };
            case 'calendar': return { body: <TodayEvents events={events} /> };
            case 'assigned_todos': return { aside: <CardLink href="/aufgaben">{t('dashboard.openCount', { count: openCount })}</CardLink>, body: <TaskList tasks={tasks.slice(0, 20)} actions={actions} onOpen={setSelected} /> };
            case 'private_todos': return { body: <TaskList tasks={tasks.filter(x => !x.project)} actions={actions} onOpen={setSelected} /> };
            case 'team_today': return { body: <TeamToday absences={absences} /> };
            case 'resource_planning': return { aside: <CardLink href="/ressourcen">{t('nav.resources')}</CardLink>, body: <MyWeekCard week={week} /> };
            case 'deadlines': return { body: <Deadlines /> };
            case 'favorite_projects': return { body: <Favorites /> };
            case 'time_tracking': return { aside: <CardLink href="/zeiterfassung">{t('nav.timeTracking')}</CardLink>, body: <BookedToday /> };
            default: return { body: <ClockCard /> };
        }
    };

    const hour = new Date().getHours();
    const lg: Item[] = visible.map(w => ({ i: w.id, x: w.x, y: w.y, w: w.w, h: w.h }));
    // Schmale Fenster: alles untereinander, in Lesereihenfolge.
    let y = 0;
    const sm: Item[] = [...lg].sort((a, b) => a.y - b.y || a.x - b.x).map(l => { const item = { ...l, x: 0, y, w: 1 }; y += l.h; return item; });

    return (
        <div className="page">
            <header className="page-head">
                <div>
                    <h1 className="ds-display">{t(`dashboard.${hour < 11 ? 'morning' : hour < 18 ? 'day' : 'evening'}`, { name: currentUser.name.split(' ')[0] })}</h1>
                    <p className="mt-1.5 text-[13px] text-text-muted">
                        {[new Date().toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }), t('dashboard.events', { count: events.length }), allowed('today_plan') && t('dashboard.jobs', { count: jobs })].filter(Boolean).join(' · ')}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <PopMenu button={<><Plus size={15} /> {t('dashboard.new')}</>} buttonClass="btn-secondary bg-surface h-10" title={t('dashboard.new')} align="right">
                        <PopMenuItem onClick={onCreateProject}><FolderPlus size={15} className="text-text-muted" /> {t('dashboard.newProject')}</PopMenuItem>
                        <PopMenuItem onClick={onCreateClient}><UserPlus size={15} className="text-text-muted" /> {t('dashboard.newClient')}</PopMenuItem>
                        <PopMenuItem onClick={() => setCollective('invoice')}><Receipt size={15} className="text-text-muted" /> {t('dashboard.collectiveInvoice')}</PopMenuItem>
                        <PopMenuItem onClick={() => setCollective('offer')}><FileText size={15} className="text-text-muted" /> {t('dashboard.collectiveOffer')}</PopMenuItem>
                    </PopMenu>
                    <button onClick={() => setEditing(v => !v)} aria-pressed={editing} className={editing ? 'btn-dark h-10 px-4' : 'btn-secondary bg-surface h-10'}>
                        {editing ? <><Check size={15} /> {t('dashboard.finish')}</> : <>{t('dashboard.customize')} <SlidersHorizontal size={15} /></>}
                    </button>
                </div>
            </header>

            {editing && (
                <div className="card p-5 mb-6">
                    <p className="text-[13px] text-text-muted mb-3">{t('dashboard.customizeHint')}</p>
                    <div className="flex flex-wrap items-center gap-2">
                        {WIDGETS.filter(allowed).map(id => {
                            const on = widgets.some(w => w.id === id);
                            return <button key={id} onClick={() => toggle(id)} aria-pressed={on} className={`filter-pill ${on ? 'active' : ''}`}>{t(`dashboard.widget.${id}`)}</button>;
                        })}
                        <button onClick={() => save(DEFAULT_WIDGETS)} className="btn-ghost ml-auto">{t('dashboard.reset')}</button>
                    </div>
                </div>
            )}

            {visible.length === 0 ? (
                <div className="card py-20 text-center">
                    <p className="text-[14px] text-text-primary">{t('dashboard.empty')}</p>
                    <button onClick={() => save(DEFAULT_WIDGETS)} className="btn-secondary mx-auto mt-4">{t('dashboard.reset')}</button>
                </div>
            ) : (
                <div ref={measure}>{width > 0 && <Responsive
                    width={width} className={editing ? '' : 'grid-still'}
                    layouts={{ lg, sm }} breakpoints={{ lg: 820, sm: 0 }} cols={{ lg: 12, sm: 1 }}
                    rowHeight={60} margin={[24, 24]} containerPadding={[0, 0]} draggableHandle=".card-handle"
                    isDraggable={editing} isResizable={editing}
                    onDragStop={(layout: any) => { if (isWide(layout)) saveLayout(layout); }}
                    onResizeStop={(layout: any) => { if (isWide(layout)) saveLayout(layout); }}
                >
                    {visible.map(w => {
                        const { aside, body } = content(w.id);
                        return (
                            <section key={w.id} className={`card p-7 flex flex-col ${editing ? 'ring-1 ring-[color:var(--border-strong)]' : ''}`}>
                                <div className={`card-handle flex items-center justify-between gap-4 mb-4 shrink-0 ${editing ? 'cursor-grab active:cursor-grabbing' : ''}`}>
                                    <h2 className="ds-title truncate">{t(`dashboard.widget.${w.id}`)}</h2>
                                    {editing
                                        ? <button onMouseDown={e => e.stopPropagation()} onClick={() => toggle(w.id)} className="side-icon-btn" title={t('common.close')} aria-label={t('common.close')}><EyeOff size={15} /></button>
                                        : aside}
                                </div>
                                {body}
                            </section>
                        );
                    })}
                </Responsive>}</div>
            )}

            <TaskPanel task={selected} onChange={setSelected} actions={actions} />
            {collective && (
                <ClientPicker
                    title={t(collective === 'invoice' ? 'dashboard.collectiveInvoice' : 'dashboard.collectiveOffer')} onClose={() => setCollective(null)}
                    onPick={id => router.push(`/clients/${id}?collective=${collective}`)}
                />
            )}
        </div>
    );
}

/** Nur die breite Anordnung speichern. In der schmalen liegt alles in einer Spalte. */
const isWide = (layout: Item[]) => layout.some(l => l.w > 1);
