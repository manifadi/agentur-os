'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCreateShortcut } from '../hooks/useCreateShortcut';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import ClockBox from '../components/TimeTracking/ClockBox';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import AttendanceEntryModal from '../components/Modals/AttendanceEntryModal';
import { Skeleton } from '../components/UI/Skeleton';
import { TimeEntry, AttendanceEntry } from '../types';
import { addDays, isoLocal, isoWeek, mondayOf } from '../utils/date';
import { clockSummary } from '../utils/clockSummary';
import { useNow } from '../hooks/useNow';
import { usePageTitle } from '../hooks/usePageTitle';
import { dayCapacity, fmtHours } from '../components/ResourcePlanner/shared';
import PeriodNavigator from '../components/UI/PeriodNavigator';
import ProjectTimeCard from '../components/TimeTracking/ProjectTimeCard';
import TimeEntryModal from '../components/Modals/TimeEntryModal';
import ConfirmModal from '../components/Modals/ConfirmModal';

export default function ZeiterfassungPage() {
    const { t, i18n } = useTranslation();
    usePageTitle(t('time.title'));
    const {
        currentUser, projects, attendanceToday, openAttendance,
        shiftStatus, projectTimer, refreshAttendance,
    } = useApp();

    const [date, setDate] = useState(() => new Date());
    const [sessions, setSessions] = useState<AttendanceEntry[] | null>(null);
    const [sessionEdit, setSessionEdit] = useState<AttendanceEntry | null>(null);
    const [failed, setFailed] = useState(false);
    const [entries, setEntries] = useState<TimeEntry[]>([]); // ganze sichtbare Woche
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<TimeEntry | null>(null);
    useCreateShortcut(() => { setEditing(null); setModalOpen(true); });
    const [deleteId, setDeleteId] = useState<string | null>(null);

    const from = isoLocal(mondayOf(date));
    const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i)), [from]); // eslint-disable-line react-hooks/exhaustive-deps
    const to = isoLocal(days[6]);
    const selected = isoLocal(date);
    const userId = currentUser?.id;
    const revision = useRef(0);

    const load = useCallback(async () => {
        if (!userId) return;
        const request = ++revision.current;
        const [bookings, stamps] = await Promise.all([
            supabase.from('time_entries')
            .select('*, projects ( title, job_number, clients(name, logo_url) ), positions:agency_positions ( title )')
            .eq('employee_id', userId).gte('date', from).lte('date', to)
            .order('created_at', { ascending: false }),
            supabase.from('attendance_entries').select('*').eq('employee_id', userId)
                .gte('clock_in', new Date(from + 'T00:00').toISOString())
                .lt('clock_in', addDays(new Date(to + 'T00:00'), 1).toISOString())
                .order('clock_in')
        ]);
        if (revision.current !== request) return;
        setFailed(!!bookings.error || !!stamps.error);
        setSessions(stamps.data ?? []);
        setEntries(bookings.data ?? []);
    }, [userId, from, to]);

    useEffect(() => {
        if (!userId) return;
        setEntries([]);
        setSessions(null);
        setFailed(false);
        load();
        const channel = supabase.channel(`user-time-entries-${userId}-${from}`)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'time_entries', filter: `employee_id=eq.${userId}` }, load)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'attendance_entries', filter: `employee_id=eq.${userId}` }, load)
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [userId, from, load]);

    const daySessions = (sessions || []).filter(row => isoLocal(new Date(row.clock_in)) === selected && row.clock_out);
    const hour = (stamp: string) => new Date(stamp).toLocaleTimeString(i18n.language, {hour:'2-digit', minute:'2-digit', hour12:false});
    const lastAttendance = useRef(attendanceToday);
    useEffect(() => {
        if (lastAttendance.current !== attendanceToday) load();
        lastAttendance.current = attendanceToday;
    }, [attendanceToday, load]);

    // Über den Timer-Dialog gebucht → Timer ist weg. Nicht auf Realtime warten.
    const hadTimer = useRef(false);
    useEffect(() => {
        if (hadTimer.current && !projectTimer) load();
        hadTimer.current = !!projectTimer;
    }, [projectTimer, load]);

    const sumOf = (iso: string) => entries.filter(e => e.date.slice(0, 10) === iso).reduce((s, e) => s + Number(e.hours || 0), 0);
    const weekTotal = entries.reduce((s, e) => s + Number(e.hours || 0), 0);
    const weekTarget = currentUser ? days.reduce((s, _, i) => s + (i >= 5 && currentUser.weekly_schedule?.[i] == null ? 0 : dayCapacity(currentUser, i)), 0) : 0;

    // Arbeitszeit von heute gegen gebuchte Projektzeit: zeigt, was noch fehlt.
    const now = useNow(!!openAttendance);
    const todayIso = isoLocal(new Date(now));
    const { seconds, review } = clockSummary(attendanceToday, now);
    const worked = seconds / 3600;
    const booked = sumOf(todayIso);
    const open = Math.round((worked - booked) * 10) / 10;
    const since = openAttendance && new Date(openAttendance.clock_in).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });

    const confirmDelete = async () => {
        const id = deleteId;
        setDeleteId(null);
        if (!id) return;
        const { error } = await supabase.from('time_entries').delete().eq('id', id);
        if (error) toast.error(t('time.deleteError'));
        load();
    };

    return (
        <div className="page">
            <header className="page-head">
                <h1 className="ds-display">{t('time.title')}</h1>
                <div className="flex flex-wrap items-center gap-2">
                    <PeriodNavigator
                        onPrev={() => setDate(d => addDays(d, -7))} onNext={() => setDate(d => addDays(d, 7))}
                        centerLabel={`KW ${isoWeek(date).week}`} hoverLabel={t('resources.today')}
                        onCenterClick={() => setDate(new Date())} centerMinWidth={112}
                    />
                    <button onClick={() => { setEditing(null); setModalOpen(true); }} className="btn-dark">{t('time.log')}</button>
                </div>
            </header>

            <div className="card flex flex-wrap items-stretch p-3 mb-6">
                {days.map((d, i) => {
                    const iso = isoLocal(d);
                    const sum = sumOf(iso);


                    return (
                        <button
                            key={iso} onClick={() => setDate(d)} aria-pressed={iso === selected}
                            className={`flex-1 min-w-[92px] text-left px-4 py-3 rounded-sm transition-colors hover:bg-hover ${iso === selected ? 'bg-subtle' : ''}`}
                        >
                            <span className={`block text-[12px] ${iso === todayIso ? 'font-semibold text-text-primary' : 'text-text-muted'}`}>
                                {d.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')} {d.getDate()}
                            </span>
                            <span className={`block text-[16px] font-semibold tabular-nums mt-0.5 ${sum ? 'text-text-primary' : 'text-text-placeholder'}`}>{sum ? `${fmtHours(sum)} h` : '–'}</span>
                        </button>
                    );
                })}
                <div className="min-w-[150px] px-6 py-3" style={{ borderLeft: '1px solid var(--border-default)' }}>
                    <span className="block text-[12px] text-text-muted">{t('time.week')}</span>
                    <span className="block text-[16px] font-semibold tabular-nums mt-0.5 text-text-primary">{fmtHours(weekTotal)} / {fmtHours(weekTarget)} h</span>
                </div>
            </div>

            {selected === todayIso && (
                <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-7 py-4 mb-6">
                    <span className={`w-2 h-2 rounded-full ${shiftStatus === 'running' ? 'bg-success' : shiftStatus === 'paused' ? 'bg-warning' : 'bg-text-placeholder'}`} />
                    <div className="flex-1 min-w-[200px]">
                        <div className="text-[13px] font-medium text-text-primary">
                            {review ? t('shiftUi.title') : shiftStatus === 'running' ? t('clock.running', { time: since }) : t(shiftStatus === 'paused' ? 'clock.paused' : worked > 0 ? 'daily.done' : 'clock.idle')}
                        </div>
                        {!review && worked > 0 && (
                            <div className="text-[12px] text-text-muted mt-0.5">
                                {t('clock.booked', { booked: fmtHours(booked), worked: fmtHours(Math.round(worked * 10) / 10) })}
                                {open >= 0.25 && <span className="text-warning-text"> · {t('clock.open', { hours: fmtHours(open) })}</span>}
                            </div>
                        )}
                    </div>
                    <ClockBox inline />
                </div>
            )}

            {failed && <p role="alert" className="text-danger-text mb-4">{t('daily.failed')} <button className="btn-secondary" onClick={load}>{t('auth.retry')}</button></p>}
            {sessions === null ? <Skeleton className="h-36 mb-5"/> : <section className="card mb-5">
                <h2 className="ds-title px-5 py-4">{t('daily.sessions')} · {date.toLocaleDateString(i18n.language, {day:'numeric', month:'long'})}</h2>
                {!daySessions.length && !failed && !(openAttendance && selected === todayIso) && <p className="px-5 pb-4 text-sm text-text-muted">{t('daily.empty')}</p>}
                {daySessions.map(row => <button key={row.id} type="button" onClick={() => setSessionEdit(row)}
                    className="w-full flex items-center flex-wrap gap-3 px-5 py-4 border-t border-default text-left hover:bg-hover text-sm">
                    <strong className="tabular-nums">{hour(row.clock_in)} – {hour(row.clock_out!)}{isoLocal(new Date(row.clock_out!)) !== selected && ' (+1)'}</strong>
                    <span className="text-text-muted">{fmtHours((Date.parse(row.clock_out!) - Date.parse(row.clock_in)) / 3600000)} h</span>
                    {row.note && <span className="text-text-muted truncate max-w-[40%]">{row.note}</span>}
                    <span className="ml-auto underline underline-offset-4">{t('common.edit')}</span>
                </button>)}
            </section>}
            {sessionEdit && currentUser?.organization_id && sessionEdit.employee_id === userId && <AttendanceEntryModal
                isOpen onClose={() => setSessionEdit(null)} employeeId={currentUser.id} organizationId={currentUser.organization_id}
                entryToEdit={sessionEdit} onSaved={() => { load(); refreshAttendance(); }}/>}
            {sessions === null ? <Skeleton className="h-48"/> : <ProjectTimeCard
                entries={entries.filter(e => e.date.slice(0, 10) === selected)}
                currentUser={currentUser}
                selectedDate={date}
                onEdit={entry => { setEditing(entry); setModalOpen(true); }}
                onDelete={setDeleteId}
            />}

            {currentUser && (
                <TimeEntryModal
                    isOpen={modalOpen} onClose={() => setModalOpen(false)} currentUser={currentUser} projects={projects}
                    entryToEdit={editing} defaultDate={date} onEntryCreated={() => { load(); setModalOpen(false); }}
                />
            )}
            <ConfirmModal
                isOpen={!!deleteId} title={t('time.deleteAsk')} message={t('time.deleteAskText')}
                onConfirm={confirmDelete} onCancel={() => setDeleteId(null)} type="danger"
                confirmText={t('common.delete')} cancelText={t('common.cancel')}
            />
        </div>
    );
}
