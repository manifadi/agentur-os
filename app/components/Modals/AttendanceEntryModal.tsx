import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../supabaseClient';
import { AttendanceEntry } from '../../types';
import { validateAttendanceEntry } from '../../utils/attendanceValidation';
import { addDays, isoLocal } from '../../utils/date';
import { toast } from 'sonner';
import Dialog, { Field } from '../UI/Dialog';

interface AttendanceEntryModalProps {
    isOpen: boolean;
    onClose: () => void;
    organizationId: string;
    employeeId: string;          // Ziel-Mitarbeiter (eigene oder – als Admin – fremde)
    entryToEdit?: AttendanceEntry | null;
    onSaved: () => void;
}

// Lokales Datum/Uhrzeit aus einem ISO-Timestamp ziehen
function localDate(iso?: string | null): string {
    if (!iso) return isoLocal(new Date());
    const d = new Date(iso);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
function localTime(iso?: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}



export default function AttendanceEntryModal({
    isOpen, onClose, organizationId, employeeId, entryToEdit, onSaved,
}: AttendanceEntryModalProps) {
    const { t } = useTranslation();
    const [date, setDate] = useState('');
    const [startTime, setStartTime] = useState('');
    const [endTime, setEndTime] = useState('');
    const [overnight, setOvernight] = useState(false);
    const [checked, setChecked] = useState('');
    const [note, setNote] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    // Andere Sessions desselben Mitarbeiters — Grundlage der Überschneidungs-Prüfung.
    const [existing, setExisting] = useState<AttendanceEntry[]>([]);

    // Sessions rund um das gewählte Datum laden (plus jede offene Session).
    useEffect(() => {
        if (!isOpen || !employeeId || !date) return;
        setChecked('');
        let cancelled = false;
        (async () => {
            const dayStart = new Date(`${date}T00:00`);
            const from = new Date(dayStart); from.setDate(from.getDate() - 1);
            const to = new Date(dayStart); to.setDate(to.getDate() + 2);
            const { data } = await supabase.from('attendance_entries')
                .select('*')
                .eq('employee_id', employeeId)
                .or(`and(clock_in.gte.${from.toISOString()},clock_in.lt.${to.toISOString()}),clock_out.is.null`);
            if (cancelled) return;
            if (data) { setExisting(data as AttendanceEntry[]); setChecked(employeeId + date); }
            else setChecked('failed');
        })();
        return () => { cancelled = true; };
    }, [isOpen, employeeId, date]);

    useEffect(() => {
        if (!isOpen) return;
        setOvernight(!!entryToEdit?.clock_out && localDate(entryToEdit.clock_out) !== localDate(entryToEdit.clock_in));
        if (entryToEdit) {
            setDate(localDate(entryToEdit.clock_in));
            setStartTime(localTime(entryToEdit.clock_in));
            setEndTime(localTime(entryToEdit.clock_out));
            setNote(entryToEdit.note || '');
        } else {
            setDate(isoLocal(new Date()));
            setStartTime('');
            setEndTime('');
            setNote('');
        }
    }, [isOpen, entryToEdit]);

    const endDay = date && overnight ? isoLocal(addDays(new Date(date + 'T12:00'), 1)) : date;
    // Keep seconds on unchanged timestamps when only the note or one endpoint changes.
    const startStamp = entryToEdit && date === localDate(entryToEdit.clock_in) && startTime === localTime(entryToEdit.clock_in)
        ? entryToEdit.clock_in : date + 'T' + startTime;
    const endStamp = entryToEdit?.clock_out && endDay === localDate(entryToEdit.clock_out) && endTime === localTime(entryToEdit.clock_out)
        ? entryToEdit.clock_out : endDay + 'T' + endTime;
    // Live-Prüfung: Fehler stehen im Formular, statt erst beim Speichern zu kommen.
    const { error: validationError, durationLabel } = useMemo(() => {
        if (!date || !startTime) {
            return { error: null as string | null, durationLabel: null as string | null };
        }
        const clockIn = new Date(startStamp);
        const clockOut = endTime ? new Date(endStamp) : null;
        const err = validateAttendanceEntry({
            draft: { clockIn, clockOut },
            existing,
            editingId: entryToEdit?.id ?? null,
        });
        let label: string | null = null;
        if (!err && clockOut) {
            const mins = Math.round((clockOut.getTime() - clockIn.getTime()) / 60000);
            label = `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`;
        }
        return { error: err, durationLabel: label };
    }, [date, startTime, endTime, startStamp, endStamp, existing, entryToEdit?.id]);

    const canSave = checked === employeeId + date && (!entryToEdit?.clock_out || !!endTime) && !!date && !!startTime && !validationError && !isSubmitting;

    const handleSave = async () => {
        if (!date || !startTime) { toast.error(t('clock.entry.needStart')); return; }
        if (validationError) { toast.error(validationError); return; }
        if (!canSave) return;
        const clockIn = new Date(startStamp).toISOString();
        const clockOut = endTime ? new Date(endStamp).toISOString() : null;
        setIsSubmitting(true);

        const payload: any = {
            organization_id: organizationId,
            employee_id: employeeId,
            clock_in: clockIn,
            clock_out: clockOut,
            note: note.trim() || null,
        };

        let result;
        if (entryToEdit) {
            let update = supabase.from('attendance_entries').update(payload)
                .eq('employee_id', employeeId).eq('id', entryToEdit.id).eq('clock_in', entryToEdit.clock_in);
            if (entryToEdit.updated_at) update = update.eq('updated_at', entryToEdit.updated_at);
            update = entryToEdit.clock_out ? update.eq('clock_out', entryToEdit.clock_out) : update.is('clock_out', null);
            result = await update.select('id').single();
        } else result = await supabase.from('attendance_entries').insert([payload]);

        if (result.error) {
            const msg = /uq_attendance_one_open_session/.test(result.error.message)
                ? t('clock.entry.alreadyOpen')
                : `${t('clock.entry.saveError')} ${result.error.message ?? ''}`;
            toast.error(msg);
            setIsSubmitting(false);
            return;
        }
        onSaved();
        onClose();
        setIsSubmitting(false);
    };

    if (!isOpen) return null;

    return (
        <Dialog
            title={t(entryToEdit ? 'clock.entry.edit' : 'clock.entry.new')} onClose={onClose} onSubmit={handleSave} width={440} dismissable={!isSubmitting} className="space-y-5"
            footer={<>
                <button type="button" onClick={onClose} disabled={isSubmitting} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={!canSave} className="btn-dark disabled:opacity-40">{t('common.save')}</button>
            </>}
        >
            <Field label={t('clock.entry.date')}><input type="date" className="input-field" value={date} onChange={e => setDate(e.target.value)} /></Field>
            <div>
                <div className="grid grid-cols-2 gap-5">
                    <Field label={t('clock.entry.start')}><input autoFocus type="time" className="input-field tabular-nums" value={startTime} onChange={e => setStartTime(e.target.value)} /></Field>
                    <Field label={t('clock.entry.end')}><input type="time" className="input-field tabular-nums" value={endTime} onChange={e => setEndTime(e.target.value)} /></Field>
                </div>
                {endTime && <label className="flex items-center gap-2 text-sm mt-3">
                    <input type="checkbox" checked={overnight} onChange={e => setOvernight(e.target.checked)}/>{t('daily.overnight')}
                </label>}
                {checked === 'failed' && <p role="alert">{t('daily.failed')}</p>}
                <p role={validationError ? 'alert' : undefined} className={`mt-2 text-[12px] ${validationError ? 'text-danger-text' : 'text-text-muted'}`}>{validationError || durationLabel || t('clock.entry.openHint')}</p>
            </div>
            <Field label={t('clock.entry.note')}><input className="input-field" value={note} onChange={e => setNote(e.target.value)} /></Field>
        </Dialog>
    );
}
