'use client';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { EyeOff, Lock, MapPin, Plus, Trash2, Video, X } from 'lucide-react';
import { toast } from 'sonner';
import RichTextEditor from '../UI/RichTextEditor';
import { CalendarEvent, CalendarAttendee, EventColor, Employee, ExternalCalendar, CalendarEventVisibility } from '../../types';
import { supabase } from '../../supabaseClient';
import { authFetch } from '../../utils/authFetch';
import UserAvatar from '../UI/UserAvatar';
import ConfirmModal from '../Modals/ConfirmModal';
import { EVENT_COLORS, eventSpan } from '../../utils/calendar';
import { addDays, isoLocal, parseIsoLocal } from '../../utils/date';

// ── External-Calendar Sync Helpers ─────────────────────────────────
interface ExternalPayload {
    title: string;
    description?: string;
    location?: string;
    meeting_url?: string;
    start_at: string;
    end_at: string;
    all_day: boolean;
    attendees: CalendarAttendee[];
}

async function parseError(res: Response): Promise<string> {
    try { const d = await res.json(); return d.error || `HTTP ${res.status}`; } catch { return `HTTP ${res.status}`; }
}

async function pushExternal(cal: ExternalCalendar, payload: ExternalPayload): Promise<string | undefined> {
    if (cal.provider_type === 'google') {
        const res = await authFetch('/api/google-calendar/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return (await res.json()).googleEventId;
    }
    if (cal.provider_type === 'outlook' || cal.provider_type === 'teams') {
        const res = await authFetch('/api/microsoft/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return (await res.json()).microsoftEventId;
    }
    if (cal.provider_type === 'apple' || cal.provider_type === 'troi') {
        const res = await authFetch('/api/caldav/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return (await res.json()).uid;
    }
    return undefined;
}

async function patchExternal(cal: ExternalCalendar, externalId: string, payload: ExternalPayload): Promise<void> {
    if (cal.provider_type === 'google') {
        const res = await authFetch('/api/google-calendar/events', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, googleEventId: externalId, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return;
    }
    if (cal.provider_type === 'outlook' || cal.provider_type === 'teams') {
        const res = await authFetch('/api/microsoft/events', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, microsoftEventId: externalId, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return;
    }
    if (cal.provider_type === 'apple' || cal.provider_type === 'troi') {
        const res = await authFetch('/api/caldav/events', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendarId: cal.id, uid: externalId, event: payload }) });
        if (!res.ok) throw new Error(await parseError(res));
        return;
    }
}

async function deleteExternal(cal: ExternalCalendar, externalId: string): Promise<void> {
    let url = '';
    if (cal.provider_type === 'google') url = `/api/google-calendar/events?calendarId=${cal.id}&googleEventId=${encodeURIComponent(externalId)}`;
    else if (cal.provider_type === 'outlook' || cal.provider_type === 'teams') url = `/api/microsoft/events?calendarId=${cal.id}&microsoftEventId=${encodeURIComponent(externalId)}`;
    else if (cal.provider_type === 'apple' || cal.provider_type === 'troi') url = `/api/caldav/events?calendarId=${cal.id}&uid=${encodeURIComponent(externalId)}`;
    else return;
    const res = await authFetch(url, { method: 'DELETE' });
    if (!res.ok) throw new Error(await parseError(res));
}

const TIME_OPTIONS = Array.from({ length: 96 }).map((_, i) => {
    const h = Math.floor(i / 4);
    const m = (i % 4) * 15;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
});

// Wird gesetzt, wenn ein Event bearbeitet wird, das NUR im externen Provider
// lebt (Google/Outlook/CalDAV) und nicht in der internen calendar_events-Tabelle.
// Dann gehen Speichern/Löschen direkt an den Provider zurück.
export interface ExternalEditContext {
    calendar: ExternalCalendar;
    uid: string;
}

interface Props {
    event?: CalendarEvent | null;
    defaultStart?: Date;
    defaultEnd?: Date;
    defaultAllDay?: boolean;
    currentUser: Employee;
    employees: Employee[];
    organizationId: string;
    externalCalendars?: ExternalCalendar[];
    externalEdit?: ExternalEditContext | null;
    onClose: () => void;
    onSaved: () => void;
    onDeleted?: () => void;
    onHidden?: (eventId: string) => void;
}

export default function EventModal({ event, defaultStart, defaultEnd, defaultAllDay, currentUser, employees, organizationId, externalCalendars = [], externalEdit, onClose, onSaved, onDeleted, onHidden }: Props) {
    const { t, i18n } = useTranslation();
    const isEdit = !!event;
    const isExternalEdit = !!externalEdit;
    // CalDAV überschreibt die komplette .ics ohne Teilnehmer-Properties → Attendees nur
    // für Provider zeigen, die sie verlustfrei via PATCH übernehmen.
    const providerSupportsAttendees = !isExternalEdit
        || ['google', 'outlook', 'teams'].includes(externalEdit!.calendar.provider_type);

    const defaultStartStr = (defaultStart || new Date()).toISOString();
    const defaultEndDate = defaultEnd || new Date((defaultStart || new Date()).getTime() + 60 * 60 * 1000);

    const [title, setTitle] = useState(event?.title || '');
    const [titleError, setTitleError] = useState(false);
    const [description, setDesc] = useState(event?.description || '');
    const [location, setLocation] = useState(event?.location || '');
    const [meetingUrl, setMeetingUrl] = useState(event?.meeting_url || '');
    const [color, setColor] = useState<EventColor>(event?.color || 'blue');
    const [allDay, setAllDay] = useState(event?.all_day ?? defaultAllDay ?? false);
    const [visibility, setVisibility] = useState<CalendarEventVisibility>(event?.visibility || 'public');
    const [targetCalendarId, setTargetCalendarId] = useState<string>(event?.target_calendar_id || '');

    const dStart = new Date(event?.start_at || defaultStartStr);
    const dEnd = new Date(event?.end_at || defaultEndDate.toISOString());
    const formatTimeStr = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, '0')}`;

    // Ganztägige Termine verbundener Kalender enden exklusiv: eventSpan liefert die gemeinten Tage.
    const [initialDays] = useState(() => {
        const span = event?.all_day ? eventSpan(event) : { first: dStart, last: dEnd };
        return { from: isoLocal(span.first), to: isoLocal(span.last) };
    });
    const [startDateStr, setStartDate] = useState(initialDays.from);
    const [endDateStr, setEndDate] = useState(initialDays.to);
    const [startTimeStr, setStartTime] = useState(formatTimeStr(dStart));
    const [endTimeStr, setEndTime] = useState(formatTimeStr(dEnd));
    const [attendees, setAttendees] = useState<CalendarAttendee[]>(event?.attendees || []);
    const [loading, setSaving] = useState(false);

    const [initialState] = useState({
        title, desc: description, loc: location, mtg: meetingUrl, col: color, ad: allDay, vis: visibility, target: targetCalendarId,
        sd: initialDays.from, ed: initialDays.to,
        st: formatTimeStr(dStart), et: formatTimeStr(dEnd), att: JSON.stringify(event?.attendees || [])
    });

    const isDirty = title !== initialState.title || description !== initialState.desc || location !== initialState.loc ||
        meetingUrl !== initialState.mtg || color !== initialState.col || allDay !== initialState.ad ||
        visibility !== initialState.vis || targetCalendarId !== initialState.target ||
        startDateStr !== initialState.sd || endDateStr !== initialState.ed ||
        startTimeStr !== initialState.st || endTimeStr !== initialState.et ||
        JSON.stringify(attendees) !== initialState.att;

    const [showCancelConfirm, setShowCancelConfirm] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [showHideConfirm, setShowHideConfirm] = useState(false);
    const [showConflictConfirm, setShowConflictConfirm] = useState(false);
    const [conflictList, setConflictList] = useState<{ personName: string; title: string; start_at: string; end_at: string; all_day: boolean }[]>([]);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.preventDefault(); handleCloseIntent(); }
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDirty]);

    const [attendeeInput, setAttendeeInput] = useState('');
    const [attendeeName, setAttendeeName] = useState('');
    const [showEmpDropdown, setShowEmpDropdown] = useState(false);
    const attRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (attRef.current && !attRef.current.contains(e.target as Node)) setShowEmpDropdown(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    const addEmployee = (emp: Employee) => {
        if (attendees.find(a => a.employee_id === emp.id)) return;
        setAttendees(prev => [...prev, { name: emp.name, email: emp.email || '', employee_id: emp.id }]);
        setShowEmpDropdown(false);
        setAttendeeInput('');
    };

    const addExternalAttendee = () => {
        const email = attendeeInput.trim();
        if (!email) return;
        setAttendees(prev => [...prev, { name: attendeeName || email, email, employee_id: null }]);
        setAttendeeInput(''); setAttendeeName('');
    };

    const removeAttendee = (idx: number) => setAttendees(prev => prev.filter((_, i) => i !== idx));

    const filteredEmps = employees.filter(e =>
        e.id !== currentUser.id &&
        !attendees.find(a => a.employee_id === e.id) &&
        (e.name.toLowerCase().includes(attendeeInput.toLowerCase()) || (e.email || '').toLowerCase().includes(attendeeInput.toLowerCase()))
    );

    const buildDates = () => {
        let start: Date, end: Date;
        if (allDay) {
            start = new Date(startDateStr + 'T00:00:00'); end = new Date(endDateStr + 'T23:59:59');
        } else {
            start = new Date(`${startDateStr}T${startTimeStr}:00`);
            end = new Date(`${endDateStr}T${endTimeStr}:00`);
            if (end <= start) end = new Date(start.getTime() + 60 * 60 * 1000);
        }
        return { start, end };
    };

    // Verschiebt das Ende mit, damit die Dauer gleich bleibt.
    const changeStartTime = (value: string) => {
        const shift = new Date(`${startDateStr}T${value}`).getTime() - new Date(`${startDateStr}T${startTimeStr}`).getTime();
        const end = new Date(new Date(`${endDateStr}T${endTimeStr}`).getTime() + shift);
        setStartTime(value);
        if (!Number.isNaN(end.getTime())) { setEndDate(isoLocal(end)); setEndTime(formatTimeStr(end)); }
    };

    const externalPayloadOf = (start: Date, end: Date): ExternalPayload => ({
        title: title.trim(),
        description, location,
        meeting_url: meetingUrl || undefined,
        // Anbieter erwarten bei Ganztägigem reine Tage (UTC-Mitternacht) mit exklusivem Ende.
        start_at: allDay ? `${startDateStr}T00:00:00.000Z` : start.toISOString(),
        end_at: allDay ? `${isoLocal(addDays(parseIsoLocal(endDateStr), 1))}T00:00:00.000Z` : end.toISOString(),
        all_day: allDay,
        attendees,
    });

    // Prüft, ob eingeladene Team-Mitglieder im gewählten Zeitfenster bereits
    // einen Termin haben (als Besitzer ODER als Teilnehmer). Beim Bearbeiten
    // werden nur NEU hinzugefügte Personen geprüft — bestehende lösen keine
    // erneute Warnung aus.
    const findConflicts = async (start: Date, end: Date) => {
        const originalAttIds = new Set((event?.attendees || []).map(a => a.employee_id).filter(Boolean));
        // Beim Bearbeiten gilt der Ersteller als bereits beteiligt → nicht erneut warnen.
        if (isEdit) originalAttIds.add(currentUser.id);

        // Eigene Termine (Ersteller) MIT prüfen, plus alle Team-Teilnehmer.
        const ids = Array.from(new Set([currentUser.id, ...attendees.map(a => a.employee_id)]))
            .filter((id): id is string => !!id)
            .filter(id => !isEdit || !originalAttIds.has(id));
        if (ids.length === 0) return [];

        const { data } = await supabase.from('calendar_events')
            .select('id, title, start_at, end_at, all_day, employee_id, attendees')
            .eq('organization_id', organizationId)
            .lt('start_at', end.toISOString())
            .gt('end_at', start.toISOString());

        const rows = (data || []).filter((ev: any) => ev.id !== event?.id);
        const out: { personName: string; title: string; start_at: string; end_at: string; all_day: boolean }[] = [];
        for (const id of ids) {
            const emp = employees.find(e => e.id === id);
            const personName = id === currentUser.id
                ? t('calendar.you')
                : (emp?.name || attendees.find(a => a.employee_id === id)?.name || t('calendar.guest'));
            for (const ev of rows as any[]) {
                const involved = ev.employee_id === id
                    || (Array.isArray(ev.attendees) && ev.attendees.some((a: any) => a.employee_id === id));
                if (involved) out.push({ personName, title: ev.title || t('calendar.untitled'), start_at: ev.start_at, end_at: ev.end_at, all_day: !!ev.all_day });
            }
        }
        return out;
    };

    const handleSave = async () => {
        if (!title.trim()) { setTitleError(true); toast.error(t('calendar.titleMissing')); return; }
        if (!startDateStr || !endDateStr || `${endDateStr}${allDay ? '' : endTimeStr}` < `${startDateStr}${allDay ? '' : startTimeStr}`) { toast.error(t('calendar.rangeInvalid')); return; }

        // ── Externer Direkt-Edit: kein interner DB-Write, direkt zum Provider ──
        if (externalEdit) {
            if (!externalEdit.calendar.is_writable) {
                toast.error(t('calendar.readOnlyError'));
                return;
            }
            setSaving(true);
            const { start, end } = buildDates();
            const externalPayload = externalPayloadOf(start, end);
            try {
                await patchExternal(externalEdit.calendar, externalEdit.uid, externalPayload);
            } catch (e: any) {
                setSaving(false);
                console.error('[Kalender]', e); toast.error(t('calendar.syncFailed', { name: externalEdit.calendar.name }));
                return;
            }
            setSaving(false);
            toast.success(t('calendar.savedIn', { name: externalEdit.calendar.name }));
            onSaved();
            onClose();
            return;
        }

        setSaving(true);
        const { start, end } = buildDates();

        // Doppelbelegung prüfen — bei Konflikt erst doppelt bestätigen.
        const conflicts = await findConflicts(start, end);
        if (conflicts.length > 0) {
            setConflictList(conflicts);
            setShowConflictConfirm(true);
            setSaving(false);
            return;
        }

        await persistInternal(start, end);
    };

    const persistInternal = async (start: Date, end: Date) => {
        setSaving(true);
        const payload = {
            organization_id: organizationId,
            employee_id: currentUser.id,
            title: title.trim(),
            description: description || null,
            location: location || null,
            meeting_url: meetingUrl || null,
            start_at: start.toISOString(),
            end_at: end.toISOString(),
            all_day: allDay,
            color,
            attendees,
            visibility,
            target_calendar_id: targetCalendarId || null,
        };

        let savedEventId = event?.id;
        let dbError: any = null;

        if (isEdit) {
            const { error } = await supabase.from('calendar_events').update(payload).eq('id', event!.id);
            dbError = error;
        } else {
            const { data, error } = await supabase.from('calendar_events').insert(payload).select().single();
            savedEventId = data?.id;
            dbError = error;
        }

        if (dbError) {
            setSaving(false);
            console.error('[Kalender]', dbError.message); toast.error(t('calendar.eventSaveError'));
            return;
        }

        // ── External-Sync Flow ─────────────────────────────────────
        const externalPayload = externalPayloadOf(start, end);

        const prevExternalId = event?.source_external_id || undefined;
        const prevTargetId = event?.target_calendar_id || undefined;
        const targetChanged = isEdit && prevTargetId !== (targetCalendarId || undefined);
        let newExternalId: string | undefined = prevExternalId;

        // (1) Target gewechselt → alte externe Kopie löschen (best-effort)
        if (targetChanged && prevExternalId && prevTargetId) {
            const oldCal = externalCalendars.find(c => c.id === prevTargetId);
            if (oldCal) {
                try { await deleteExternal(oldCal, prevExternalId); }
                catch (e: any) { console.error('[Kalender]', e); toast.warning(t('calendar.copyLeft', { name: oldCal.name })); }
            }
            newExternalId = undefined;
        }

        // (2) Push/Update auf aktuellem Target
        if (targetCalendarId && savedEventId) {
            const targetCal = externalCalendars.find(c => c.id === targetCalendarId);
            if (targetCal?.is_writable) {
                try {
                    if (!targetChanged && prevExternalId) {
                        await patchExternal(targetCal, prevExternalId, externalPayload);
                    } else {
                        newExternalId = await pushExternal(targetCal, externalPayload);
                    }
                } catch (e: any) {
                    console.error('[Kalender]', e); toast.error(t('calendar.syncFailed', { name: targetCal.name }));
                }
            } else if (targetCal && !targetCal.is_writable) {
                toast.warning(t('calendar.readOnlyError'));
            }
        }

        // (3) source_external_id zurück in DB schreiben falls geändert
        if (savedEventId && newExternalId !== prevExternalId) {
            await supabase.from('calendar_events')
                .update({ source_external_id: newExternalId || null })
                .eq('id', savedEventId);
        }

        setSaving(false);
        onSaved();
        onClose();
    };

    const handleDelete = async () => {
        if (!event) return;

        // ── Externer Direkt-Edit: nur beim Provider löschen ──
        if (externalEdit) {
            if (!externalEdit.calendar.is_writable) {
                toast.error(t('calendar.readOnlyError'));
                return;
            }
            setSaving(true);
            try {
                await deleteExternal(externalEdit.calendar, externalEdit.uid);
            } catch (e: any) {
                setSaving(false);
                console.error('[Kalender]', e); toast.error(t('calendar.deleteError'));
                return;
            }
            setSaving(false);
            toast.success(t('calendar.deletedIn', { name: externalEdit.calendar.name }));
            onDeleted?.();
            onClose();
            return;
        }

        setSaving(true);

        // Externe Kopie zuerst löschen (best-effort) → kein Orphan zurück
        if (event.source_external_id && event.target_calendar_id) {
            const targetCal = externalCalendars.find(c => c.id === event.target_calendar_id);
            if (targetCal?.is_writable) {
                try { await deleteExternal(targetCal, event.source_external_id); }
                catch (e: any) { console.error('[Kalender]', e); toast.warning(t('calendar.copyLeft', { name: targetCal.name })); }
            }
        }

        const { error } = await supabase.from('calendar_events').delete().eq('id', event.id);
        if (error) {
            setSaving(false);
            console.error('[Kalender]', error.message); toast.error(t('calendar.deleteError'));
            return;
        }
        onDeleted?.();
        onClose();
    };

    const handleHide = async () => {
        if (!event) return;
        setSaving(true);
        const res = await authFetch('/api/calendar/hidden-events', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ employeeId: currentUser.id, organizationId, eventId: event.id }),
        });
        setSaving(false);
        if (!res.ok) { toast.error(t('calendar.eventSaveError')); return; }
        onHidden?.(event.id);
        onClose();
    };

    const handleCloseIntent = () => {
        if (isDirty) setShowCancelConfirm(true);
        else onClose();
    };

    const writableCalendars = externalCalendars.filter(c => c.is_writable);

    const LABEL = 'block mb-2 text-[12px] font-medium text-text-muted';
    const conflictText = conflictList.map(c => {
        const s = new Date(c.start_at);
        const time = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
        const when = c.all_day ? t('calendar.allDay') : `${time(s)} – ${time(new Date(c.end_at))}`;
        return `${c.personName}: ${c.title} (${s.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}, ${when})`;
    }).slice(0, 5).join(' · ');

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) handleCloseIntent(); }}>
            <div role="dialog" aria-modal="true" aria-label={t(isEdit ? 'calendar.editEvent' : 'calendar.newEvent')} className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-surface border border-default shadow-2xl p-7 space-y-6">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="ds-title">{t(isEdit ? 'calendar.editEvent' : 'calendar.newEvent')}</h2>
                    <button type="button" onClick={handleCloseIntent} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                {externalEdit && <p className="!mt-1.5 text-[13px] text-text-muted">{t('calendar.externalHint', { name: externalEdit.calendar.name })}</p>}

                <input
                    autoFocus placeholder={t('calendar.eventTitle')} aria-label={t('calendar.eventTitle')} value={title}
                    onChange={e => { setTitle(e.target.value); setTitleError(false); }}
                    onKeyDown={e => { if (e.key === 'Enter' && !loading) handleSave(); }}
                    className="input-field" style={{ borderColor: titleError ? 'var(--color-danger)' : undefined }}
                />

                <div>
                    <div className="grid grid-cols-2 gap-4">
                        <label><span className={LABEL}>{t('absences.from')}</span>
                            <input type="date" value={startDateStr} onChange={e => { setStartDate(e.target.value); if (endDateStr < e.target.value) setEndDate(e.target.value); }} className="input-field" />
                        </label>
                        <label><span className={LABEL}>{t('absences.to')}</span>
                            <input type="date" min={startDateStr} value={endDateStr} onChange={e => setEndDate(e.target.value)} className="input-field" />
                        </label>
                        {!allDay && (
                            <>
                                <select aria-label={t('calendar.startTime')} value={startTimeStr} onChange={e => changeStartTime(e.target.value)} className="input-field">{TIME_OPTIONS.map(x => <option key={x}>{x}</option>)}</select>
                                <select aria-label={t('calendar.endTime')} value={endTimeStr} onChange={e => setEndTime(e.target.value)} className="input-field">{TIME_OPTIONS.map(x => <option key={x}>{x}</option>)}</select>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-3 mt-4 text-[13px] text-text-secondary">
                        <button type="button" role="switch" aria-checked={allDay} aria-label={t('calendar.allDay')} onClick={() => setAllDay(!allDay)} className="switch" />
                        {t('calendar.allDay')}
                    </div>
                </div>

                {providerSupportsAttendees && (
                    <div ref={attRef} className="relative">
                        <span className={LABEL}>{t('calendar.guests')}</span>
                        {attendees.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-3">
                                {attendees.map((a, i) => {
                                    const emp = employees.find(e => e.id === a.employee_id);
                                    return (
                                        <span key={i} title={a.email} className="inline-flex items-center gap-2 h-8 pl-1.5 pr-1 rounded-full bg-subtle text-[12px] text-text-primary">
                                            <UserAvatar src={emp?.avatar_url} name={a.name} initials={emp?.initials} size="xs" />
                                            <span className="max-w-[160px] truncate">{a.name}</span>
                                            <button type="button" onClick={() => removeAttendee(i)} aria-label={t('calendar.removeGuest', { name: a.name })} className="p-1 text-text-muted hover:text-text-primary"><X size={13} /></button>
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                        <div className="flex gap-2">
                            <input
                                value={attendeeInput} placeholder={t('calendar.guestPlaceholder')} aria-label={t('calendar.guests')}
                                onChange={e => { setAttendeeInput(e.target.value); setShowEmpDropdown(true); }} onFocus={() => setShowEmpDropdown(true)}
                                onKeyDown={e => { if (e.key === 'Enter') { if (attendeeInput.includes('@')) addExternalAttendee(); else if (attendeeInput && filteredEmps[0]) addEmployee(filteredEmps[0]); } }}
                                className="input-field"
                            />
                            {attendeeInput.includes('@') && <button type="button" onClick={addExternalAttendee} aria-label={t('common.add')} className="btn-secondary"><Plus size={15} /></button>}
                        </div>
                        {showEmpDropdown && filteredEmps.length > 0 && (
                            <div className="absolute inset-x-0 top-full mt-1.5 z-20 p-1.5 rounded-2xl bg-surface border border-default shadow-lg">
                                {filteredEmps.slice(0, 5).map(emp => (
                                    <button key={emp.id} type="button" onClick={() => addEmployee(emp)} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-[13px] text-text-primary hover:bg-hover transition-colors">
                                        <UserAvatar src={emp.avatar_url} name={emp.name} initials={emp.initials} size="xs" /> {emp.name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <div className="space-y-3">
                    <div className="relative"><MapPin size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" /><input value={location} onChange={e => setLocation(e.target.value)} placeholder={t('calendar.location')} aria-label={t('calendar.location')} className="input-field !pl-10" /></div>
                    <div className="relative"><Video size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" /><input value={meetingUrl} onChange={e => setMeetingUrl(e.target.value)} placeholder={t('calendar.meetingLink')} aria-label={t('calendar.meetingLink')} className="input-field !pl-10" /></div>
                    {isEdit && /^https?:\/\//i.test(meetingUrl) && <a href={meetingUrl} target="_blank" rel="noopener noreferrer" className="btn-dark h-10 w-full"><Video size={15} /> {t('calendar.join')}</a>}
                </div>

                <RichTextEditor value={description} onChange={setDesc} placeholder={t('calendar.notes')} minHeight={70} compact />

                {!isExternalEdit && (
                    <>
                        {writableCalendars.length > 0 && (
                            <label className="block"><span className={LABEL}>{t('calendar.saveIn')}</span>
                                <select value={targetCalendarId} onChange={e => setTargetCalendarId(e.target.value)} className="input-field">
                                    <option value="">{t('calendar.internal')}</option>
                                    {writableCalendars.map(cal => <option key={cal.id} value={cal.id}>{cal.name}</option>)}
                                </select>
                            </label>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex gap-2" role="radiogroup" aria-label={t('calendar.color')}>
                                {(Object.keys(EVENT_COLORS) as EventColor[]).map(c => (
                                    <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={t(`calendar.colors.${c}`)} title={t(`calendar.colors.${c}`)} onClick={() => setColor(c)} className="w-5 h-5 rounded-full" style={{ background: EVENT_COLORS[c], outline: color === c ? `2px solid ${EVENT_COLORS[c]}` : undefined, outlineOffset: 2 }} />
                                ))}
                            </div>
                            <button type="button" aria-pressed={visibility === 'private'} onClick={() => setVisibility(visibility === 'private' ? 'public' : 'private')} title={t('calendar.privateHint')} className={`filter-pill ${visibility === 'private' ? 'active' : ''}`}><Lock size={13} /> {t('calendar.private')}</button>
                        </div>
                    </>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex -ml-3">
                        {isEdit && <button type="button" onClick={() => setShowDeleteConfirm(true)} className="btn-ghost"><Trash2 size={15} /> {t('common.delete')}</button>}
                        {isEdit && !isExternalEdit && <button type="button" onClick={() => setShowHideConfirm(true)} className="btn-ghost"><EyeOff size={15} /> {t('calendar.hide')}</button>}
                    </div>
                    <div className="flex gap-2">
                        {!isEdit && <button type="button" onClick={handleCloseIntent} className="btn-ghost">{t('common.cancel')}</button>}
                        <button type="button" onClick={handleSave} disabled={loading} className="btn-dark h-10">{t(isEdit ? 'common.save' : 'common.create')}</button>
                    </div>
                </div>
            </div>

            <ConfirmModal isOpen={showCancelConfirm} type="warning" title={t('calendar.discardTitle')} message={t('calendar.discardText')} confirmText={t('calendar.discard')} cancelText={t('calendar.keepEditing')} onConfirm={onClose} onCancel={() => setShowCancelConfirm(false)} />
            <ConfirmModal isOpen={showDeleteConfirm} type="danger" isLoading={loading} title={t('calendar.deleteTitle')} message={t('calendar.deleteText', { name: event?.title })} confirmText={t('common.delete')} cancelText={t('common.cancel')} onConfirm={handleDelete} onCancel={() => setShowDeleteConfirm(false)} />
            <ConfirmModal isOpen={showHideConfirm} type="info" isLoading={loading} title={t('calendar.hideTitle')} message={t('calendar.hideText')} confirmText={t('calendar.hide')} cancelText={t('common.cancel')} onConfirm={handleHide} onCancel={() => setShowHideConfirm(false)} />
            <ConfirmModal
                isOpen={showConflictConfirm} type="warning" isLoading={loading} title={t('calendar.conflictTitle')} message={conflictText}
                confirmText={t('calendar.conflictSave')} cancelText={t('common.cancel')} onCancel={() => setShowConflictConfirm(false)}
                onConfirm={async () => { setShowConflictConfirm(false); const { start, end } = buildDates(); await persistInternal(start, end); }}
            />
        </div>,
        document.body,
    );
}
