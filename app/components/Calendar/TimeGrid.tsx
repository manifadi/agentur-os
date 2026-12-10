import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '../../hooks/useNow';
import { CalItem, bannerBars, dayBlocks } from '../../utils/calendar';
import { isoLocal } from '../../utils/date';
import { computeOverlapLayout } from '../../utils/overlapLayout';
import EventChip, { ItemActions, itemTime } from './EventChip';

const HOUR = 60;          // Pixel je Stunde, also 1 px pro Minute
const BANNER = 28;
const MAX_LANES = 3;

/** Tages- und Wochenansicht: Ganztagszeile oben, darunter das Stundenraster. */
export default function TimeGrid({ days, items, holidays, actions, onSlot, onDay }: {
    days: Date[];
    items: CalItem[];
    holidays: Map<string, string>;
    actions: ItemActions;
    onSlot: (start: Date, allDay?: boolean) => void;
    onDay: (d: Date) => void;
}) {
    const { t, i18n } = useTranslation();
    const scroll = useRef<HTMLDivElement>(null);
    const [allLanes, setAllLanes] = useState(false);
    const now = new Date(useNow(true, 60_000));
    const todayIso = isoLocal(now);

    useEffect(() => { if (scroll.current) scroll.current.scrollTop = 8 * HOUR - 14; }, []);

    const bars = useMemo(() => bannerBars(items, days), [items, days]);
    const lanes = Math.max(0, ...bars.map(b => b.lane + 1));
    const shownLanes = allLanes ? lanes : Math.min(lanes, MAX_LANES);
    const hidden = bars.filter(b => b.lane >= shownLanes).length;
    const cols = { gridTemplateColumns: `56px repeat(${days.length}, minmax(${days.length > 1 ? 96 : 0}px, 1fr))` };
    const bg = (d: Date) => isoLocal(d) === todayIso && days.length > 1 ? 'color-mix(in srgb, var(--bg-hover) 50%, transparent)' : undefined;

    return (
        <div ref={scroll} className="h-full overflow-auto custom-scrollbar">
            <div className="min-w-full w-max grid" style={cols}>
                {/* Kopf und Ganztagszeile bleiben beim Scrollen stehen */}
                <div className="sticky top-0 z-30 col-span-full grid grid-cols-[subgrid] bg-surface border-b border-default">
                    <span className="sticky left-0 bg-surface z-10" />
                    {days.map(d => {
                        const today = isoLocal(d) === todayIso;
                        const holiday = holidays.get(isoLocal(d));
                        return (
                            <div key={isoLocal(d)} className="min-w-0 py-4 text-center">
                                <button
                                    type="button" onClick={() => onDay(d)} title={d.toLocaleDateString(i18n.language, { dateStyle: 'full' })}
                                    className={`px-3 py-1 rounded-full text-[13px] tabular-nums transition-colors ${today ? 'font-semibold' : 'text-text-muted hover:bg-hover'}`}
                                    style={today ? { background: 'var(--ink-surface)', color: 'var(--ink-text)' } : undefined}
                                >
                                    {d.toLocaleDateString(i18n.language, { weekday: days.length > 1 ? 'short' : 'long' })} {d.getDate()}
                                </button>
                                {holiday && <span className="block mt-1 px-1 text-[12px] truncate text-text-muted">{holiday}</span>}
                            </div>
                        );
                    })}
                    <div className="col-span-full relative grid grid-cols-[subgrid] border-t border-default" style={{ height: shownLanes * BANNER + 12 + (hidden || allLanes && lanes > MAX_LANES ? 22 : 0) }}>
                        <span className="sticky left-0 z-10 bg-surface" />
                        {days.map(d => (
                            <button key={isoLocal(d)} type="button" tabIndex={-1} onClick={() => onSlot(d, true)} aria-label={t('calendar.newAllDay')} className="border-l border-default hover:bg-hover/50 transition-colors" style={{ background: bg(d) }} />
                        ))}
                        <div className="absolute inset-y-0 right-0 left-[56px] pointer-events-none">
                            {bars.filter(b => b.lane < shownLanes).map(b => (
                                <EventChip
                                    key={b.item.id} item={b.item} actions={actions}
                                    className="absolute h-6 px-2.5 rounded-sm text-[12px] font-medium pointer-events-auto"
                                    style={{ left: `calc(${(b.from / days.length) * 100}% + 4px)`, width: `calc(${((b.to - b.from + 1) / days.length) * 100}% - 8px)`, top: 6 + b.lane * BANNER }}
                                />
                            ))}
                            {(hidden > 0 || (allLanes && lanes > MAX_LANES)) && (
                                <button type="button" onClick={() => setAllLanes(v => !v)} className="absolute left-2 bottom-1.5 px-2 text-[12px] text-text-muted hover:text-text-primary pointer-events-auto">
                                    {allLanes ? t('calendar.less') : t('calendar.more', { count: hidden })}
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="sticky left-0 z-20 bg-surface relative" style={{ height: 24 * HOUR }}>
                    {Array.from({ length: 23 }, (_, i) => i + 1).map(h => (
                        <span key={h} className="absolute right-3 -translate-y-1/2 text-[12px] tabular-nums text-text-muted" style={{ top: h * HOUR }}>{String(h).padStart(2, '0')}</span>
                    ))}
                </div>
                {days.map(d => {
                    const blocks = dayBlocks(items, d);
                    const layout = computeOverlapLayout(blocks.map(b => ({ id: b.item.id, start_at: b.item.start.toISOString(), end_at: new Date(Math.max(b.item.end.getTime(), b.item.start.getTime() + 20 * 60000)).toISOString() })));
                    return (
                        <div key={isoLocal(d)} className="relative min-w-0 border-l border-default" style={{ height: 24 * HOUR, background: bg(d) }}>
                            {Array.from({ length: 24 }, (_, h) => (
                                <button
                                    key={h} type="button" tabIndex={-1}
                                    onClick={() => onSlot(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h))}
                                    aria-label={t('calendar.newAt', { time: `${String(h).padStart(2, '0')}:00` })}
                                    className="absolute inset-x-0 border-t border-default hover:bg-hover/50 transition-colors" style={{ top: h * HOUR, height: HOUR }}
                                />
                            ))}
                            {blocks.map(({ item, from, to }) => {
                                const { col, totalCols } = layout.get(item.id)!;
                                const height = to - from - 2;
                                return (
                                    <EventChip
                                        key={item.id} item={item} actions={actions}
                                        className={`absolute z-10 px-2.5 rounded-sm text-[12px] leading-tight flex flex-col ${height < 40 ? 'justify-center' : 'py-2'}`}
                                        style={{ top: from + 1, height, left: `calc(${(col / totalCols) * 100}% + 3px)`, width: `calc(${100 / totalCols}% - 6px)` }}
                                    >
                                        <span className={`font-semibold shrink-0 ${height > 70 ? 'line-clamp-2' : 'truncate'}`}>{item.title}</span>
                                        {height >= 40 && <span className="mt-1 opacity-80 truncate shrink-0">{[itemTime(item, i18n.language), item.person].filter(Boolean).join(' · ')}</span>}
                                    </EventChip>
                                );
                            })}
                            {isoLocal(d) === todayIso && (
                                <div className="absolute inset-x-0 z-[15] pointer-events-none h-px" style={{ top: now.getHours() * 60 + now.getMinutes(), background: 'var(--brand)' }}>
                                    <span className="absolute -left-1 -top-1 w-2 h-2 rounded-full" style={{ background: 'var(--brand)' }} />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
