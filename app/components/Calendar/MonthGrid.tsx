import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CalItem, isBanner, monthGrid, onDay } from '../../utils/calendar';
import { isoLocal } from '../../utils/date';
import EventChip, { ItemActions } from './EventChip';

const MAX = 3;

export default function MonthGrid({ anchor, items, holidays, actions, onCreate, onDay: openDay }: {
    anchor: Date;
    items: CalItem[];
    holidays: Map<string, string>;
    actions: ItemActions;
    onCreate: (d: Date) => void;
    onDay: (d: Date) => void;
}) {
    const { t, i18n } = useTranslation();
    const days = useMemo(() => monthGrid(anchor), [anchor]);
    const sorted = useMemo(() => [...items].sort((a, b) => Number(isBanner(b)) - Number(isBanner(a)) || a.start.getTime() - b.start.getTime()), [items]);
    const todayIso = isoLocal(new Date());

    return (
        <div className="h-full overflow-auto custom-scrollbar">
            <div className="min-w-[760px] h-full grid grid-cols-7" style={{ gridTemplateRows: `auto repeat(${days.length / 7}, minmax(116px, 1fr))` }}>
                {days.slice(0, 7).map(d => <span key={d.getDay()} className="py-3 text-center text-[12px] text-text-muted">{d.toLocaleDateString(i18n.language, { weekday: 'short' })}</span>)}
                {days.map((d, i) => {
                    const iso = isoLocal(d);
                    const list = sorted.filter(x => onDay(x, d));
                    const shown = list.length > MAX ? list.slice(0, MAX - 1) : list;
                    const other = d.getMonth() !== anchor.getMonth();
                    return (
                        <div key={iso} onClick={() => onCreate(d)} className={`min-w-0 p-2 border-t border-default cursor-pointer hover:bg-hover/40 transition-colors ${i % 7 ? 'border-l' : ''} ${i % 7 > 4 ? 'bg-subtle' : ''}`}>
                            <div className="flex items-center gap-2 mb-1.5">
                                <button
                                    type="button" onClick={e => { e.stopPropagation(); openDay(d); }} aria-label={d.toLocaleDateString(i18n.language, { dateStyle: 'full' })}
                                    className={`w-6 h-6 shrink-0 rounded-full text-[12px] tabular-nums ${iso === todayIso ? 'font-semibold' : `hover:bg-hover ${other ? 'text-text-placeholder' : 'text-text-primary'}`}`}
                                    style={iso === todayIso ? { background: 'var(--ink-surface)', color: 'var(--ink-text)' } : undefined}
                                >{d.getDate()}</button>
                                {holidays.has(iso) && <span className="text-[12px] text-text-muted truncate">{holidays.get(iso)}</span>}
                            </div>
                            <div className="space-y-1">
                                {shown.map(x => (
                                    <EventChip key={x.id} item={x} actions={actions} className="block w-full h-[22px] px-2 rounded-[6px] text-[12px] font-medium">
                                        <span className="block truncate">{!isBanner(x) && <span className="opacity-70 tabular-nums">{x.start.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })} </span>}{x.title}</span>
                                    </EventChip>
                                ))}
                                {list.length > shown.length && (
                                    <button type="button" onClick={e => { e.stopPropagation(); openDay(d); }} className="px-2 text-[12px] text-text-muted hover:text-text-primary">{t('calendar.more', { count: list.length - shown.length })}</button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
