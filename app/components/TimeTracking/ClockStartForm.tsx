'use client';

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { AttendanceEntry } from '../../types';
import { validateAttendanceEntry } from '../../utils/attendanceValidation';
import { isoLocal } from '../../utils/date';

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Beginn der Arbeitszeit von Hand setzen, direkt in der Stempeluhr der Seitenleiste.
// mode "start": einstempeln mit früherem Beginn (Einstempeln vergessen).
// mode "edit":  Beginn einer bestehenden Session korrigieren.
// Die DB vermerkt beides als Korrektur (Trigger mark_attendance_correction).
export default function ClockStartForm({ mode, entry, onDone }: {
    mode: 'start' | 'edit';
    entry?: AttendanceEntry | null;
    onDone: () => void;
}) {
    const { t } = useTranslation();
    const { attendanceToday, startShift, refreshAttendance } = useApp();
    const initial = mode === 'edit' && entry ? new Date(entry.clock_in) : new Date();
    const [time, setTime] = useState(hhmm(initial));
    const [busy, setBusy] = useState(false);

    // Datum bleibt das der Session (bzw. heute) — korrigiert wird nur die Uhrzeit.
    const day = isoLocal(initial);
    const clockIn = useMemo(() => new Date(`${day}T${time || '00:00'}`), [day, time]);

    const error = useMemo(() => {
        if (!time) return null;
        return validateAttendanceEntry({
            draft: { clockIn, clockOut: mode === 'edit' && entry?.clock_out ? new Date(entry.clock_out) : null },
            existing: attendanceToday,
            editingId: mode === 'edit' ? entry?.id ?? null : null,
        });
    }, [clockIn, time, mode, entry, attendanceToday]);

    const unchanged = mode === 'edit' && time === hhmm(initial);
    const canSave = !!time && !error && !busy && !unchanged;

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSave) return;
        setBusy(true);
        try {
            if (mode === 'start') {
                if (await startShift(clockIn)) onDone();
                return;
            }
            if (!entry) return;
            const { error: dbError } = await supabase.from('attendance_entries')
                .update({ clock_in: clockIn.toISOString() })
                .eq('id', entry.id);
            if (dbError) { toast.error(t('clock.entry.saveError')); return; }
            await refreshAttendance();
            toast.success(t('clock.correct.saved'));
            onDone();
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={save} className="px-3 py-2.5 clock-box-divider">
            <label className="block text-[11px] clock-box-muted mb-1.5" htmlFor="clock-start-time">
                {t(mode === 'start' ? 'clock.correct.startedAt' : 'clock.correct.changeStart')}
            </label>
            <div className="flex items-center gap-2">
                <input
                    id="clock-start-time"
                    type="time"
                    autoFocus
                    value={time}
                    onChange={e => setTime(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Escape') onDone(); }}
                    className="clock-box-input flex-1 min-w-0 tabular-nums"
                />
                <button type="submit" disabled={!canSave} className="clock-box-btn w-auto px-2.5 text-[11px] font-semibold">
                    {t(mode === 'start' ? 'clock.in' : 'common.save')}
                </button>
                <button type="button" onClick={onDone} className="clock-box-btn w-auto px-2.5 text-[11px]">
                    {t('common.cancel')}
                </button>
            </div>
            {error
                ? <p className="mt-1.5 text-[11px] text-danger">{error}</p>
                : <p className="mt-1.5 text-[11px] clock-box-muted">{t('clock.correct.hint')}</p>}
        </form>
    );
}
