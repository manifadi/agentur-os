'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { Absence, Employee, ResourceAllocation } from '../../types';
import { shownAbsenceType } from '../../utils/absences';
import UserAvatar from '../UI/UserAvatar';
import { ALLOCATION_STATUS, DAYS, DayPlan, allocTotal, buildWeek, fmtHours, parseHours, statusOf } from './shared';

const GRID = 'grid grid-cols-[16px_minmax(110px,1.1fr)_84px_minmax(170px,2fr)_minmax(100px,1fr)_repeat(5,64px)_64px_28px] gap-x-2 items-center';

export interface PlanActions {
    onUpdate: (id: string, patch: Partial<ResourceAllocation>) => void;
    onAssign: (employeeId: string) => void;
    onDelete: (id: string) => void;
    onToggleHomeoffice: (employeeId: string, date: Date, existing: Absence | null) => void;
}

interface Props extends PlanActions {
    people: Employee[];
    employees: Employee[];           // für Namen der Projektleitung
    allocations: ResourceAllocation[];
    absences: Absence[];
    days: Date[];
    todayIso: string;
    isoOf: (d: Date) => string;
    canPlan: boolean;
    currentUserId?: string;
}

export function StatusDot({ value }: { value?: string }) {
    const s = statusOf(value);
    return (
        <span
            className="block w-2 h-2 rounded-full shrink-0"
            style={{ background: s.color, boxShadow: s.color === 'transparent' ? 'inset 0 0 0 1.5px var(--text-placeholder)' : undefined }}
        />
    );
}

function StatusSelect({ value, canPlan, onChange }: { value?: string; canPlan: boolean; onChange: (v: string) => void }) {
    const { t } = useTranslation();
    const label = t(statusOf(value).i18n);
    return (
        <span className="relative flex items-center justify-center w-4 h-8" title={label}>
            <StatusDot value={value} />
            {canPlan && (
                <select
                    aria-label={label}
                    value={statusOf(value).value}
                    onChange={e => onChange(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                >
                    {ALLOCATION_STATUS.map(s => <option key={s.value} value={s.value}>{t(s.i18n)}</option>)}
                </select>
            )}
        </span>
    );
}

function HourCell({ value, label, canPlan, onSave }: { value: number; label: string; canPlan: boolean; onSave: (v: number) => void }) {
    const { t } = useTranslation();
    const shown = value ? fmtHours(value) : '';
    const [draft, setDraft] = useState(shown);
    const focused = useRef(false);
    // Live-Updates anderer übernehmen, aber nicht mitten in der Eingabe.
    useEffect(() => { if (!focused.current) setDraft(shown); }, [shown]);

    if (!canPlan) return <span className={`hour-cell ${value ? 'filled' : ''}`}>{shown}</span>;
    return (
        <input
            type="text"
            inputMode="decimal"
            aria-label={label}
            className={`hour-cell ${value ? 'filled' : ''}`}
            value={draft}
            onFocus={e => { focused.current = true; e.target.select(); }}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') { setDraft(shown); setTimeout(() => (document.activeElement as HTMLElement)?.blur(), 0); }
            }}
            onBlur={() => {
                focused.current = false;
                const next = parseHours(draft);
                if (next === null) { setDraft(shown); toast.error(t('resources.hoursInvalid')); return; }
                setDraft(next ? fmtHours(next) : '');
                if (next !== value) onSave(next);
            }}
        />
    );
}

function NoteField({ value, canPlan, onSave }: { value: string; canPlan: boolean; onSave: (v: string) => void }) {
    const { t } = useTranslation();
    const [draft, setDraft] = useState(value);
    const focused = useRef(false);
    useEffect(() => { if (!focused.current) setDraft(value); }, [value]);

    if (!canPlan) return value ? <div className="text-[12px] truncate text-text-muted">{value}</div> : null;
    return (
        <input
            value={draft}
            placeholder={t('resources.addNote')}
            aria-label={t('resources.notePlaceholder')}
            onFocus={() => { focused.current = true; }}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={() => { focused.current = false; if (draft.trim() !== value) onSave(draft.trim()); }}
            className={`block w-full text-[12px] text-text-muted ${value ? '' : 'h-0 opacity-0 group-hover:h-4 group-hover:opacity-100 focus:h-4 focus:opacity-100 transition-all'}`}
        />
    );
}

function JobRow({ alloc, week, pm, canPlan, onUpdate, onDelete }: {
    alloc: ResourceAllocation; week: DayPlan[]; pm?: Employee; canPlan: boolean;
} & Pick<PlanActions, 'onUpdate' | 'onDelete'>) {
    const { t, i18n } = useTranslation();
    const total = allocTotal(alloc);
    const title = alloc.projects?.title ?? '–';

    return (
        <div className={`${GRID} group min-h-[52px] py-1.5 mx-6`} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            <StatusSelect value={alloc.allocation_status} canPlan={canPlan} onChange={v => onUpdate(alloc.id, { allocation_status: v })} />
            <span className="text-[13px] truncate text-text-primary" title={alloc.projects?.clients?.name}>{alloc.projects?.clients?.name ?? '–'}</span>
            <span className="text-[12px] truncate text-text-muted tabular-nums">{alloc.projects?.job_number || '–'}</span>
            <div className="min-w-0 pr-2">
                <Link href={`/projekte/${alloc.project_id}`} className="block text-[13px] truncate text-text-primary hover:underline" title={title}>{title}</Link>
                <NoteField value={alloc.task_description ?? ''} canPlan={canPlan} onSave={v => onUpdate(alloc.id, { task_description: v })} />
            </div>
            <span className="flex items-center gap-2 min-w-0">
                {pm && <><UserAvatar src={pm.avatar_url} name={pm.name} initials={pm.initials} size="xs" /><span className="text-[12px] truncate text-text-secondary">{pm.name.split(' ')[0]}</span></>}
            </span>

            {alloc.scope_open && !total ? (
                <button
                    disabled={!canPlan}
                    onClick={() => onUpdate(alloc.id, { scope_open: false })}
                    title={canPlan ? t('resources.enterHours') : undefined}
                    className="col-span-5 h-8 rounded-lg text-[12px] text-text-muted enabled:hover:text-text-primary transition-colors"
                    style={{ border: '1px dashed var(--border-strong)' }}
                >
                    {t('resources.scopeOpen')}
                </button>
            ) : DAYS.map((day, i) => {
                const value = Number(alloc[day]) || 0;
                if (week[i].blocked && !value) return <span key={day} className="hour-cell blocked" />;
                return (
                    <HourCell
                        key={day}
                        value={value}
                        canPlan={canPlan}
                        label={`${title}, ${week[i].date.toLocaleDateString(i18n.language, { weekday: 'long' })}`}
                        onSave={v => onUpdate(alloc.id, { [day]: v })}
                    />
                );
            })}

            <span className="text-[13px] text-right tabular-nums text-text-secondary whitespace-nowrap">
                {total ? `${fmtHours(total)} h` : canPlan && !alloc.scope_open ? (
                    <button
                        onClick={() => onUpdate(alloc.id, { scope_open: true })}
                        title={t('resources.markScopeOpen')}
                        aria-label={t('resources.markScopeOpen')}
                        className="px-1.5 rounded-md text-text-placeholder hover:text-text-primary hover:bg-hover"
                    >
                        ?
                    </button>
                ) : '–'}
            </span>
            {canPlan ? (
                <button
                    onClick={() => onDelete(alloc.id)}
                    title={t('resources.remove')} aria-label={`${t('resources.remove')}: ${title}`}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-text-muted hover:text-danger opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                >
                    <X size={14} />
                </button>
            ) : <span />}
        </div>
    );
}

function Utilization({ planned, target }: { planned: number; target: number }) {
    const pct = target > 0 ? Math.round((planned / target) * 100) : planned > 0 ? 100 : 0;
    const over = planned > target;
    return (
        <span
            className="inline-flex items-center justify-center h-6 min-w-[52px] px-3 rounded-full text-[12px] font-semibold tabular-nums"
            style={over
                ? { background: 'var(--color-danger-subtle)', color: 'var(--color-danger-text)' }
                : { background: 'var(--bg-hover)', color: 'var(--text-secondary)' }}
        >
            {pct} %
        </span>
    );
}

export default function TeamWeek(props: Props) {
    const { people, employees, allocations, absences, days, todayIso, isoOf, canPlan, currentUserId, onUpdate, onAssign, onDelete, onToggleHomeoffice } = props;
    const { t, i18n } = useTranslation();
    const viewer = employees.find(e => e.id === currentUserId);
    const absenceLabel = (a: Absence) => t(`absences.type.${shownAbsenceType(a, viewer, employees)}`);
    const byId = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);

    // Anfangs ist eine Person offen: man selbst, sonst die erste der Liste.
    const [toggled, setToggled] = useState<Record<string, boolean>>({});
    const initialId = people.some(p => p.id === currentUserId) ? currentUserId : people[0]?.id;

    if (!people.length) return <div className="card empty-state"><div className="empty-state-title">{t('resources.noPeople')}</div></div>;

    return (
        <div className="space-y-4">
            {people.map(person => {
                const jobs = allocations.filter(a => a.employee_id === person.id);
                const week = buildWeek(person, jobs, absences, days);
                const planned = week.reduce((s, d) => s + d.planned, 0);
                const target = week.reduce((s, d) => s + d.capacity, 0);
                const open = toggled[person.id] ?? person.id === initialId;
                const canHomeoffice = canPlan || person.id === currentUserId;

                return (
                    <section key={person.id} className="card">
                        <button
                            onClick={() => setToggled(x => ({ ...x, [person.id]: !open }))}
                            aria-expanded={open}
                            className="w-full flex items-center gap-4 px-7 py-4 text-left hover:bg-hover/40 transition-colors"
                        >
                            <UserAvatar src={person.avatar_url} name={person.name} initials={person.initials} size="md" />
                            <span className="flex-1 min-w-0">
                                <span className="block text-[15px] font-semibold truncate text-text-primary">{person.name}</span>
                                <span className="block text-[12px] truncate text-text-muted">
                                    {[person.job_title, t('resources.jobs', { count: jobs.length })].filter(Boolean).join(' · ')}
                                </span>
                            </span>
                            {open ? (
                                <span className="hidden sm:block text-[13px] text-text-muted tabular-nums">
                                    {t('resources.hoursOf', { hours: fmtHours(planned), target: fmtHours(target) })}
                                </span>
                            ) : (
                                <span className="hidden lg:flex items-center gap-5">
                                    {week.map(d => (
                                        <span key={isoOf(d.date)} className="w-[50px] text-center">
                                            {d.blocked && d.absence
                                                ? <span className="block text-[11px] text-text-muted truncate" title={absenceLabel(d.absence)}>{absenceLabel(d.absence)}</span>
                                                : <>
                                                    <span className="block text-[13px] tabular-nums text-text-secondary">{d.planned ? fmtHours(d.planned) : '–'}</span>
                                                    <span className="block h-1 mt-1 rounded-full overflow-hidden" style={{ background: 'var(--bg-hover)' }}>
                                                        <span className="block h-full rounded-full" style={{
                                                            width: `${d.capacity > 0 ? Math.min(100, (d.planned / d.capacity) * 100) : d.planned ? 100 : 0}%`,
                                                            background: d.over ? 'var(--color-danger)' : 'var(--text-secondary)',
                                                        }} />
                                                    </span>
                                                </>}
                                        </span>
                                    ))}
                                </span>
                            )}
                            <Utilization planned={planned} target={target} />
                            {open ? <ChevronUp size={16} className="text-text-muted shrink-0" /> : <ChevronDown size={16} className="text-text-muted shrink-0" />}
                        </button>

                        {open && (
                            <div className="overflow-x-auto" style={{ borderTop: '1px solid var(--border-default)' }}>
                                <div className="min-w-[1000px]">
                                    <div className={`${GRID} px-6 h-[52px] text-[11px] font-semibold uppercase text-text-muted`} style={{ borderBottom: '1px solid var(--border-default)' }}>
                                        <span />
                                        <span>{t('resources.client')}</span>
                                        <span>{t('resources.job')}</span>
                                        <span>{t('resources.project')}</span>
                                        <span>{t('resources.pm')}</span>
                                        {week.map(d => {
                                            const homeoffice = d.absence?.type === 'home_office';
                                            const note = d.absence ? absenceLabel(d.absence) : '';
                                            return (
                                                <span key={isoOf(d.date)} className="group/day text-center leading-tight">
                                                    <span className={isoOf(d.date) === todayIso ? 'text-text-primary font-bold' : ''}>
                                                        {d.date.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')} {d.date.getDate()}
                                                    </span>
                                                    {canHomeoffice && (homeoffice || !d.absence) ? (
                                                        <button
                                                            onClick={() => onToggleHomeoffice(person.id, d.date, homeoffice ? d.absence : null)}
                                                            title={t(homeoffice ? 'resources.removeHomeoffice' : 'resources.setHomeoffice')}
                                                            className={`block w-full text-[10px] font-normal normal-case hover:text-text-primary ${homeoffice ? '' : 'opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100'}`}
                                                        >
                                                            {homeoffice ? note : '+ HO'}
                                                        </button>
                                                    ) : <span className="block text-[10px] font-normal normal-case truncate" title={note}>{note || ' '}</span>}
                                                </span>
                                            );
                                        })}
                                        <span className="text-right">{t('resources.sum')}</span>
                                        <span />
                                    </div>

                                    {jobs.map(a => (
                                        <JobRow
                                            key={a.id} alloc={a} week={week} canPlan={canPlan}
                                            pm={a.projects?.project_manager_id ? byId.get(a.projects.project_manager_id) : undefined}
                                            onUpdate={onUpdate} onDelete={onDelete}
                                        />
                                    ))}

                                    {canPlan && (
                                        <button onClick={() => onAssign(person.id)} className="flex items-center gap-2 h-12 pl-12 pr-6 text-[13px] text-text-muted hover:text-text-primary transition-colors">
                                            <Plus size={14} /> {t('resources.assign')}
                                        </button>
                                    )}

                                    <div className={`${GRID} px-6 h-[52px] text-[13px] font-bold text-text-primary`} style={{ borderTop: '1px solid var(--border-default)' }}>
                                        <span />
                                        <span className="col-span-4">{t('resources.sum')}</span>
                                        {week.map(d => (
                                            <span
                                                key={isoOf(d.date)}
                                                className="mx-auto inline-flex items-center justify-center h-[26px] min-w-[52px] px-2 rounded-full tabular-nums"
                                                style={d.over ? { background: 'var(--color-danger-subtle)', color: 'var(--color-danger-text)' } : undefined}
                                            >
                                                {d.planned ? fmtHours(d.planned) : '–'}
                                            </span>
                                        ))}
                                        <span className="text-right tabular-nums whitespace-nowrap">{fmtHours(planned)} h</span>
                                        <span />
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
