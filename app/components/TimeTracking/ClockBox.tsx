'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Pencil, Play, Square } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useNow } from '../../hooks/useNow';
import { attendanceHours } from '../../utils/reporting';
import { isoLocal } from '../../utils/date';
import { fmtClock, timerSeconds } from '../../utils/projectTimer';
import ClockStartForm from './ClockStartForm';

// Stempeluhr in der Seitenleiste. Zwei bewusst getrennte Zeilen:
// oben die Arbeitszeit („ich bin da"), darunter der Projekt-Timer.
export default function ClockBox({ compact }: { compact: boolean }) {
    const { t } = useTranslation();
    const {
        attendanceToday, shiftStatus, startShift, pauseShift, resumeShift, stopShift,
        projectTimer, openTimerBooking, projects,
    } = useApp();
    const now = useNow(shiftStatus === 'running' || !!projectTimer?.started_at);
    const [busy, setBusy] = React.useState(false);
    // Beginn von Hand setzen: beim Einstempeln ("start") oder nachträglich ("edit").
    const [editing, setEditing] = React.useState<'start' | 'edit' | null>(null);

    const run = async (action: () => Promise<boolean>) => {
        if (busy) return;
        setBusy(true);
        try { await action(); } finally { setBusy(false); }
    };

    const today = isoLocal(new Date(now));
    const sessions = attendanceToday.filter(a => isoLocal(new Date(a.clock_in)) === today || !a.clock_out);
    const worked = sessions.reduce((s, a) => s + attendanceHours(a, new Date(now)), 0) * 3600;
    const since = sessions[0]
        ? new Date(sessions[0].clock_in).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
        : '';

    if (shiftStatus === 'idle') {
        const button = (
            <button
                onClick={() => run(() => startShift())}
                disabled={busy}
                title={t('clock.in')}
                className={`btn-dark w-full ${compact ? 'h-9 px-0' : 'h-9'}`}
            >
                <Play size={13} fill="currentColor" />
                {!compact && t('clock.in')}
            </button>
        );
        if (compact) return button;
        if (editing === 'start') {
            return (
                <div className="clock-box">
                    <ClockStartForm mode="start" onDone={() => setEditing(null)} />
                </div>
            );
        }
        return (
            <div>
                {button}
                <button
                    type="button"
                    onClick={() => setEditing('start')}
                    className="block mx-auto mt-1.5 text-[12px] text-text-muted hover:text-text-primary transition-colors"
                >
                    {t('clock.correct.startedEarlier')}
                </button>
            </div>
        );
    }

    const running = shiftStatus === 'running';
    const toggle = () => run(running ? pauseShift : resumeShift);
    const toggleLabel = running ? t('clock.pause') : t('clock.resume');

    if (compact) {
        return (
            <button
                onClick={toggle} disabled={busy} className="btn-dark w-full h-9 px-0"
                aria-label={toggleLabel} title={`${fmtClock(worked)} · ${toggleLabel}`}
            >
                {running ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
            </button>
        );
    }

    const corrected = sessions.some(s => !!s.corrected_at);
    const project = projectTimer && projects.find(p => p.id === projectTimer.project_id);

    return (
        <div className="clock-box">
            <div className="flex items-center gap-2 px-3 pt-3 pb-2.5">
                <div className="flex-1 min-w-0">
                    <button
                        type="button"
                        onClick={() => setEditing(editing === 'edit' ? null : 'edit')}
                        disabled={!sessions[0]}
                        title={t('clock.correct.changeStart')}
                        className="group flex items-center gap-2 max-w-full text-[12px] clock-box-muted hover:text-[color:var(--ink-text)] transition-colors"
                    >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${running ? 'bg-success' : 'bg-warning'}`} />
                        <span className="truncate">
                            {running ? t('clock.since', { time: since }) : t('clock.paused')}
                            {corrected && ` · ${t('clock.correct.marker')}`}
                        </span>
                        <Pencil size={10} className="shrink-0 opacity-60 group-hover:opacity-100" />
                    </button>
                    <div className="text-[20px] font-semibold tabular-nums leading-tight mt-0.5">{fmtClock(worked)}</div>
                </div>
                <button onClick={toggle} disabled={busy} className="clock-box-btn" aria-label={toggleLabel} title={toggleLabel}>
                    {running ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
                </button>
                <button onClick={() => run(stopShift)} disabled={busy} className="clock-box-btn" aria-label={t('clock.out')} title={t('clock.out')}>
                    <Square size={11} fill="currentColor" />
                </button>
            </div>

            {editing === 'edit' && sessions[0] && (
                <ClockStartForm mode="edit" entry={sessions[0]} onDone={() => setEditing(null)} />
            )}

            {projectTimer && (
                <div className="flex items-center gap-2 px-3 py-2.5 clock-box-divider">
                    <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-medium truncate">{project?.title ?? t('resources.project')}</div>
                        <div className="text-[12px] tabular-nums clock-box-muted">
                            {fmtClock(timerSeconds(projectTimer, now))}
                            {!projectTimer.started_at && ` · ${t('timer.paused')}`}
                        </div>
                    </div>
                    <button onClick={openTimerBooking} className="clock-box-btn w-auto px-2.5 text-[12px] font-semibold">
                        {t('timer.book')}
                    </button>
                </div>
            )}
        </div>
    );
}
