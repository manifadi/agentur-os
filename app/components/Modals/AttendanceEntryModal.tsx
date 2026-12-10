import React, { useState, useEffect, useMemo } from 'react';
import { X, Calendar, Check, Clock, AlertCircle } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { AttendanceEntry } from '../../types';
import { validateAttendanceEntry } from '../../utils/attendanceValidation';
import { isoLocal } from '../../utils/date';
import { toast } from 'sonner';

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
// Datum + Uhrzeit (lokal) → ISO-Timestamp
function toIso(date: string, time: string): string {
    return new Date(`${date}T${time}`).toISOString();
}

export default function AttendanceEntryModal({
    isOpen, onClose, organizationId, employeeId, entryToEdit, onSaved,
}: AttendanceEntryModalProps) {
    const [date, setDate] = useState('');
    const [startTime, setStartTime] = useState('');
    const [endTime, setEndTime] = useState('');
    const [note, setNote] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    // Andere Sessions desselben Mitarbeiters — Grundlage der Überschneidungs-Prüfung.
    const [existing, setExisting] = useState<AttendanceEntry[]>([]);

    // Sessions rund um das gewählte Datum laden (plus jede offene Session).
    useEffect(() => {
        if (!isOpen || !employeeId || !date) return;
        let cancelled = false;
        (async () => {
            const dayStart = new Date(`${date}T00:00`);
            const from = new Date(dayStart); from.setDate(from.getDate() - 1);
            const to = new Date(dayStart); to.setDate(to.getDate() + 2);
            const { data } = await supabase.from('attendance_entries')
                .select('*')
                .eq('employee_id', employeeId)
                .or(`and(clock_in.gte.${from.toISOString()},clock_in.lt.${to.toISOString()}),clock_out.is.null`);
            if (!cancelled && data) setExisting(data as AttendanceEntry[]);
        })();
        return () => { cancelled = true; };
    }, [isOpen, employeeId, date]);

    useEffect(() => {
        if (!isOpen) return;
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

    // Live-Prüfung: Fehler stehen im Formular, statt erst beim Speichern zu kommen.
    const { error: validationError, durationLabel } = useMemo(() => {
        if (!date || !startTime) {
            return { error: null as string | null, durationLabel: null as string | null };
        }
        const clockIn = new Date(`${date}T${startTime}`);
        const clockOut = endTime ? new Date(`${date}T${endTime}`) : null;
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
    }, [date, startTime, endTime, existing, entryToEdit?.id]);

    const canSave = !!date && !!startTime && !validationError && !isSubmitting;

    const handleSave = async () => {
        if (!date || !startTime) { toast.error('Bitte Datum und Beginn angeben.'); return; }
        if (validationError) { toast.error(validationError); return; }
        const clockIn = toIso(date, startTime);
        const clockOut = endTime ? toIso(date, endTime) : null;
        setIsSubmitting(true);

        const payload: any = {
            organization_id: organizationId,
            employee_id: employeeId,
            clock_in: clockIn,
            clock_out: clockOut,
            note: note.trim() || null,
        };

        const result = entryToEdit
            ? await supabase.from('attendance_entries').update(payload).eq('id', entryToEdit.id)
            : await supabase.from('attendance_entries').insert([payload]);

        if (result.error) {
            const msg = /uq_attendance_one_open_session/.test(result.error.message)
                ? 'Es gibt bereits eine offene Session — bitte zuerst ein Ende eintragen.'
                : (result.error.message || 'Speichern fehlgeschlagen.');
            toast.error(msg);
            setIsSubmitting(false);
            return;
        }
        toast.success(entryToEdit ? 'Eintrag aktualisiert.' : 'Eintrag gespeichert.');
        onSaved();
        onClose();
        setIsSubmitting(false);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
            <div className="bg-surface border border-default rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
                <div className="px-5 py-4 border-b border-default flex justify-between items-center" style={{ background: 'var(--bg-subtle)' }}>
                    <h3 className="text-[17px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {entryToEdit ? 'Stempelzeit bearbeiten' : 'Stempelzeit nachtragen'}
                    </h3>
                    <button onClick={onClose} className="btn-ghost"><X size={18} /></button>
                </div>

                <div className="p-6 space-y-5">
                    <div>
                        <label className="section-header-label mb-2 block">Datum</label>
                        <div className="relative">
                            <input
                                type="date"
                                className="w-full p-3 pl-10 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                            />
                            <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="section-header-label mb-2 block">Beginn</label>
                            <div className="relative">
                                <input
                                    type="time"
                                    className="w-full p-3 pl-10 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                    value={startTime}
                                    onChange={(e) => setStartTime(e.target.value)}
                                />
                                <Clock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                            </div>
                        </div>
                        <div>
                            <label className="section-header-label mb-2 block">Ende <span className="font-normal text-text-muted normal-case">(optional)</span></label>
                            <div className="relative">
                                <input
                                    type="time"
                                    className="w-full p-3 pl-10 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                    value={endTime}
                                    onChange={(e) => setEndTime(e.target.value)}
                                />
                                <Clock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                            </div>
                        </div>
                    </div>
                    {validationError ? (
                        <div className="-mt-2 flex items-start gap-2 rounded-xl border border-danger-border bg-danger-subtle px-3 py-2.5">
                            <AlertCircle size={14} className="text-danger-text shrink-0 mt-0.5" />
                            <span className="text-[12px] text-danger-text leading-snug">{validationError}</span>
                        </div>
                    ) : (
                        <p className="text-[11px] text-text-muted -mt-2">
                            {durationLabel
                                ? <>Dauer: <span className="font-semibold text-text-secondary">{durationLabel}</span></>
                                : 'Ohne Ende läuft die Session weiter (offen).'}
                        </p>
                    )}

                    <div>
                        <label className="section-header-label mb-2 block">Notiz <span className="font-normal text-text-muted normal-case">(optional)</span></label>
                        <input
                            type="text"
                            className="w-full p-3 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                            placeholder="z.B. Homeoffice, Korrektur …"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                        />
                    </div>

                    <button
                        onClick={handleSave}
                        disabled={!canSave}
                        title={validationError || undefined}
                        className="btn-primary w-full py-3 justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isSubmitting
                            ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            : <Check size={16} />}
                        {isSubmitting ? 'Speichert…' : 'Speichern'}
                    </button>
                </div>
            </div>
        </div>
    );
}
