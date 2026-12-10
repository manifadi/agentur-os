import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Absence, AbsenceType, Employee } from '../../types';
import { holidaysInMonth, monthBars, shownAbsenceType } from '../../utils/absences';
import { isoLocal } from '../../utils/date';
import UserAvatar from '../UI/UserAvatar';
import { ABSENCE_STYLE } from './styles';

const LANE = 30;

/** Monat im Überblick: eine Zeile pro Person, ein Balken pro Abwesenheit. */
export default function MonthTimeline({ month, employees, absences, viewer, country, state, onPickDay }: {
    month: Date;
    employees: Employee[];
    absences: Absence[];
    viewer: Employee;
    country: string;
    state: string | null;
    onPickDay: (iso: string) => void;
}) {
    const { t, i18n } = useTranslation();
    const [showAll, setShowAll] = useState(false);
    const year = month.getFullYear();
    const m = month.getMonth();
    const count = new Date(year, m + 1, 0).getDate();
    const days = Array.from({ length: count }, (_, i) => new Date(year, m, i + 1));
    const todayIso = isoLocal(new Date());
    const holidays = useMemo(() => holidaysInMonth(year, m, country, state), [year, m, country, state]);

    const rows = useMemo(() => [...employees]
        .sort((a, b) => Number(b.id === viewer.id) - Number(a.id === viewer.id) || a.name.localeCompare(b.name))
        .map(e => ({ e, bars: monthBars(absences.filter(a => a.employee_id === e.id), year, m) })),
    [employees, absences, viewer.id, year, m]);
    const isQuiet = (r: typeof rows[number]) => r.bars.length === 0 && r.e.id !== viewer.id;
    const quiet = rows.filter(isQuiet).length;
    const visible = showAll ? rows : rows.filter(r => !isQuiet(r));

    const typeOf = (a: Absence) => shownAbsenceType(a, viewer, employees);
    const types = (Object.keys(ABSENCE_STYLE) as AbsenceType[]).filter(k => rows.some(r => r.bars.some(b => typeOf(b.absence) === k)));
    const hasRequests = rows.some(r => r.bars.some(b => b.absence.status === 'requested'));

    const dayBackground = (d: Date) => isoLocal(d) === todayIso ? 'var(--brand-subtle)'
        : holidays.has(d.getDate()) ? 'var(--bg-hover)'
        : d.getDay() % 6 === 0 ? 'repeating-linear-gradient(135deg, var(--bg-hover) 0 4px, transparent 4px 8px)' : undefined;

    return (
        <section aria-label={t('absences.title')}>
            {(types.length > 0 || hasRequests) && (
                <div className="flex flex-wrap gap-x-6 gap-y-2 mb-5 text-[12px] text-text-muted">
                    {types.map(k => (
                        <span key={k} className="inline-flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ background: ABSENCE_STYLE[k].dot }} />{t(`absences.type.${k}`)}
                        </span>
                    ))}
                    {hasRequests && (
                        <span className="inline-flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full border border-dashed border-text-muted" />{t('absences.status.requested')}
                        </span>
                    )}
                </div>
            )}
            <div className="card">
                <div className="overflow-x-auto custom-scrollbar">
                    <div className="min-w-[1080px]">
                        <div className="flex h-14 items-stretch border-b border-default">
                            <div className="w-52 shrink-0 sticky left-0 z-20 bg-surface" />
                            {days.map(d => {
                                const today = isoLocal(d) === todayIso;
                                const free = d.getDay() % 6 === 0 || holidays.has(d.getDate());
                                return (
                                    <div key={d.getDate()} title={holidays.get(d.getDate())} className={`flex-1 flex flex-col items-center justify-center text-[11px] tabular-nums ${free && !today ? 'text-text-placeholder' : 'text-text-muted'}`}>
                                        <span>{d.toLocaleDateString(i18n.language, { weekday: 'narrow' })}</span>
                                        <span className={today ? 'px-1.5 rounded-md font-semibold' : ''} style={today ? { background: 'var(--ink-surface)', color: 'var(--ink-text)' } : undefined}>{d.getDate()}</span>
                                    </div>
                                );
                            })}
                        </div>
                        {visible.map(({ e, bars }) => {
                            const lanes = Math.max(1, ...bars.map(b => b.lane + 1));
                            const own = e.id === viewer.id;
                            return (
                                <div key={e.id} className="flex border-b border-default last:border-b-0" style={{ height: lanes * LANE + 18 }}>
                                    <div className="w-52 shrink-0 sticky left-0 z-20 bg-surface flex items-center gap-3 pl-7 pr-3">
                                        <UserAvatar src={e.avatar_url} name={e.name} initials={e.initials} size="xs" />
                                        <span className={`text-[13px] truncate text-text-primary ${own ? 'font-semibold' : ''}`}>{e.name}</span>
                                    </div>
                                    <div className="relative flex-1 flex">
                                        {days.map(d => own ? (
                                            <button
                                                key={d.getDate()} type="button" tabIndex={-1}
                                                onClick={() => onPickDay(isoLocal(d))}
                                                aria-label={t('absences.addOn', { date: d.toLocaleDateString(i18n.language) })}
                                                className="flex-1 border-l border-default hover:bg-hover" style={{ background: dayBackground(d) }}
                                            />
                                        ) : <div key={d.getDate()} className="flex-1 border-l border-default" style={{ background: dayBackground(d) }} />)}
                                        {bars.map(({ absence: a, from, to, lane }) => {
                                            const type = typeOf(a);
                                            const asked = a.status === 'requested';
                                            const label = t(`absences.type.${type}`) + (asked ? ` · ${t('absences.status.requested')}` : '');
                                            // Kurze Balken bleiben ohne Text, statt mitten im Wort abzubrechen.
                                            const fits = (to - from + 1) * 28 > label.length * 6.6 + 14;
                                            const style = ABSENCE_STYLE[type];
                                            return (
                                                <div
                                                    key={a.id} title={label} aria-label={`${e.name}: ${label}`} role="img"
                                                    className="absolute z-10 h-6 px-2 rounded-lg flex items-center text-[11px] font-medium overflow-hidden whitespace-nowrap"
                                                    style={{
                                                        left: `calc(${((from - 1) / count) * 100}% + 2px)`,
                                                        width: `calc(${((to - from + 1) / count) * 100}% - 3px)`,
                                                        top: 12 + lane * LANE,
                                                        color: style.text,
                                                        background: asked ? 'var(--bg-surface)' : style.bg,
                                                        border: asked ? `1px dashed ${style.dot}` : undefined,
                                                    }}
                                                >
                                                    {fits && label}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
                {(quiet > 0 || holidays.size > 0) && (
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-7 py-4 border-t border-default text-[12px] text-text-muted">
                        <span>{Array.from(holidays).map(([d, name]) => `${new Date(year, m, d).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })} ${name}`).join(' · ')}</span>
                        {quiet > 0 && (
                            <button type="button" onClick={() => setShowAll(v => !v)} className="hover:text-text-primary transition-colors">
                                {showAll ? t('absences.hideQuiet') : t('absences.showQuiet', { count: quiet })}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}
