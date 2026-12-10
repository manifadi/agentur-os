import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Clock, EyeOff, MapPin, Timer, Video } from 'lucide-react';
import { CalendarEvent, ParsedExternalEvent } from '../../types';
import { CalItem, tint } from '../../utils/calendar';
import { detectMeetingUrl } from '../../utils/meetingUrl';

export interface ItemActions {
    onOpen: (item: CalItem) => void;
    onHide: (item: CalItem) => void;
    onBook: (item: CalItem) => void;
}

export function itemTime(i: CalItem, locale: string): string {
    const time = (d: Date) => d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    if (i.allDay) {
        const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
        return i.first < i.last ? new Intl.DateTimeFormat(locale, opts).formatRange(i.first, i.last) : i.first.toLocaleDateString(locale, opts);
    }
    if (i.first < i.last) return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).formatRange(i.start, i.end);
    return `${time(i.start)} – ${time(i.end)}`;
}

/** Nur eigene, schon begonnene Termine mit Uhrzeit lassen sich als Zeit buchen. */
export const isBookable = (i: CalItem) => (i.kind === 'own' || i.kind === 'external') && !i.allDay && i.start.getTime() < Date.now();

export const meetingUrlOf = (e?: CalendarEvent | ParsedExternalEvent) => e?.meeting_url || detectMeetingUrl(e?.description, e?.location)?.url;

/** Termin im Raster. Zeigt beim Überfahren die wichtigsten Angaben und Aktionen. */
export default function EventChip({ item, actions, className = '', style, children }: {
    item: CalItem; actions: ItemActions; className?: string; style?: React.CSSProperties; children?: React.ReactNode;
}) {
    const { t, i18n } = useTranslation();
    const ref = useRef<HTMLButtonElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
    useEffect(() => () => clearTimeout(timer.current), []);

    const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
    const show = () => later(() => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const fitsRight = r.right + 276 < window.innerWidth;
        setPos({ left: fitsRight ? r.right + 8 : Math.max(8, r.left - 268), top: Math.max(8, Math.min(r.top, window.innerHeight - 220)) });
    }, 380);
    const hide = () => later(() => setPos(null), 160);
    const act = (fn: (i: CalItem) => void) => { clearTimeout(timer.current); setPos(null); fn(item); };

    const event = item.event;
    const url = meetingUrlOf(event);
    const place = event?.location && !event.location.startsWith('http') ? event.location : null;
    const row = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] text-text-primary hover:bg-hover transition-colors';

    return (
        <>
            <button
                ref={ref} type="button" onClick={e => { e.stopPropagation(); act(actions.onOpen); }}
                onMouseEnter={show} onMouseLeave={hide}
                className={`text-left overflow-hidden transition-[filter] hover:brightness-95 ${className}`}
                style={{ ...tint(item.color), ...style }}
            >
                {children ?? <span className="block truncate">{item.title}</span>}
            </button>
            {pos && createPortal(
                <div onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={hide} className="fixed z-[120] w-[260px] p-2 rounded-2xl bg-surface border border-default shadow-lg" style={pos}>
                    <div className="px-3 pt-2 pb-2.5 space-y-1.5 text-[12px] text-text-muted">
                        <p className="text-[14px] font-semibold text-text-primary break-words">{item.title}</p>
                        <p className="flex items-center gap-2"><Clock size={13} className="shrink-0" />{itemTime(item, i18n.language)}</p>
                        {place && <p className="flex items-center gap-2"><MapPin size={13} className="shrink-0" /><span className="truncate">{place}</span></p>}
                        {(item.person || (event && 'calendarName' in event && event.calendarName)) && <p className="truncate">{item.person || (event as ParsedExternalEvent).calendarName}</p>}
                    </div>
                    {url && <a href={url} target="_blank" rel="noopener noreferrer" className={row}><Video size={15} />{t('calendar.join')}</a>}
                    {isBookable(item) && <button type="button" onClick={() => act(actions.onBook)} className={row}><Timer size={15} />{t('calendar.book')}</button>}
                    {event && 'externalCalendarId' in event && event.uid && <button type="button" onClick={() => act(actions.onHide)} className={row}><EyeOff size={15} />{t('calendar.hide')}</button>}
                </div>,
                document.body,
            )}
        </>
    );
}
