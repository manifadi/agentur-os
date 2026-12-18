'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { ChevronUp, Clock, Pause, Pencil, Play, Square, TriangleAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useNow } from '../../hooks/useNow';
import { clockSummary } from '../../utils/clockSummary';
import { fmtClock, timerSeconds } from '../../utils/projectTimer';
import { AttendanceEntry } from '../../types';
import Dialog from '../UI/Dialog';
import ClockStartForm from './ClockStartForm';

export default function ClockBox({ compact = false, inline = false }: { compact?: boolean; inline?: boolean }) {
    const { t, i18n } = useTranslation();
    const { attendanceToday, shiftStatus, startShift, pauseShift, resumeShift, stopShift, projectTimer, openTimerBooking, projects } = useApp();
    const running = shiftStatus === 'running';
    const idle = shiftStatus === 'idle';
    const tick = useNow(true, running || projectTimer?.started_at ? 1000 : 30000);
    const now = Math.max(tick, Date.now());
    const { open, sessions, review, seconds } = clockSummary(attendanceToday, now);
    const [busy, setBusy] = useState(false);
    const [panel, setPanel] = useState(false);
    const [edit, setEdit] = useState<{mode: 'start' | 'edit' | 'end'; entry?: AttendanceEntry} | null>(null);
    const run = async (action: () => Promise<boolean>) => {
        if (busy) return;
        setBusy(true);
        try { if (await action()) setPanel(false); } finally { setBusy(false); }
    };
    const entry = open ?? sessions[sessions.length - 1];
    const start = entry && new Date(entry.clock_in);
    const since = start?.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false });
    const finished = idle && !open && sessions.length > 0;
    const status = finished ? t('daily.done') : review ? t('shiftUi.review') : running ? t('clock.since', { time: since }) : t(idle ? 'clock.idle' : 'clock.paused');
    const project = projectTimer && projects.find(p => p.id === projectTimer.project_id);
    const action = inline || compact ? 'btn-secondary' : 'clock-action';
    const [expanded, setExpanded] = useState(false);
    const toggle = React.useRef<HTMLButtonElement>(null);
    const detailsId = React.useId();
    const sidebar = !inline && !compact;
    const controls = (
        <div className={inline ? 'flex flex-wrap gap-2 items-center' : compact ? 'space-y-3' : 'px-3 pt-3 space-y-2.5'}>
            {review && start ? (
                <div className="text-[13px]">
                    {!sidebar && <div className="flex gap-2 items-center font-semibold"><TriangleAlert size={15} />{status}</div>}
                    <div className="mt-1 text-[12px] opacity-80">{t('clock.since', { time: start.toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) })}</div>
                </div>
            ) : sidebar ? (!idle || finished) && (
                <div className="text-xs clock-box-muted flex flex-wrap gap-x-1.5">
                    {status}
                    {!finished && entry?.corrected_at && <span>· {t('clock.correct.marker')}</span>}
                </div>
            ) : !inline && (!idle || seconds > 0) && (
                <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                        <span className={'rounded-full w-2 h-2 shrink-0 ' + (running ? 'bg-success' : idle ? 'bg-text-muted' : 'bg-warning')} />
                        {status}
                        {!finished && entry?.corrected_at && <span className="opacity-75">· {t('clock.correct.marker')}</span>}
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                        <strong className="text-[22px] tabular-nums leading-tight">{fmtClock(seconds)}</strong>
                        <span className="opacity-75 text-xs">{t('shiftUi.today')}</span>
                    </div>
                </div>
            )}
            {review ? <button className={action + ' w-full'} onClick={() => setEdit({ mode: 'end', entry: open })}>{t('shiftUi.end')}</button>
                : finished ? <div className={inline ? "flex items-center gap-3" : "space-y-1"}>
                    <Link href="/reporting" className={action + ' whitespace-nowrap flex justify-center ' + (inline ? '' : 'w-full')} onClick={() => setPanel(false)}>{t('daily.reports')} ↗</Link>
                    <button className="text-xs opacity-80 hover:opacity-100 w-full py-2" disabled={busy} onClick={() => run(() => startShift())}>{t('daily.restart')}</button>
                </div> : idle ? <button className={action + (inline ? '' : ' w-full')} disabled={busy} onClick={() => run(() => startShift())}>
                    <Play size={12} fill="currentColor" />{t('clock.in')}</button> :
                <div className="flex flex-wrap items-center gap-1.5">
                    <button className={action + ' flex-1'} disabled={busy} onClick={() => run(running ? pauseShift : resumeShift)}>
                        {running ? <Pause size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" />}{t(running ? 'clock.pause' : 'shiftUi.resume')}
                    </button>
                    <button className={action + ' flex-1'} disabled={busy} onClick={() => run(() => stopShift())}>
                        <Square size={10} fill="currentColor" />{t('clock.out')}
                    </button>
                </div>}
            {!review && !finished && (idle || entry) && (
                <div className="flex items-center justify-center flex-wrap gap-x-3 text-[12px]">
                    <button className="flex items-center gap-1 opacity-80 hover:opacity-100 min-h-[26px]"
                        disabled={busy} onClick={() => setEdit(idle ? { mode: 'start' } : { mode: 'edit', entry })}>
                        <Pencil size={11} />{t(idle ? 'clock.correct.startedEarlier' : 'clock.correct.changeStart')}
                    </button>
                    {open && <button className="opacity-80 hover:opacity-100 min-h-[26px]" disabled={busy}
                        onClick={() => setEdit({ mode: 'end', entry: open })}>{t('shiftUi.setEnd')}</button>}
                </div>
            )}
            {!inline && projectTimer && <button className="flex items-center justify-between w-full gap-2 text-xs pt-2 border-t border-current/20"
                onClick={() => { setPanel(false); openTimerBooking(); }} aria-label={t('timer.book')}>
                <span className="truncate">{project?.title || t('resources.project')}</span>
                <span className="tabular-nums">{fmtClock(timerSeconds(projectTimer, now))}</span>
                <span>{t('timer.book')}</span>
            </button>}
        </div>
    );
    return <>
        {compact ? <>
            <button type="button" className="btn-dark w-full !px-0" aria-label={t('shiftUi.title') + ' · ' + status} aria-haspopup="dialog" onClick={() => setPanel(true)}>
                {review ? <TriangleAlert size={16}/> : <Clock size={16}/>}
            </button>
            {panel && !edit && <Dialog title={t('shiftUi.title')} width={360} onClose={() => setPanel(false)}>{controls}</Dialog>}
        </> : inline ? controls : (
            <div className="clock-box flex flex-col-reverse"
                onPointerEnter={e => { if (e.pointerType === 'mouse') setExpanded(true); }}
                onPointerLeave={e => {
                    if (e.pointerType === 'mouse' && !e.currentTarget.querySelector(':focus-visible')) setExpanded(false);
                }}
                onBlur={e => {
                    if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover')) setExpanded(false);
                }}
                onKeyDown={e => {
                    if (e.key === 'Escape' && expanded) {
                        e.stopPropagation();
                        toggle.current?.focus();
                        setExpanded(false);
                    }
                }}>
                <button ref={toggle} type="button" aria-expanded={expanded} aria-controls={detailsId}
                    aria-label={t('shiftUi.title') + ' · ' + status + (review || !seconds ? '' : ' · ' + fmtClock(seconds))}
                    data-magnetic="off" onClick={() => setExpanded(value => !value)}
                    className="flex items-center gap-2 w-full min-h-[46px] px-3 py-2 text-left focus-visible:outline-offset-[-4px]">
                    {review ? <TriangleAlert size={16} className="text-warning shrink-0"/> :
                        <span className={'rounded-full w-2 h-2 shrink-0 ' + (running ? 'bg-success' : idle ? 'bg-text-muted' : 'bg-warning')} />}
                    {review || (idle && !finished) ? <span className="text-[13px] font-medium">{status}</span> : <>
                        <strong className="text-[18px] tabular-nums leading-tight">{fmtClock(seconds)}</strong>
                        <span className="clock-box-muted text-xs">{t(!expanded && shiftStatus === 'paused' ? 'clock.paused' : 'shiftUi.today')}</span>
                    </>}
                    <ChevronUp size={15} className={'ml-auto shrink-0 opacity-70 motion-safe:transition-transform ' + (expanded ? 'rotate-180' : '')}/>
                </button>
                <div id={detailsId} aria-hidden={!expanded} className="grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ease-out"
                    style={{ gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0 }}>
                    <div className={'min-h-0 overflow-hidden ' + (expanded ? '' : 'invisible')}>{controls}</div>
                </div>
            </div>
        )}
        {edit && <ClockStartForm {...edit} onDone={() => setEdit(null)} />}
    </>;
}
