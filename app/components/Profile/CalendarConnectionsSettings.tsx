'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { Employee, ExternalCalendar, CalendarProviderType } from '../../types';
import { supabase } from '../../supabaseClient';
import CalendarProviderModal from '../Calendar/CalendarProviderModal';
import ConfirmModal from '../Modals/ConfirmModal';
import { SettingsSection, Switch } from './settingsUi';

const COLOR_PALETTE = [
    '#3B82F6', '#7C3AED', '#F43F5E', '#10B981', '#F59E0B', '#06B6D4', '#64748B',
    '#EF4444', '#F97316', '#8B5CF6', '#EC4899', '#14B8A6', '#84CC16', '#0078D4',
];

function ColorPickerPopover({ current, onPick, onClose, anchorRect }: { current: string; onPick: (c: string) => void; onClose: () => void; anchorRect: DOMRect }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const click = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', click);
        document.addEventListener('keydown', esc);
        return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', esc); };
    }, [onClose]);
    const x = Math.min(anchorRect.left, window.innerWidth - 200);
    const y = anchorRect.bottom + 4;
    return (
        <div ref={ref}
            className="fixed z-[400] p-2.5 rounded-md shadow-lg grid grid-cols-7 gap-1.5"
            style={{ left: x, top: y, background: 'var(--bg-card)', border: '1px solid var(--border-default)', width: 188 }}
        >
            {COLOR_PALETTE.map(c => (
                <button key={c} onClick={() => { onPick(c); onClose(); }}
                    className="w-6 h-6 rounded-full transition-transform hover:scale-110"
                    style={{ background: c, outline: c === current ? `2.5px solid ${c}` : 'none', outlineOffset: 2 }}
                    title={c}
                />
            ))}
        </div>
    );
}

const PROVIDER_LABELS: Record<CalendarProviderType, string> = {
    google: 'Google Kalender',
    outlook: 'Outlook / Teams',
    teams: 'Microsoft Teams',
    apple: 'Apple / iCloud',
    troi: 'Troi',
    ical: 'iCal-Abonnement',
};

interface Props {
    currentUser: Employee;
    organizationId: string;
}

export default function CalendarConnectionsSettings({ currentUser, organizationId }: Props) {
    const { t, i18n } = useTranslation();
    const [calendars, setCalendars] = useState<ExternalCalendar[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [colorPicker, setColorPicker] = useState<{ id: string; current: string; rect: DOMRect } | null>(null);

    const fetchCalendars = useCallback(async () => {
        setLoading(true);
        const { data } = await supabase.from('external_calendars')
            .select('*')
            .eq('employee_id', currentUser.id)
            .order('created_at');
        setCalendars((data || []) as ExternalCalendar[]);
        setLoading(false);
    }, [currentUser.id]);

    useEffect(() => { fetchCalendars(); }, [fetchCalendars]);

    const handleToggleVisible = async (cal: ExternalCalendar) => {
        await supabase.from('external_calendars').update({ is_visible: !cal.is_visible }).eq('id', cal.id);
        fetchCalendars();
    };

    // Für Kollegen sichtbar (wenn sie einen aktivieren) — unabhängig von is_visible (eigene Ansicht).
    const handleToggleShared = async (cal: ExternalCalendar) => {
        await supabase.from('external_calendars').update({ shared_with_team: !cal.shared_with_team }).eq('id', cal.id);
        fetchCalendars();
    };

    // Interner Vela-Kalender: Team-Sichtbarkeit pro Mitarbeiter.
    const [velaShared, setVelaShared] = useState(currentUser.calendar_shared_with_team !== false);
    const toggleVelaShared = async () => {
        const next = !velaShared;
        setVelaShared(next);
        await supabase.from('employees').update({ calendar_shared_with_team: next }).eq('id', currentUser.id);
    };

    const [confirmDeleteId, setConfirmDeleteId] = useState<{ id: string; name?: string } | null>(null);

    const handleDelete = (cal: ExternalCalendar) => {
        setConfirmDeleteId({ id: cal.id, name: cal.name });
    };

    const performDelete = async () => {
        if (!confirmDeleteId) return;
        setDeleting(confirmDeleteId.id);
        await supabase.from('external_calendars').delete().eq('id', confirmDeleteId.id);
        await fetchCalendars();
        setDeleting(null);
        setConfirmDeleteId(null);
    };

    const hasCalDavIssue = (cal: ExternalCalendar) =>
        (cal.provider_type === 'troi' || cal.provider_type === 'apple') && !cal.caldav_username;

    const handleColorPick = async (id: string, color: string) => {
        await supabase.from('external_calendars').update({ color }).eq('id', id);
        fetchCalendars();
    };

    const openColorPicker = (e: React.MouseEvent, cal: ExternalCalendar) => {
        e.stopPropagation();
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setColorPicker({ id: cal.id, current: cal.color, rect });
    };

    const grid = 'grid grid-cols-[minmax(0,1fr)_72px_72px_32px] items-center gap-x-4';

    return (
        <SettingsSection
            title={t('settings.calendar')}
            action={<button type="button" onClick={() => setShowModal(true)} className="btn-dark">{t('settings.cal.connect')}</button>}
        >
            <div className={`${grid} h-9 text-center`}>
                <span />
                <span className="section-header-label">{t('settings.cal.visible')}</span>
                <span className="section-header-label">{t('settings.cal.team')}</span>
            </div>
            <div className={`${grid} min-h-[64px] border-t border-default`}>
                <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-3 h-3 shrink-0 rounded-full" style={{ background: 'var(--text-primary)' }} />
                    <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-text-primary truncate">Vela</div>
                        <div className="text-[12px] text-text-muted">{t('settings.cal.velaHint')}</div>
                    </div>
                </div>
                <span />
                <span className="flex justify-center"><Switch checked={velaShared} onChange={toggleVelaShared} label={`Vela: ${t('settings.cal.team')}`} /></span>
                <span />
            </div>
            {loading ? (
                <div className="h-16 border-t border-subtle flex items-center text-[13px] text-text-muted">{t('common.loading')}</div>
            ) : calendars.map(cal => (
                <div key={cal.id} className={`${grid} group min-h-[64px] border-t border-subtle`}>
                    <div className="flex items-center gap-3.5 min-w-0">
                        <button type="button" onClick={e => openColorPicker(e, cal)} className="w-3 h-3 shrink-0 rounded-full" style={{ background: cal.color }} title={t('settings.cal.color')} aria-label={`${cal.name}: ${t('settings.cal.color')}`} />
                        <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-text-primary truncate">{cal.name}</div>
                            <div className="text-[12px] text-text-muted truncate">
                                {[
                                    cal.name !== PROVIDER_LABELS[cal.provider_type] && (PROVIDER_LABELS[cal.provider_type] || cal.provider_type),
                                    cal.caldav_username,
                                    !cal.is_writable && t('settings.cal.readOnly'),
                                    cal.last_synced_at && t('settings.cal.synced', { date: new Date(cal.last_synced_at).toLocaleDateString(i18n.language) }),
                                ].filter(Boolean).join(' · ')}
                            </div>
                        </div>
                        {hasCalDavIssue(cal) && <span className="badge badge-warning shrink-0">{t('settings.cal.noLogin')}</span>}
                    </div>
                    <span className="flex justify-center"><Switch checked={!!cal.is_visible} onChange={() => handleToggleVisible(cal)} label={`${cal.name}: ${t('settings.cal.visible')}`} /></span>
                    <span className="flex justify-center"><Switch checked={!!cal.shared_with_team} onChange={() => handleToggleShared(cal)} label={`${cal.name}: ${t('settings.cal.team')}`} /></span>
                    <button type="button" onClick={() => handleDelete(cal)} disabled={deleting === cal.id} className="side-icon-btn !w-8 !h-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" title={t('settings.cal.remove')} aria-label={`${cal.name}: ${t('settings.cal.remove')}`}><Trash2 size={15} /></button>
                </div>
            ))}

            {showModal && (
                <CalendarProviderModal
                    currentUser={currentUser}
                    organizationId={organizationId}
                    onClose={() => setShowModal(false)}
                    onAdded={() => { fetchCalendars(); setShowModal(false); }}
                />
            )}

            {colorPicker && (
                <ColorPickerPopover
                    current={colorPicker.current}
                    anchorRect={colorPicker.rect}
                    onPick={(c) => handleColorPick(colorPicker.id, c)}
                    onClose={() => setColorPicker(null)}
                />
            )}

            <ConfirmModal
                isOpen={!!confirmDeleteId}
                title={t('settings.cal.removeTitle')}
                message={t('settings.cal.removeText', { name: confirmDeleteId?.name ?? '' })}
                onConfirm={performDelete}
                onCancel={() => setConfirmDeleteId(null)}
                type="danger"
                confirmText={t('settings.cal.remove')}
            />
        </SettingsSection>
    );
}
