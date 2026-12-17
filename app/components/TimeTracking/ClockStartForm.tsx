'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { AttendanceEntry } from '../../types';
import { validateAttendanceEntry } from '../../utils/attendanceValidation';
import { addDays, isoLocal } from '../../utils/date';
import Dialog, { Field } from '../UI/Dialog';

const hhmm = (d: Date) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');

export default function ClockStartForm({ mode, entry, onDone }: {
    mode: 'start' | 'edit' | 'end'; entry?: AttendanceEntry; onDone: () => void;
}) {
    const { t, i18n } = useTranslation();
    const { attendanceToday, startShift, stopShift, refreshAttendance, currentUser, projectTimer } = useApp();
    const [initial] = useState(() => entry ? new Date(entry.clock_in) : new Date());
    const ending = mode === 'end';
    const [day, setDay] = useState(isoLocal(initial));
    const [raw, setTime] = useState(ending ? '' : hhmm(initial));
    const time = raw.replace(/^(\d{1,2}):?(\d{2})$/, (_, h, m) => h.padStart(2, '0') + ':' + m);
    const [busy, setBusy] = useState(false);
    const chosen = new Date(day + 'T' + time);
    const clockIn = ending ? initial : chosen;
    const clockOut = ending ? chosen : entry?.clock_out ? new Date(entry.clock_out) : null;
    const stale = entry && !attendanceToday.some(a => a.id === entry.id && a.clock_in === entry.clock_in && a.clock_out === entry.clock_out);
    const error = stale ? t('shiftUi.changed') : !time || !day ? null
        : hhmm(chosen) !== time || isoLocal(chosen) !== day ? t('shiftUi.invalid')
        : validateAttendanceEntry({ draft: { clockIn, clockOut }, existing: attendanceToday, editingId: entry?.id });
    const minutes = Math.round((+chosen - +initial) / 60000);
    const canSave = !!day && !!time && !error && !busy && (mode !== 'edit' || time !== hhmm(initial));
    const save = async () => {
        if (!canSave) return;
        setBusy(true);
        try {
            if (mode === 'start') {
                if (await startShift(clockIn)) onDone();
            } else if (ending) {
                if (await stopShift(chosen)) onDone();
            } else if (entry && currentUser) {
                let query = supabase.from('attendance_entries').update({ clock_in: clockIn.toISOString() })
                    .eq('employee_id', currentUser.id).eq('id', entry.id).eq('clock_in', entry.clock_in);
                query = entry.clock_out ? query.eq('clock_out', entry.clock_out) : query.is('clock_out', null);
                const result = await query.select('id').single();
                await refreshAttendance();
                if (result.error) { toast.error(t('clock.entry.saveError')); return; }
                toast.success(t('clock.correct.saved'));
                onDone();
            }
        } catch { toast.error(t('clock.entry.saveError')); }
        finally { setBusy(false); }
    };
    return (
        <Dialog title={t(ending ? 'shiftUi.end' : mode === 'start' ? 'clock.correct.startedEarlier' : 'clock.correct.changeStart')}
            width={408} onClose={onDone} onSubmit={save} dismissable={!busy} className="space-y-4"
            footer={<>
                <button type="button" className="btn-ghost px-3" disabled={busy} onClick={onDone}>{t('common.cancel')}</button>
                <button type="submit" className="btn-dark" disabled={!canSave}>{t(ending ? 'clock.out' : mode === 'start' ? 'clock.in' : 'common.save')}</button>
            </>}>
            <p className="text-sm text-text-secondary">
                {entry ? t('shiftUi.original', { start: initial.toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }) }) : initial.toLocaleDateString(i18n.language, { dateStyle: 'long' })}
            </p>
            {ending && <Field label={t('shiftUi.endDate')}>
                <input type="date" className="input-field" min={isoLocal(initial)} max={isoLocal(new Date(Math.min(Date.now(), +addDays(initial, 1))))}
                    value={day} onChange={e => setDay(e.target.value)} />
            </Field>}
            <Field label={t(ending ? 'clock.entry.end' : 'clock.entry.start')}>
                <input autoFocus type="text" inputMode="numeric" autoComplete="off" placeholder="08:30" required maxLength={5}
                    value={raw} onFocus={e => e.currentTarget.select()} onBlur={() => setTime(time)}
                    onChange={e => setTime(e.target.value.replace(/[^0-9:]/g, ''))} className="input-field !text-[18px] tabular-nums" />
            </Field>
            {!ending && <div className="flex flex-wrap gap-2">
                {[-15, -5, 5, 15].map(n => {
                    const next = new Date(+chosen + n * 60000);
                    return <button key={n} type="button" className="btn-secondary !px-2" disabled={!time || isoLocal(next) !== day || +next > Date.now()}
                        onClick={() => setTime(hhmm(next))}>{n > 0 ? '+' : '−'}{Math.abs(n)} min</button>;
                })}
            </div>}
            {error ? <p role="alert" className="text-[13px] text-danger-text">{error}</p> :
                <div role="status" className="text-[13px] text-text-muted">
                    {ending && day && time && <p className="font-semibold text-text-primary">{t('shiftUi.duration', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })}</p>}
                    {ending ? t(projectTimer?.started_at ? 'shiftUi.timerEnd' : 'shiftUi.endHint') : t('clock.correct.hint')}
                </div>}
        </Dialog>
    );
}
