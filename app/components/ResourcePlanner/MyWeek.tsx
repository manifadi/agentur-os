'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Check, Play } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { Absence, ABSENCE_TYPE_LABEL, Employee, ResourceAllocation, Todo } from '../../types';
import { DAYS, allocTotal, buildWeek, fmtHours } from './shared';
import { StatusDot } from './TeamWeek';

// „Meine Woche": was die Projektleitung für mich eingeplant hat. Nur lesen —
// man plant sich nicht selbst ein — plus eigene To-dos und der Projekt-Timer.
export default function MyWeek({ me, employees, allocations, absences, days, todayIso, isoOf }: {
    me: Employee; employees: Employee[]; allocations: ResourceAllocation[]; absences: Absence[];
    days: Date[]; todayIso: string; isoOf: (d: Date) => string;
}) {
    const { t, i18n } = useTranslation();
    const { projectTimer, startProjectTimer, openTimerBooking, projects, setProjects } = useApp();
    const [openId, setOpenId] = useState<string | null>(null);

    const jobs = allocations
        .filter(a => a.employee_id === me.id)
        .sort((a, b) => allocTotal(b) - allocTotal(a));
    const week = buildWeek(me, jobs, absences, days);
    const planned = week.reduce((s, d) => s + d.planned, 0);
    const target = week.reduce((s, d) => s + d.capacity, 0);
    const activeId = openId ?? jobs[0]?.id;
    const dayName = (d: Date) => d.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '');
    const nameOf = (id?: string | null) => employees.find(e => e.id === id)?.name.split(' ')[0];

    const toggleTodo = async (todo: Todo) => {
        const patch = (is_done: boolean) => setProjects(projects.map(p => p.id === todo.project_id
            ? { ...p, todos: p.todos?.map(x => (x.id === todo.id ? { ...x, is_done } : x)) } : p));
        patch(!todo.is_done);
        const { error } = await supabase.from('todos').update({ is_done: !todo.is_done }).eq('id', todo.id);
        if (error) { patch(todo.is_done); toast.error(t('resources.saveError')); }
    };

    return (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] items-start">
            <section className="card p-4">
                <h2 className="flex items-baseline gap-3 px-3 pt-3 pb-4">
                    <span className="text-[15px] font-semibold text-text-primary">{t('resources.plannedForYou')}</span>
                    {jobs.length > 0 && <span className="text-[13px] text-text-muted">{t('resources.jobs', { count: jobs.length })}</span>}
                </h2>

                {jobs.length === 0 && <p className="px-3 pb-6 text-[13px] text-text-muted">{t('resources.nothingPlanned')}</p>}

                {jobs.map(job => {
                    const active = job.id === activeId;
                    const total = allocTotal(job);
                    const title = [job.projects?.clients?.name, job.projects?.title].filter(Boolean).join(' · ') || '–';
                    const planner = nameOf(job.assigned_by) ?? nameOf(job.projects?.project_manager_id);
                    const hours = DAYS.map((d, i) => ({ i, h: Number(job[d]) || 0 })).filter(x => x.h > 0);
                    const todos = (job.projects?.todos ?? []).filter(x => x.assigned_to === me.id);
                    const timerHere = projectTimer?.project_id === job.project_id;

                    if (!active) {
                        const when = total
                            ? hours.map(({ i, h }) => `${dayName(days[i])} ${fmtHours(h)} h`).join(' · ')
                            : job.scope_open ? t('resources.scopeOpen') : '';
                        return (
                            <button
                                key={job.id}
                                onClick={() => setOpenId(job.id)}
                                className="w-full flex items-center gap-4 px-5 py-4 text-left rounded-xl hover:bg-hover transition-colors"
                            >
                                <StatusDot value={job.allocation_status} />
                                <span className="flex-1 min-w-0">
                                    <span className="block text-[13px] truncate text-text-primary">{title}</span>
                                    <span className="block text-[12px] truncate text-text-muted mt-0.5">{[planner, when].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="text-[13px] tabular-nums text-text-secondary">{total ? `${fmtHours(total)} h` : '–'}</span>
                            </button>
                        );
                    }

                    return (
                        <article key={job.id} className="rounded-2xl p-5 mb-2" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}>
                            <div className="flex items-start gap-4">
                                <span className="pt-1.5"><StatusDot value={job.allocation_status} /></span>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-[14px] font-semibold text-text-primary">{title}</h3>
                                    <p className="text-[12px] text-text-muted mt-0.5">
                                        {[job.projects?.job_number, planner && t('resources.plannedBy', { name: planner })].filter(Boolean).join(' · ')}
                                    </p>
                                </div>
                                <span className="text-[14px] font-semibold tabular-nums text-text-primary">{total ? `${fmtHours(total)} h` : '–'}</span>
                            </div>

                            <div className="pl-6">
                                {job.scope_open && !total && <p className="text-[12px] text-text-muted mt-3">{t('resources.scopeOpen')}</p>}
                                {hours.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-3">
                                        {hours.map(({ i, h }) => (
                                            <span key={i} className={`filter-pill h-7 px-2.5 ${isoOf(days[i]) === todayIso ? 'active' : ''}`}>{dayName(days[i])} {fmtHours(h)} h</span>
                                        ))}
                                    </div>
                                )}
                                {job.task_description && (
                                    <div className="mt-5">
                                        <div className="section-header-label mb-1.5">{t('resources.notePlaceholder')}</div>
                                        <p className="text-[13px] leading-relaxed text-text-secondary whitespace-pre-wrap">{job.task_description}</p>
                                    </div>
                                )}
                                {todos.length > 0 && (
                                    <div className="mt-5">
                                        <div className="section-header-label mb-1">{t('resources.todos')} · {todos.filter(x => x.is_done).length}/{todos.length}</div>
                                        {todos.map(todo => (
                                            <button key={todo.id} role="checkbox" aria-checked={todo.is_done} onClick={() => toggleTodo(todo)} className="w-full flex items-center gap-2.5 py-1.5 text-left text-[13px]">
                                                <span
                                                    className="w-[18px] h-[18px] rounded-full shrink-0 inline-flex items-center justify-center"
                                                    style={todo.is_done
                                                        ? { background: 'var(--accent)', color: 'var(--accent-text)' }
                                                        : { border: '1.5px solid var(--border-strong)', background: 'var(--bg-surface)' }}
                                                >
                                                    {todo.is_done && <Check size={11} strokeWidth={3} />}
                                                </span>
                                                <span className={todo.is_done ? 'line-through text-text-muted' : 'text-text-primary'}>{todo.title}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                                <div className="flex flex-wrap justify-end gap-2 mt-4">
                                    <button onClick={() => (timerHere ? openTimerBooking() : startProjectTimer(job.project_id))} className="btn-secondary h-9 py-0">
                                        <Play size={11} fill="currentColor" /> {t(timerHere ? 'timer.book' : 'timer.start')}
                                    </button>
                                    <Link href={`/projekte/${job.project_id}`} className="btn-dark h-9">{t('resources.toProject')}</Link>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </section>

            <section className="card p-7">
                <div className="flex items-baseline justify-between mb-5">
                    <h2 className="text-[15px] font-semibold text-text-primary">{t('resources.yourWeek')}</h2>
                    <span className="text-[13px] text-text-muted tabular-nums">{t('resources.hoursOf', { hours: fmtHours(planned), target: fmtHours(target) })}</span>
                </div>
                {week.map(d => (
                    <div key={isoOf(d.date)} className="flex items-center gap-3 py-2.5">
                        <span className={`w-7 text-[13px] ${isoOf(d.date) === todayIso ? 'font-bold text-text-primary' : 'text-text-muted'}`}>{dayName(d.date)}</span>
                        <span className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-hover)' }}>
                            <span className="block h-full rounded-full" style={{
                                width: `${d.capacity > 0 ? Math.min(100, (d.planned / d.capacity) * 100) : d.planned ? 100 : 0}%`,
                                background: d.over ? 'var(--color-danger)' : 'var(--text-secondary)',
                            }} />
                        </span>
                        <span className={`min-w-[56px] text-right text-[13px] tabular-nums ${d.over ? 'font-semibold text-danger-text' : 'text-text-primary'}`}>
                            {d.planned ? `${fmtHours(d.planned)} h` : d.absence && d.blocked ? ABSENCE_TYPE_LABEL[d.absence.type] : '–'}
                        </span>
                    </div>
                ))}
                {planned > target && (
                    <p className="mt-4 pt-4 text-[12px] leading-relaxed text-danger-text" style={{ borderTop: '1px solid var(--border-default)' }}>
                        {t('resources.over', { hours: fmtHours(planned - target) })}
                    </p>
                )}
            </section>
        </div>
    );
}
