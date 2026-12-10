import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Check, ChevronDown, Plus, Settings2, Trash2 } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Employee, ExternalCalendar } from '../../types';
import { CALENDAR_PALETTE, employeeColor } from '../../utils/calendar';
import ConfirmModal from '../Modals/ConfirmModal';
import PopMenu from '../UI/PopMenu';
import CalendarProviderModal from './CalendarProviderModal';

const PROVIDER: Record<string, string> = { google: 'Google', outlook: 'Outlook', teams: 'Outlook', apple: 'iCloud', troi: 'Troi', ical: 'iCal' };

function Toggle({ on, color, label, onClick }: { on: boolean; color: string; label: string; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} aria-pressed={on} className={`inline-flex items-center gap-2 py-1 text-[13px] transition-colors hover:text-text-primary ${on ? 'text-text-secondary' : 'text-text-placeholder'}`}>
            <span className="w-2.5 h-2.5 shrink-0 rounded-full" style={on ? { background: color } : { boxShadow: 'inset 0 0 0 1.5px var(--border-strong)' }} />
            <span className="max-w-[220px] truncate">{label}</span>
        </button>
    );
}

/** Zeile unter der Überschrift: welche Kalender zu sehen sind, und ihre Verwaltung. */
export default function CalendarFilters({ me, employees, calendars, teamIds, showOwn, showAbsences, onOwn, onAbsences, onTeam, onChanged }: {
    me: Employee;
    employees: Employee[];
    calendars: ExternalCalendar[];
    teamIds: string[];
    showOwn: boolean;
    showAbsences: boolean;
    onOwn: () => void;
    onAbsences: () => void;
    onTeam: (ids: string[]) => void;
    onChanged: () => void;
}) {
    const { t } = useTranslation();
    const [connecting, setConnecting] = useState(false);
    const [removing, setRemoving] = useState<ExternalCalendar[] | null>(null);
    const team = employees.filter(e => e.id !== me.id).sort((a, b) => a.name.localeCompare(b.name));
    const allOn = team.length > 0 && team.every(e => teamIds.includes(e.id));
    const nameOf = (c: ExternalCalendar) => `${PROVIDER[c.provider_type] ?? t('calendar.title')} · ${c.name}`;

    const update = async (id: string, patch: Partial<ExternalCalendar>) => {
        const { error } = await supabase.from('external_calendars').update(patch).eq('id', id);
        if (error) toast.error(t('calendar.saveError')); else onChanged();
    };
    const remove = async () => {
        const ids = removing!.map(c => c.id);
        setRemoving(null);
        const { error } = await supabase.from('external_calendars').delete().in('id', ids);
        if (error) toast.error(t('calendar.saveError')); else onChanged();
    };

    // Kalender eines Kontos gemeinsam entfernen können.
    const accounts = Array.from(calendars.reduce((m, c) => {
        const key = `${c.provider_type}|${c.account_label || c.caldav_username || c.id}`;
        return m.set(key, [...(m.get(key) ?? []), c]);
    }, new Map<string, ExternalCalendar[]>()).values());

    return (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
            <Toggle on={showOwn} color={employeeColor(me.id)} label={t('calendar.mine')} onClick={onOwn} />
            {calendars.map(c => <Toggle key={c.id} on={c.is_visible} color={c.color} label={nameOf(c)} onClick={() => update(c.id, { is_visible: !c.is_visible })} />)}
            <Toggle on={showAbsences} color="var(--color-warning)" label={t('absences.title')} onClick={onAbsences} />
            {team.length > 0 && (
                <PopMenu
                    title={t('calendar.team')} width={270} buttonClass="inline-flex items-center gap-1.5 py-1 text-[13px] text-text-secondary hover:text-text-primary transition-colors"
                    button={<>{t('calendar.team')} <span className="text-text-muted tabular-nums">{team.filter(e => teamIds.includes(e.id)).length}/{team.length}</span><ChevronDown size={14} /></>}
                >
                    <div onClick={e => e.stopPropagation()} className="max-h-[340px] overflow-y-auto custom-scrollbar">
                        <button type="button" onClick={() => onTeam(allOn ? [] : team.map(e => e.id))} className="w-full px-3 py-2.5 rounded-sm text-left text-[13px] text-text-muted hover:bg-hover">{t(allOn ? 'calendar.none' : 'calendar.all')}</button>
                        {team.map(e => {
                            const on = teamIds.includes(e.id);
                            return (
                                <button key={e.id} type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => onTeam(on ? teamIds.filter(x => x !== e.id) : [...teamIds, e.id])} className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-sm text-left text-[13px] text-text-primary hover:bg-hover transition-colors">
                                    <span className="w-2.5 h-2.5 shrink-0 rounded-full" style={{ background: employeeColor(e.id) }} />
                                    <span className="flex-1 truncate">{e.name}</span>
                                    {on && <Check size={15} className="text-text-muted" />}
                                </button>
                            );
                        })}
                        <p className="px-3 pt-2 pb-1.5 text-[12px] text-text-muted">{t('calendar.teamHint')}</p>
                    </div>
                </PopMenu>
            )}
            {calendars.length > 0 && (
                <PopMenu title={t('calendar.manage')} width={320} buttonClass="side-icon-btn" button={<Settings2 size={15} />}>
                    <div onClick={e => e.stopPropagation()} className="max-h-[420px] overflow-y-auto custom-scrollbar p-1.5 space-y-4">
                        {accounts.map(list => (
                            <div key={list[0].id}>
                                {list.length > 1 && (
                                    <div className="flex items-center justify-between gap-2 px-1.5 pb-1 text-[12px] text-text-muted">
                                        <span className="truncate">{list[0].account_label || list[0].caldav_username}</span>
                                        <button type="button" onClick={() => setRemoving(list)} className="hover:text-danger-text whitespace-nowrap">{t('calendar.removeAll')}</button>
                                    </div>
                                )}
                                {list.map(c => (
                                    <div key={c.id} className="px-1.5 py-2">
                                        <div className="flex items-center gap-2 text-[13px] text-text-primary">
                                            <span className="flex-1 truncate">{nameOf(c)}</span>
                                            {!c.is_writable && <span className="text-[12px] text-text-muted">{t('calendar.readOnly')}</span>}
                                            <button type="button" onClick={() => setRemoving([c])} aria-label={t('calendar.remove')} title={t('calendar.remove')} className="p-1 text-text-muted hover:text-danger-text"><Trash2 size={14} /></button>
                                        </div>
                                        <div className="flex gap-1.5 mt-1.5">
                                            {CALENDAR_PALETTE.map(color => (
                                                <button key={color} type="button" onClick={() => update(c.id, { color })} aria-label={t('calendar.color')} aria-pressed={c.color === color} className="w-4 h-4 rounded-full" style={{ background: color, outline: c.color === color ? `2px solid ${color}` : undefined, outlineOffset: 1.5 }} />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </PopMenu>
            )}
            <button type="button" onClick={() => setConnecting(true)} className="inline-flex items-center gap-1.5 py-1 text-[13px] text-text-muted hover:text-text-primary transition-colors"><Plus size={14} /> {t('calendar.connect')}</button>

            {connecting && (
                <CalendarProviderModal currentUser={me} organizationId={me.organization_id!} onClose={() => setConnecting(false)} onAdded={() => { onChanged(); setConnecting(false); }} />
            )}
            <ConfirmModal
                isOpen={!!removing} type="danger" title={t('calendar.removeTitle')}
                message={t('calendar.removeText', { name: removing?.map(c => c.name).join(', ') })}
                confirmText={t('calendar.remove')} cancelText={t('common.cancel')}
                onConfirm={remove} onCancel={() => setRemoving(null)}
            />
        </div>
    );
}
