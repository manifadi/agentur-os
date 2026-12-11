import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { Pause, Pencil, Play, Plus, Square, Video } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCalendarData } from '../../context/CalendarDataContext';
import { useNow } from '../../hooks/useNow';
import { TaskActions } from '../../hooks/useTaskActions';
import { spaLinkClick } from '../../lib/navlink';
import { Absence, AttendanceEntry, ResourceAllocation, TimeEntry, Todo } from '../../types';
import { CLOSED_STATUS, getDeadlineColorClass } from '../../utils';
import { isoLocal, mondayOf, parseIsoLocal } from '../../utils/date';
import { DayEvent, teamStatus } from '../../utils/dashboard';
import { projectColor } from '../../utils/projectColor';
import { attendanceHours, buildAttendanceSegments } from '../../utils/reporting';
import { Task } from '../../utils/tasks';
import { correctionTitle } from '../../utils/attendanceCorrection';
import AttendanceEntryModal from '../Modals/AttendanceEntryModal';
import TimeEntryModal from '../Modals/TimeEntryModal';
import { DAYS, allocTotal, buildWeek, fmtHours } from '../ResourcePlanner/shared';
import { Due, TaskCheck } from '../Tasks/TaskRow';
import UserAvatar from '../UI/UserAvatar';

const ROW = 'flex items-center gap-4 py-3.5 border-b border-default last:border-b-0';
const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] text-text-muted">{children}</p>;
const Scroll = ({ children }: { children: React.ReactNode }) => <div className="flex-1 min-h-0 overflow-y-auto -mx-2 px-2 custom-scrollbar">{children}</div>;

/** Überschrift rechts: kleiner Verweis wie auf den Projektkarten. */
export function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
    const router = useRouter();
    return (
        <a href={href} onClick={e => spaLinkClick(e, () => router.push(href))} className="text-[13px] text-text-muted hover:text-text-primary transition-colors whitespace-nowrap">
            {children} →
        </a>
    );
}

function ProjectLink({ id, className = '', children }: { id: string; className?: string; children: React.ReactNode }) {
    const router = useRouter();
    return <a href={`/projekte/${id}`} onClick={e => spaLinkClick(e, () => router.push(`/projekte/${id}`))} className={`hover:underline underline-offset-4 ${className}`}>{children}</a>;
}

// ─── Heute für dich eingeplant ────────────────────────────────────────────────
export function TodayPlan({ week, absences }: { week: ResourceAllocation[]; absences: Absence[] }) {
    const { t } = useTranslation();
    const { currentUser, projects, employees, timeEntries } = useApp();
    const today = new Date();
    const dayIdx = (today.getDay() + 6) % 7;
    const monday = mondayOf(today);
    const day = DAYS[dayIdx]; // am Wochenende undefined

    const rows = day ? week.filter(a => Number(a[day]) > 0 || a.scope_open).sort((a, b) => Number(b[day]) - Number(a[day])) : [];
    const plan = day && currentUser
        ? buildWeek(currentUser, week, absences, DAYS.map((_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)))[dayIdx]
        : null;
    const booked = timeEntries.filter(e => e.date.slice(0, 10) === isoLocal(today)).reduce((s, e) => s + (Number(e.hours) || 0), 0);

    return (
        <>
            <Scroll>
                {rows.length === 0 ? <Empty>{t('dashboard.nothingToday')}</Empty> : rows.map(a => {
                    const p = projects.find(x => x.id === a.project_id);
                    const mine = (p?.todos ?? []).filter(x => x.assigned_to === currentUser?.id);
                    const by = employees.find(e => e.id === (a.assigned_by || p?.project_manager_id));
                    const sub = [by && by.id !== currentUser?.id && by.name, a.comment || a.task_description, mine.length > 0 && t('dashboard.todos', { done: mine.filter(x => x.is_done).length, total: mine.length })].filter(Boolean);
                    return (
                        <div key={a.id} className={ROW}>
                            <span className={`w-2 h-2 rounded-full shrink-0 ${projectColor(a.project_id)}`} />
                            <span className="flex-1 min-w-0">
                                <ProjectLink id={a.project_id} className="block truncate text-[14px] font-semibold text-text-primary">{[p?.clients?.name, p?.title].filter(Boolean).join(' · ') || '–'}</ProjectLink>
                                {sub.length > 0 && <span className="block truncate text-[12px] text-text-muted mt-0.5">{sub.join(' · ')}</span>}
                            </span>
                            <span className="text-[14px] font-semibold text-text-primary tabular-nums whitespace-nowrap">
                                {Number(a[day]) > 0 ? `${fmtHours(Number(a[day]))} h` : <span className="font-normal text-[12px] text-text-muted">{t('resources.scopeOpen')}</span>}
                            </span>
                        </div>
                    );
                })}
            </Scroll>
            {plan && (plan.planned > 0 || booked > 0) && (
                <div className="flex flex-wrap items-center gap-x-10 gap-y-3 mt-4 px-6 py-4 rounded-2xl bg-subtle">
                    <div>
                        <p className="flex items-baseline gap-3">
                            <span className="text-[22px] font-semibold leading-none text-text-primary tabular-nums">{fmtHours(plan.planned)} h</span>
                            {plan.over
                                ? <span className="text-[13px] text-danger-text">{t('dashboard.overTarget', { hours: fmtHours(plan.planned - plan.capacity) })}</span>
                                : plan.capacity > plan.planned && <span className="text-[13px] text-text-muted">{t('dashboard.freeHours', { hours: fmtHours(plan.capacity - plan.planned) })}</span>}
                        </p>
                    </div>
                    <div className="flex-1 min-w-[160px]">
                        <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-default)' }}>
                            <div className={`h-full rounded-full ${plan.over ? 'bg-danger' : 'bg-text-primary'}`} style={{ width: `${plan.capacity > 0 ? Math.min(100, (plan.planned / plan.capacity) * 100) : 100}%` }} />
                        </div>
                        <p className="mt-2 text-[12px] text-text-muted tabular-nums">{t('dashboard.alreadyBooked', { hours: fmtHours(booked) })}</p>
                    </div>
                </div>
            )}
        </>
    );
}

// ─── Termine heute ────────────────────────────────────────────────────────────
export function TodayEvents({ events }: { events: DayEvent[] }) {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const { syncErrors } = useCalendarData();
    const now = useNow(false);
    const time = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
    return (
        <>
            <Scroll>
                {events.length === 0 ? <Empty>{t('dashboard.noEvents')}</Empty> : events.map(e => {
                    const minutes = Math.round((e.end.getTime() - e.start.getTime()) / 60000);
                    const past = !e.allDay && e.end.getTime() < now;
                    const sub = [e.place, !e.allDay && minutes > 0 && (minutes < 60 ? t('dashboard.minutes', { count: minutes }) : `${fmtHours(minutes / 60)} h`)].filter(Boolean).join(' · ');
                    return (
                        <div key={e.id} className={`flex items-stretch gap-4 py-2.5 ${past ? 'opacity-50' : ''}`}>
                            <span className="w-14 shrink-0 pt-0.5 text-[12px] text-text-muted tabular-nums">{e.allDay ? t('dashboard.allDay') : time(e.start)}</span>
                            <span className="w-[3px] shrink-0 rounded-full bg-info" />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[14px] text-text-primary" title={e.title}>{e.title}</span>
                                {sub && <span className="block truncate text-[12px] text-text-muted mt-0.5">{sub}</span>}
                            </span>
                            {e.url && /^https?:\/\//i.test(e.url) && <a href={e.url} target="_blank" rel="noreferrer" className="side-icon-btn" title={e.url} aria-label={e.title}><Video size={15} /></a>}
                        </div>
                    );
                })}
                {syncErrors.length > 0 && <p className="mt-2 text-[12px] text-warning-text">{t('dashboard.syncError')}</p>}
            </Scroll>
            <button onClick={() => router.push('/kalender')} className="btn-secondary w-full justify-center mt-4">{t('dashboard.openCalendar')}</button>
        </>
    );
}

// ─── Aufgaben ─────────────────────────────────────────────────────────────────
export function TaskList({ tasks, actions, onOpen }: { tasks: Task[]; actions: TaskActions; onOpen: (t: Todo) => void }) {
    const { t } = useTranslation();
    const router = useRouter();
    return (
        <>
            <Scroll>
                {tasks.length === 0 ? <Empty>{t('tasks.empty')}</Empty> : tasks.map(x => {
                    const done = actions.isDone(x);
                    return (
                        <div key={x.id} className={ROW}>
                            <TaskCheck done={done} onClick={() => actions.toggle(x)} />
                            <button onClick={() => onOpen(x)} className="flex-1 min-w-0 text-left">
                                <span className={`block truncate text-[14px] ${done ? 'text-text-placeholder line-through' : 'text-text-primary'}`}>{x.title}</span>
                                <span className="block truncate text-[12px] text-text-muted mt-0.5">{x.project?.title ?? t('tasks.private')}</span>
                            </button>
                            <span className="text-[13px] whitespace-nowrap"><Due task={x} done={done} /></span>
                        </div>
                    );
                })}
            </Scroll>
            <button onClick={() => router.push('/aufgaben#neu')} className="mt-3 self-start text-[13px] text-text-muted hover:text-text-primary transition-colors">+ {t('tasks.task')}</button>
        </>
    );
}

// ─── Team heute ───────────────────────────────────────────────────────────────
export function TeamToday({ absences }: { absences: Absence[] }) {
    const { t, i18n } = useTranslation();
    const { employees, currentUser } = useApp();
    const today = new Date();
    const order = { absent: 0, homeoffice: 1, free: 2, office: 3 };
    const team = employees.filter(e => e.id !== currentUser?.id)
        .map(e => ({ e, s: teamStatus(e, absences, today) }))
        .sort((a, b) => order[a.s.kind] - order[b.s.kind] || a.e.name.localeCompare(b.e.name));

    const label = ({ kind, absence, partly }: ReturnType<typeof teamStatus>) => {
        if (kind === 'office') return t('dashboard.office');
        if (kind === 'homeoffice') return t('dashboard.homeoffice');
        if (kind === 'free' || !absence) return t('dashboard.freeToday');
        const what = t(`dashboard.${absence.type}`);
        if (partly) return t('dashboard.partly', { what });
        if (absence.end_date.slice(0, 10) <= isoLocal(today)) return what;
        const end = parseIsoLocal(absence.end_date);
        const near = end.getTime() - today.getTime() < 6 * 86400000;
        return t('dashboard.until', { what, date: end.toLocaleDateString(i18n.language, near ? { weekday: 'short' } : { day: 'numeric', month: 'short' }) });
    };
    const color = { office: 'text-success-text', homeoffice: 'text-text-muted', free: 'text-text-muted', absent: 'text-warning-text' };

    return (
        <Scroll>
            {team.length === 0 ? <Empty>{t('dashboard.noTeam')}</Empty> : (
                <ul className="space-y-4">
                    {team.map(({ e, s }) => (
                        <li key={e.id} className="flex items-center gap-3 text-[14px]">
                            <UserAvatar src={e.avatar_url} name={e.name} initials={e.initials} size="sm" />
                            <span className="flex-1 truncate text-text-primary">{e.name}</span>
                            <span className={`text-[13px] whitespace-nowrap ${color[s.kind]}`}>{label(s)}</span>
                        </li>
                    ))}
                </ul>
            )}
        </Scroll>
    );
}

// ─── Meine Woche ──────────────────────────────────────────────────────────────
export function MyWeekCard({ week }: { week: ResourceAllocation[] }) {
    const { t, i18n } = useTranslation();
    const { projects } = useApp();
    const monday = mondayOf(new Date());
    const rows = week.filter(a => allocTotal(a) > 0 || a.scope_open);
    if (!rows.length) return <Empty>{t('dashboard.nothingWeek')}</Empty>;
    return (
        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
            <table className="w-full min-w-[520px] table-fixed text-[13px]">
                <thead>
                    <tr className="text-[11px] font-semibold uppercase text-text-muted">
                        <th className="text-left pb-3">{t('projects.project')}</th>
                        {DAYS.map((d, i) => <th key={d} className="w-14 pb-3 text-center">{new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i).toLocaleDateString(i18n.language, { weekday: 'short' })}</th>)}
                        <th className="w-14 pb-3 text-right">{t('resources.sum')}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(a => (
                        <tr key={a.id}>
                            <td className="py-1.5 pr-4"><ProjectLink id={a.project_id} className="block truncate text-text-primary">{projects.find(p => p.id === a.project_id)?.title ?? '–'}</ProjectLink></td>
                            {DAYS.map(d => <td key={d} className="px-0.5 py-1.5"><span className={`hour-cell ${Number(a[d]) ? 'filled' : ''}`}>{Number(a[d]) ? fmtHours(Number(a[d])) : ''}</span></td>)}
                            <td className="text-right font-semibold text-text-primary tabular-nums" title={a.scope_open ? t('resources.scopeOpen') : undefined}>{allocTotal(a) ? fmtHours(allocTotal(a)) : '?'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ─── Deadlines und Favoriten ──────────────────────────────────────────────────
export function Deadlines() {
    const { t, i18n } = useTranslation();
    const { projects } = useApp();
    // Überfällige bleiben sichtbar, solange das Projekt offen ist.
    const list = projects.filter(p => p.deadline && !CLOSED_STATUS.includes(p.status)).sort((a, b) => a.deadline!.localeCompare(b.deadline!)).slice(0, 12);
    return (
        <Scroll>
            {list.length === 0 ? <Empty>{t('dashboard.noDeadlines')}</Empty> : list.map(p => (
                <div key={p.id} className={ROW}>
                    <span className="flex-1 min-w-0">
                        <ProjectLink id={p.id} className="block truncate text-[14px] text-text-primary">{p.title}</ProjectLink>
                        <span className="block truncate text-[12px] text-text-muted mt-0.5">{p.clients?.name}</span>
                    </span>
                    <span className={`text-[13px] whitespace-nowrap ${getDeadlineColorClass(p.deadline!)}`}>{parseIsoLocal(p.deadline!).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}</span>
                </div>
            ))}
        </Scroll>
    );
}

export function Favorites() {
    const { t } = useTranslation();
    const { projects, currentUser } = useApp();
    const ids = currentUser?.dashboard_config?.favoriteProjectIds ?? [];
    const list = projects.filter(p => ids.includes(p.id));
    return (
        <Scroll>
            {list.length === 0 ? <Empty>{t('dashboard.noFavorites')}</Empty> : list.map(p => (
                <div key={p.id} className={ROW}>
                    <span className="min-w-0">
                        <ProjectLink id={p.id} className="block truncate text-[14px] text-text-primary">{p.title}</ProjectLink>
                        <span className="block truncate text-[12px] text-text-muted mt-0.5">{p.clients?.name}</span>
                    </span>
                </div>
            ))}
        </Scroll>
    );
}

// ─── Heute gebucht ────────────────────────────────────────────────────────────
export function BookedToday() {
    const { t } = useTranslation();
    const { timeEntries, currentUser, projects, fetchData } = useApp();
    const [modal, setModal] = useState<{ entry?: TimeEntry } | null>(null);
    const list = timeEntries.filter(e => e.date.slice(0, 10) === isoLocal(new Date()));
    const total = list.reduce((s, e) => s + (Number(e.hours) || 0), 0);
    return (
        <>
            <Scroll>
                {list.length === 0 ? <Empty>{t('dashboard.noBookings')}</Empty> : list.map(e => (
                    <button key={e.id} onClick={() => setModal({ entry: e })} className={`${ROW} w-full text-left`}>
                        <span className="flex-1 min-w-0">
                            <span className="block truncate text-[14px] text-text-primary">{e.projects?.title || t('dashboard.internal')}</span>
                            {e.description && <span className="block truncate text-[12px] text-text-muted mt-0.5">{e.description}</span>}
                        </span>
                        <span className="text-[14px] font-semibold text-text-primary tabular-nums">{fmtHours(Number(e.hours))} h</span>
                    </button>
                ))}
            </Scroll>
            <div className="flex items-center justify-between gap-3 mt-4">
                <span className="text-[13px] text-text-muted">{t('dashboard.total')} <span className="ml-1 font-semibold text-text-primary tabular-nums">{fmtHours(total)} h</span></span>
                <button onClick={() => setModal({})} className="btn-secondary h-9 py-0"><Plus size={14} /> {t('dashboard.book')}</button>
            </div>
            {currentUser && (
                <TimeEntryModal
                    isOpen={!!modal} onClose={() => setModal(null)} currentUser={currentUser} projects={projects} entryToEdit={modal?.entry}
                    onEntryCreated={() => { fetchData(); setModal(null); }}
                />
            )}
        </>
    );
}

// ─── Stempeluhr ───────────────────────────────────────────────────────────────
export function ClockCard() {
    const { t, i18n } = useTranslation();
    const { currentUser, attendanceToday, openAttendance, shiftStatus, startShift, pauseShift, resumeShift, stopShift, fetchData } = useApp();
    const now = useNow(!!openAttendance);
    const [editing, setEditing] = useState<AttendanceEntry | null>(null);
    const sessions = useMemo(() => {
        const today = isoLocal(new Date());
        return attendanceToday.filter(e => isoLocal(new Date(e.clock_in)) === today).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
    }, [attendanceToday]);
    const seconds = Math.floor(sessions.reduce((s, e) => s + attendanceHours(e, new Date(now)), 0) * 3600);
    const hms = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
    const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) : '…');
    const idle = shiftStatus === 'idle';
    const running = shiftStatus === 'running';

    return (
        <>
            <Scroll>
                <p className="flex items-center gap-2 text-[12px] text-text-muted">
                    <span className={`w-2 h-2 rounded-full ${running ? 'bg-success' : idle ? 'bg-text-placeholder' : 'bg-warning'}`} />
                    {t(running ? 'clock.running' : idle ? 'clock.idle' : 'clock.paused', { time: hm(sessions[0]?.clock_in ?? openAttendance?.clock_in ?? null) })}
                </p>
                <p className="mt-2 text-[32px] font-semibold leading-none tabular-nums text-text-primary">{hms}</p>
                {sessions.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-5">
                        {buildAttendanceSegments(sessions).map((s, i) => (s.type === 'work' ? (
                            <button
                                key={i}
                                onClick={() => setEditing(s.session!)}
                                title={[t('dashboard.editSession'), correctionTitle(s.session!, t, i18n.language)].filter(Boolean).join(' · ')}
                                className="filter-pill tabular-nums gap-1.5"
                            >
                                {hm(s.start)}–{hm(s.end)}
                                {s.session!.corrected_at && <span className="text-text-muted">· {t('clock.correct.marker')}</span>}
                                <Pencil size={11} className="text-text-muted" aria-hidden />
                            </button>
                        ) : (
                            <span key={i} className="inline-flex items-center gap-1 h-8 text-[12px] text-text-muted tabular-nums"><Pause size={10} /> {hm(s.start)}–{hm(s.end)}</span>
                        )))}
                    </div>
                )}
            </Scroll>
            <div className="flex gap-2 mt-4">
                {idle
                    ? <button onClick={() => startShift()} className="btn-dark h-9 px-4"><Play size={13} fill="currentColor" /> {t('clock.in')}</button>
                    : (
                        <>
                            <button onClick={running ? pauseShift : resumeShift} className="btn-dark h-9 px-4">
                                {running ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />} {t(running ? 'clock.pause' : 'clock.resume')}
                            </button>
                            <button onClick={stopShift} className="btn-secondary h-9 py-0"><Square size={12} fill="currentColor" /> {t('clock.out')}</button>
                        </>
                    )}
            </div>
            {currentUser?.organization_id && (
                <AttendanceEntryModal
                    isOpen={!!editing} onClose={() => setEditing(null)} organizationId={currentUser.organization_id} employeeId={currentUser.id} entryToEdit={editing}
                    onSaved={() => { fetchData(); setEditing(null); }}
                />
            )}
        </>
    );
}
