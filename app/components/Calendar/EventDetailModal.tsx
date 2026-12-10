'use client';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, MapPin, Timer, Video, X } from 'lucide-react';
import { CalendarEvent, Employee } from '../../types';
import { CalItem } from '../../utils/calendar';
import UserAvatar from '../UI/UserAvatar';
import { ItemActions, isBookable, itemTime, meetingUrlOf } from './EventChip';

/** Termin ansehen, der nicht im eigenen Vela-Kalender liegt. */
export default function EventDetailModal({ item, employees, canEdit, actions, onEdit, onClose }: {
    item: CalItem;
    employees: Employee[];
    canEdit: boolean;
    actions: ItemActions;
    onEdit: () => void;
    onClose: () => void;
}) {
    const { t, i18n } = useTranslation();
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const event = item.event!;
    const url = meetingUrlOf(event);
    const attendees = (event as CalendarEvent).attendees ?? [];
    const origin = item.person || ('calendarName' in event ? event.calendarName : '');
    const external = 'externalCalendarId' in event && !!event.uid;

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/40 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div role="dialog" aria-modal="true" aria-label={item.title} className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-surface border border-default shadow-2xl p-7">
                <div className="flex items-start gap-3">
                    <span className="w-2.5 h-2.5 mt-[7px] shrink-0 rounded-full" style={{ background: item.color }} />
                    <div className="flex-1 min-w-0">
                        <h2 className="ds-title break-words">{item.title}</h2>
                        <p className="mt-1.5 text-[13px] text-text-muted">{[item.allDay || item.first < item.last ? '' : item.first.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }), itemTime(item, i18n.language)].filter(Boolean).join(' · ')}</p>
                        {origin && <p className="mt-0.5 text-[13px] text-text-muted">{origin}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label={t('common.close')} className="side-icon-btn -mr-2 -mt-1.5"><X size={17} /></button>
                </div>
                {url && <a href={url} target="_blank" rel="noopener noreferrer" className="btn-dark h-10 w-full mt-6"><Video size={15} /> {t('calendar.join')}</a>}
                {event.location && <p className="flex items-start gap-2.5 mt-6 text-[13px] text-text-secondary break-words min-w-0"><MapPin size={15} className="shrink-0 mt-0.5 text-text-muted" /><span className="min-w-0 break-words">{event.location}</span></p>}
                {event.description && <p className="mt-6 text-[13px] leading-relaxed text-text-secondary whitespace-pre-wrap break-words">{withLinks(event.description.replace(/<[^>]+>/g, ''))}</p>}
                {attendees.length > 0 && (
                    <ul className="mt-6 space-y-3">
                        {attendees.map((a, i) => {
                            const e = employees.find(x => x.id === a.employee_id);
                            return <li key={i} className="flex items-center gap-3 text-[13px] text-text-primary"><UserAvatar src={e?.avatar_url} name={a.name} initials={e?.initials} size="xs" /><span className="truncate">{a.name}</span></li>;
                        })}
                    </ul>
                )}
                {(external || canEdit || isBookable(item)) && (
                    <div className="flex flex-wrap justify-end gap-2 mt-8">
                        {external && <button type="button" onClick={() => { actions.onHide(item); onClose(); }} className="btn-ghost mr-auto -ml-3"><EyeOff size={15} /> {t('calendar.hide')}</button>}
                        {isBookable(item) && <button type="button" onClick={() => { onClose(); actions.onBook(item); }} className="btn-secondary"><Timer size={15} /> {t('calendar.book')}</button>}
                        {canEdit && <button type="button" onClick={onEdit} className="btn-dark h-10">{t('common.edit')}</button>}
                    </div>
                )}
            </div>
        </div>
    );
}

const withLinks = (text: string) => text.split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => (
    i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 break-all">{part}</a> : part
));
