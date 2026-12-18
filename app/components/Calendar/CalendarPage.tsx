'use client';
import ScreenSkeleton from '../UI/ScreenSkeleton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCreateShortcut } from '../../hooks/useCreateShortcut';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCalendarData, type SyncError } from '../../context/CalendarDataContext';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { supabase } from '../../supabaseClient';
import { Absence, CalendarEvent, CalendarView, Employee, ParsedExternalEvent } from '../../types';
import { holidaysInMonth, shownAbsenceType } from '../../utils/absences';
import { currentAccessToken } from '../../utils/authFetch';
import { CalItem, absenceItem, employeeColor, monthGrid, onDay, toItem } from '../../utils/calendar';
import { addDays, isoLocal, mondayOf } from '../../utils/date';
import { ABSENCE_STYLE } from '../Absences/styles';
import TimeEntryModal from '../Modals/TimeEntryModal';
import PeriodNavigator from '../UI/PeriodNavigator';
import ViewSwitcher from '../UI/ViewSwitcher';
import CalendarFilters from './CalendarFilters';
import { ItemActions } from './EventChip';
import EventDetailModal from './EventDetailModal';
import EventModal, { ExternalEditContext } from './EventModal';
import MonthGrid from './MonthGrid';
import TimeGrid from './TimeGrid';

interface Draft { event: CalendarEvent | null; external: ExternalEditContext | null; start?: Date; allDay?: boolean }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export default function CalendarPage({ me, employees }: { me: Employee; employees: Employee[] }) {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const { projects, agencySettings } = useApp();
    const orgId = me.organization_id!;
    const {
        initialLoading, setRange, visibleEmployeeIds, setVisibleEmployeeIds, ownEvents, teamEvents, externalCalendars, externalEvents, teamExternalEvents,
        hiddenEventIds, hiddenExternalKeys, syncErrors, refreshExternals, refreshExternalCalendars, hideEventLocally, hideExternalEvent,
    } = useCalendarData();

    const [view, setView] = useState<CalendarView>('week');
    useEffect(() => {
        if (window.matchMedia('(max-width: 767px)').matches) setView('day');
    }, []);
    const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
    const [showOwn, setShowOwn] = useState(true);
    const [showAbsences, setShowAbsences] = useLocalStorage('cal:absences', true);
    const [absences, setAbsences] = useState<Absence[]>([]);
    const [draft, setDraft] = useState<Draft | null>(null);
    useCreateShortcut(() => { setDraft({ event: null, external: null }); });
    const [detail, setDetail] = useState<CalItem | null>(null);
    const [booking, setBooking] = useState<CalItem | null>(null);
    const [errorsHidden, setErrorsHidden] = useState(false);

    // Sichtbare Kollegen: gemerkte Auswahl, sonst alle mit freigegebenem Kalender.
    const teamKey = `cal:visibleEmployees:${orgId}:${me.id}`;
    const teamReady = useRef('');
    useEffect(() => {
        if (teamReady.current === teamKey || employees.length === 0) return;
        teamReady.current = teamKey;
        let stored: string[] | null = null;
        try { stored = JSON.parse(localStorage.getItem(teamKey) ?? 'null'); } catch { /* unlesbar = keine Auswahl */ }
        setVisibleEmployeeIds(employees
            .filter(e => e.id !== me.id && (Array.isArray(stored) ? stored.includes(e.id) : e.calendar_shared_with_team !== false))
            .map(e => e.id));
    }, [employees, me.id, teamKey, setVisibleEmployeeIds]);
    const setTeam = (ids: string[]) => {
        setVisibleEmployeeIds(ids);
        try { localStorage.setItem(teamKey, JSON.stringify(ids)); } catch { /* nur Komfort */ }
    };

    useEffect(() => { if (syncErrors.length > 0) setErrorsHidden(false); }, [syncErrors]);

    const range = useMemo(() => {
        if (view === 'day') return [anchor];
        if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(mondayOf(anchor), i));
        return monthGrid(anchor);
    }, [view, anchor]);
    const from = range[0];
    const to = range[range.length - 1];

    useEffect(() => { setRange(from, new Date(addDays(to, 1).getTime() - 1)); }, [from, to, setRange]);

    useEffect(() => {
        if (!showAbsences) return;
        let stale = false;
        const load = async () => {
            const { data, error } = await supabase.from('absences').select('*')
                .eq('organization_id', orgId).eq('status', 'approved').lte('start_date', isoLocal(to)).gte('end_date', isoLocal(from));
            if (stale) return;
            if (error) toast.error(t('absences.loadError'), { id: 'cal-absences' });
            else setAbsences(data as Absence[]);
        };
        load();
        const ch = supabase.channel(`calendar-absences:${orgId}`)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'absences', filter: `organization_id=eq.${orgId}` }, load)
            .subscribe();
        return () => { stale = true; supabase.removeChannel(ch); };
    }, [showAbsences, orgId, from, to, t]);

    const country: string = (agencySettings as any)?.country_code || 'DE';
    const state: string | null = (agencySettings as any)?.federal_state || null;
    const holidays = useMemo(() => {
        const map = new Map<string, string>();
        const months = new Set(range.map(d => d.getFullYear() * 12 + d.getMonth()));
        months.forEach(m => holidaysInMonth(Math.floor(m / 12), m % 12, country, state).forEach((name, d) => map.set(isoLocal(new Date(Math.floor(m / 12), m % 12, d)), name)));
        return map;
    }, [range, country, state]);

    const items = useMemo(() => {
        const name = (id?: string) => employees.find(e => e.id === id)?.name;
        const own = showOwn ? ownEvents.filter(e => !hiddenEventIds.has(e.id)) : [];
        const denied = new Set(employees.filter(e => e.calendar_shared_with_team === false).map(e => e.id));
        const team = teamEvents.filter(e => visibleEmployeeIds.includes(e.employee_id) && !denied.has(e.employee_id));
        // In Vela gespeicherte und nach außen gespiegelte Termine kommen vom Anbieter zurück: nur das Original zeigen.
        const mirrored = new Set([...own, ...team].map(e => e.source_external_id).filter(Boolean));
        const shown = (e: ParsedExternalEvent) => !(e.uid && mirrored.has(e.uid)) && !hiddenExternalKeys.has(`${e.uid || ''}|${e.externalCalendarId}`);
        const list: CalItem[] = [
            ...own.map(e => toItem('own', e, e.color)),
            ...externalEvents.filter(e => shown(e) && externalCalendars.some(c => c.id === e.externalCalendarId && c.is_visible))
                .map(e => toItem('external', e, externalCalendars.find(c => c.id === e.externalCalendarId)!.color)),
            ...team.map(e => toItem('team', e, employeeColor(e.employee_id), name(e.employee_id))),
            ...teamExternalEvents.filter(e => visibleEmployeeIds.includes(e.ownerEmployeeId || '') && shown(e)).map(e => toItem('team', e, employeeColor(e.ownerEmployeeId || ''), name(e.ownerEmployeeId))),
        ];
        if (showAbsences) {
            list.push(...absences.filter(a => a.employee_id === me.id || visibleEmployeeIds.includes(a.employee_id)).map(a => {
                const type = shownAbsenceType(a, me, employees);
                return absenceItem(a, `${name(a.employee_id) ?? ''} · ${t(`absences.type.${type}`)}`, type === 'home_office' ? 'var(--text-placeholder)' : ABSENCE_STYLE[type].dot);
            }));
        }
        return list;
    }, [ownEvents, teamEvents, externalEvents, teamExternalEvents, externalCalendars, hiddenEventIds, hiddenExternalKeys, employees, absences, visibleEmployeeIds, showOwn, showAbsences, me, t]);

    // Samstag und Sonntag nur, wenn dort etwas liegt.
    const days = view === 'week' ? (() => {
        const weekend = range.slice(5).some(d => isoLocal(d) === isoLocal(new Date()) || items.some(i => onDay(i, d) && i.kind !== 'absence'));
        return weekend ? range : range.slice(0, 5);
    })() : range;

    const move = useCallback((dir: 1 | -1) => setAnchor(a => view === 'month'
        ? new Date(a.getFullYear(), a.getMonth() + dir, 1)
        : addDays(a, view === 'week' ? dir * 7 : dir)), [view]);
    const openDay = (d: Date) => { setAnchor(d); setView('day'); };
    const create = (start?: Date, allDay?: boolean) => setDraft({ event: null, external: null, start, allDay });

    const busy = !!draft || !!detail || !!booking;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement;
            if (busy || e.metaKey || e.ctrlKey || e.altKey || el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
            if (document.querySelector('[aria-modal="true"]')) return;
            const run: Record<string, () => void> = {
                t: () => setAnchor(startOfDay(new Date())), d: () => setView('day'), w: () => setView('week'), m: () => setView('month'),
                arrowleft: () => move(-1), arrowright: () => move(1), n: () => setDraft({ event: null, external: null }),
            };
            const action = run[e.key.toLowerCase()];
            if (action) { e.preventDefault(); action(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [busy, move]);

    const actions: ItemActions = {
        onOpen: item => {
            if (item.kind === 'absence') router.push('/abwesenheiten');
            else if (item.kind === 'own') setDraft({ event: item.event as CalendarEvent, external: null });
            else setDetail(item);
        },
        onHide: item => { const e = item.event as ParsedExternalEvent; hideExternalEvent(e.uid!, e.externalCalendarId); },
        onBook: setBooking,
    };

    const writable = (item: CalItem | null) => {
        const e = item?.event;
        return e && 'externalCalendarId' in e && e.uid ? externalCalendars.find(c => c.id === e.externalCalendarId && c.is_writable) : undefined;
    };
    const editExternal = () => {
        const cal = writable(detail)!;
        const e = detail!.event as ParsedExternalEvent;
        setDetail(null);
        setDraft({
            external: { calendar: cal, uid: e.uid! },
            event: {
                id: e.id, organization_id: orgId, employee_id: me.id, title: e.title, description: e.description ?? null, location: e.location ?? null,
                start_at: e.start_at, end_at: e.end_at, all_day: e.all_day, color: 'blue', attendees: [], visibility: 'public',
                meeting_url: e.meeting_url ?? null, source_external_id: e.uid, target_calendar_id: cal.id,
            } as unknown as CalendarEvent,
        });
    };

    const reconnect = async (e: SyncError) => {
        const at = await currentAccessToken();
        if (!at) { toast.error(t('calendar.sessionExpired')); return; }
        const params = new URLSearchParams({ at, name: e.calendarName, returnUrl: '/kalender' });
        window.location.href = `${e.providerType === 'google' ? '/api/auth/google-calendar' : '/api/auth/microsoft'}?${params}`;
    };

    const label = view === 'day' ? anchor.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
        : view === 'month' ? anchor.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' })
        : new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).formatRange(days[0], days[days.length - 1]);

    return (
        <div className="page h-full flex flex-col">
            <header className="page-head !mb-4">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <h1 className="ds-display">{t('calendar.title')}</h1>
                    <ViewSwitcher<CalendarView> value={view} onChange={setView} options={(['day', 'week', 'month'] as const).map(v => ({ value: v, label: t(`calendar.${v}`) }))} />
                    <PeriodNavigator
                        onPrev={() => move(-1)} onNext={() => move(1)} centerLabel={label} centerMinWidth={130}
                        hoverLabel={t('calendar.today')} onCenterClick={() => setAnchor(startOfDay(new Date()))}
                        prevTitle={t('calendar.prev')} nextTitle={t('calendar.next')}
                    />
                </div>
                <button type="button" onClick={() => create()} className="btn-dark">{t('calendar.event')}</button>
            </header>

            <div className="mb-5">
                <CalendarFilters
                    me={me} employees={employees} calendars={externalCalendars} teamIds={visibleEmployeeIds}
                    showOwn={showOwn} showAbsences={showAbsences} onOwn={() => setShowOwn(v => !v)} onAbsences={() => setShowAbsences(v => !v)}
                    onTeam={setTeam} onChanged={refreshExternalCalendars}
                />
            </div>

            {syncErrors.length > 0 && !errorsHidden && (
                <div className="mb-5 pl-5 pr-2 py-2.5 rounded-2xl bg-danger-subtle text-danger-text text-[13px] flex items-start gap-3">
                    <ul className="flex-1 min-w-0 space-y-1.5 py-1.5">
                        {syncErrors.map(e => {
                            const oauth = ['google', 'outlook', 'teams'].includes(e.providerType);
                            return (
                                <li key={e.calendarId} className="flex flex-wrap items-center gap-x-4">
                                    <span>{t(e.isAuthError ? 'calendar.authError' : 'calendar.syncError', { name: e.calendarName })}</span>
                                    {e.isAuthError && e.providerType !== 'ical' && (oauth
                                        ? <button type="button" onClick={() => reconnect(e)} className="font-semibold underline underline-offset-4">{t('calendar.reconnect')}</button>
                                        : <a href="/einstellungen?section=kalender" className="font-semibold underline underline-offset-4">{t('calendar.updatePassword')}</a>)}
                                </li>
                            );
                        })}
                    </ul>
                    <button type="button" onClick={() => setErrorsHidden(true)} aria-label={t('common.close')} className="p-2"><X size={15} /></button>
                </div>
            )}

            <div className="card flex-1 min-h-[460px]">
                {initialLoading ? <ScreenSkeleton body/> : view === 'month'
                    ? <MonthGrid anchor={anchor} items={items} holidays={holidays} actions={actions} onCreate={d => create(d, true)} onDay={openDay} />
                    : <TimeGrid key={view} days={days} items={items} holidays={holidays} actions={actions} onSlot={create} onDay={openDay} />}
            </div>

            {draft && (
                <EventModal
                    event={draft.event} externalEdit={draft.external} defaultStart={draft.start} defaultAllDay={draft.allDay}
                    currentUser={me} employees={employees} organizationId={orgId} externalCalendars={externalCalendars}
                    onClose={() => setDraft(null)}
                    onSaved={() => { if (draft.external) refreshExternals(); }}
                    onDeleted={() => { if (draft.external) refreshExternals(); }}
                    onHidden={hideEventLocally}
                />
            )}
            {detail && <EventDetailModal item={detail} employees={employees} canEdit={!!writable(detail)} actions={actions} onEdit={editExternal} onClose={() => setDetail(null)} />}
            <TimeEntryModal
                isOpen={!!booking} onClose={() => setBooking(null)} currentUser={me} projects={projects} onEntryCreated={() => toast.success(t('calendar.booked'))}
                defaultDate={booking?.start} prefillDescription={booking?.title}
                prefillHours={booking ? Math.round(((booking.end.getTime() - booking.start.getTime()) / 3600000) * 4) / 4 : undefined}
            />
        </div>
    );
}
