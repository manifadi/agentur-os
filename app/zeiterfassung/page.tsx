'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pause, Play, Plus, Square } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { TimeEntry } from '../types';
import { addDays, isoLocal, isoWeek, mondayOf } from '../utils/date';
import { attendanceHours } from '../utils/reporting';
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
        shiftStatus, startShift, pauseShift, resumeShift, stopShift, projectTimer,
    } = useApp();

    const [date, setDate] = useState(() => new Date());
    const [entries, setEntries] = useState<TimeEntry[]>([]); // ganze sichtbare Woche
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<TimeEntry | null>(null);
    const [deleteId, setDeleteId] = useState<string | null>(null);

    const from = isoLocal(mondayOf(date));
    const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i)), [from]); // eslint-disable-line react-hooks/exhaustive-deps
    const to = isoLocal(days[6]);
    const selected = isoLocal(date);
    const userId = currentUser?.id;
    const weekRef = useRef(from);
    weekRef.current = from;

    const load = useCallback(async () => {
        if (!userId) return;
        const { data, error } = await supabase.from('time_entries')
            .select('*, projects ( title, job_number, clients ( name ) ), positions:agency_positions ( title )')
            .eq('employee_id', userId).gte('date', from).lte('date', to)
            .order('created_at', { ascending: false });
        if (weekRef.current !== from) return; // inzwischen weitergeblättert
        if (error) console.error('[Zeiterfassung]', error.message);
        else setEntries(data as any);
    }, [userId, from, to]);

    useEffect(() => {
        if (!userId) return;
        setEntries([]);
        load();
        const channel = supabase.channel(`user-time-entries-${userId}-${from}`)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'time_entries', filter: `employee_id=eq.${userId}` }, load)
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [userId, from, load]);

    // Über den Timer-Dialog gebucht → Timer ist weg. Nicht auf Realtime warten.
    const hadTimer = useRef(false);
    useEffect(() => {
        if (hadTimer.current && !projectTimer) load();
        hadTimer.current = !!projectTimer;
    }, [projectTimer, load]);

    const sumOf = (iso: string) => entries.filter(e => e.date.slice(0, 10) === iso).reduce((s, e) => s + Number(e.hours || 0), 0);
    const weekTotal = entries.reduce((s, e) => s + Number(e.hours || 0), 0);
    const weekTarget = currentUser ? days.reduce((s, _, i) => s + dayCapacity(currentUser, i), 0) : 0;

    // Arbeitszeit von heute gegen gebuchte Projektzeit: zeigt, was noch fehlt.
    const now = useNow(!!openAttendance);
    const todayIso = isoLocal(new Date(now));
    const sessions = attendanceToday.filter(a => isoLocal(new Date(a.clock_in)) === todayIso || !a.clock_out);
    const worked = sessions.reduce((s, a) => s + attendanceHours(a, new Date(now)), 0);
    const booked = sumOf(todayIso);
    const open = Math.round((worked - booked) * 10) / 10;
    const since = sessions[0] && new Date(sessions[0].clock_in).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });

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
                    <button onClick={() => { setEditing(null); setModalOpen(true); }} className="btn-create"><Plus size={15} /> {t('time.log')}</button>
                </div>
            </header>

            <div className="card flex flex-wrap items-stretch p-3 mb-6">
                {days.map((d, i) => {
                    const iso = isoLocal(d);
                    const sum = sumOf(iso);
                    // Wochenende nur zeigen, wenn es relevant ist
                    if (i > 4 && !sum && iso !== selected && iso !== todayIso) return null;
                    return (
                        <button
                            key={iso} onClick={() => setDate(d)} aria-pressed={iso === selected}
                            className={`flex-1 min-w-[92px] text-left px-4 py-3 rounded-xl transition-colors hover:bg-hover ${iso === selected ? 'bg-subtle' : ''}`}
                        >
                            <span className={`block text-[12px] ${iso === todayIso ? 'font-bold text-text-primary' : 'text-text-muted'}`}>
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
                            {shiftStatus === 'running' ? t('clock.running', { time: since }) : t(shiftStatus === 'paused' ? 'clock.paused' : 'clock.idle')}
                        </div>
                        {worked > 0 && (
                            <div className="text-[12px] text-text-muted mt-0.5">
                                {t('clock.booked', { booked: fmtHours(booked), worked: fmtHours(Math.round(worked * 10) / 10) })}
                                {open >= 0.25 && <span className="text-warning-text"> · {t('clock.open', { hours: fmtHours(open) })}</span>}
                            </div>
                        )}
                    </div>
                    {shiftStatus === 'idle' ? (
                        <button onClick={startShift} className="btn-dark h-10"><Play size={12} fill="currentColor" /> {t('clock.in')}</button>
                    ) : (
                        <div className="flex gap-2">
                            <button onClick={shiftStatus === 'running' ? pauseShift : resumeShift} className="btn-secondary h-10 py-0">
                                {shiftStatus === 'running' ? <><Pause size={12} fill="currentColor" /> {t('clock.pause')}</> : <><Play size={12} fill="currentColor" /> {t('clock.resume')}</>}
                            </button>
                            <button onClick={stopShift} className="btn-secondary h-10 py-0"><Square size={11} fill="currentColor" /> {t('clock.out')}</button>
                        </div>
                    )}
                </div>
            )}

            <ProjectTimeCard
                entries={entries.filter(e => e.date.slice(0, 10) === selected)}
                currentUser={currentUser}
                selectedDate={date}
                onEdit={entry => { setEditing(entry); setModalOpen(true); }}
                onDelete={setDeleteId}
            />

            {currentUser && (
                <TimeEntryModal
                    isOpen={modalOpen} onClose={() => setModalOpen(false)} currentUser={currentUser} projects={projects}
                    entryToEdit={editing} defaultDate={date} onEntryCreated={() => { load(); setModalOpen(false); }}
                />
            )}
            <ConfirmModal
                isOpen={!!deleteId} title="Eintrag löschen?" message="Möchtest du diesen Zeit-Eintrag wirklich löschen?"
                onConfirm={confirmDelete} onCancel={() => setDeleteId(null)} type="danger"
                confirmText={t('common.delete')} cancelText={t('common.cancel')}
            />
        </div>
    );
}
