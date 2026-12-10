'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Absence, AbsenceHalfDay, AbsenceType, Employee } from '../../types';
import { absenceWorkingDays, absenceWorkingHours, computeVacationBalance, scheduleOf } from '../../utils/absences';
import AbsenceIcon from './AbsenceIcon';

type DayMode = 'full' | 'morning' | 'afternoon' | 'custom';

const TYPES: AbsenceType[] = ['vacation', 'zeitausgleich', 'home_office', 'sick', 'unpaid_vacation', 'other'];
const INSTANT: AbsenceType[] = ['home_office', 'sick']; // ohne Freigabe sofort eingetragen
const MODES: DayMode[] = ['full', 'morning', 'afternoon', 'custom'];

export default function AbsenceModal({ employee, absences, startDate: initial, countryCode, federalState, onClose, onSuccess }: {
    employee: Employee;
    absences: Absence[];            // eigene, für den Resturlaub
    startDate: string;
    countryCode: string;
    federalState: string | null;
    onClose: () => void;
    onSuccess: () => void;
}) {
    const { t, i18n } = useTranslation();
    const [type, setType] = useState<AbsenceType>('vacation');
    const [from, setFrom] = useState(initial);
    const [to, setTo] = useState(initial);
    const [mode, setMode] = useState<DayMode>('full');
    const [timeFrom, setTimeFrom] = useState('08:00');
    const [timeTo, setTimeTo] = useState('12:00');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const singleDay = from === to;
    const timed = singleDay && mode === 'custom';
    const valid = !!from && !!to && to >= from && (!timed || (!!timeFrom && timeTo > timeFrom));
    const halfDay: AbsenceHalfDay = !singleDay ? 'none' : mode === 'morning' ? 'start' : mode === 'afternoon' ? 'end' : 'none';
    const draft = { start_date: from, end_date: to, half_day: halfDay, start_time: timed ? timeFrom : null, end_time: timed ? timeTo : null };

    const days = valid ? absenceWorkingDays(draft, countryCode, federalState) : 0;
    const balance = useMemo(
        () => computeVacationBalance(employee, absences, Number(from.slice(0, 4)) || new Date().getFullYear(), countryCode, federalState),
        [employee, absences, from, countryCode, federalState],
    );
    const hours = valid ? absenceWorkingHours(draft, scheduleOf(employee), countryCode, federalState) : 0;
    const left = balance.avgDayHours > 0 ? (balance.remainingHours - hours) / balance.avgDayHours : 0;
    const instant = INSTANT.includes(type);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!valid) { toast.error(t(timed && to >= from ? 'absences.timeInvalid' : 'absences.rangeInvalid')); return; }
        setSaving(true);
        const { error } = await supabase.rpc('request_absence', {
            p_employee_id: employee.id,
            p_type: type,
            p_start_date: from,
            p_end_date: to,
            p_half_day: halfDay,
            p_start_time: draft.start_time,
            p_end_time: draft.end_time,
            p_reason: reason.trim() || null,
        });
        setSaving(false);
        if (error) {
            console.error('[Abwesenheit]', error.message);
            toast.error(t('absences.saveError'));
            return;
        }
        toast.success(t(instant ? 'absences.entered' : 'absences.requestedToast'));
        onSuccess();
        onClose();
    };

    const LABEL = 'block mb-2 text-[12px] font-medium text-text-muted';

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[150] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={t('absences.new')} className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-surface border border-default shadow-2xl p-7 space-y-6">
                <div className="flex items-center justify-between">
                    <h2 className="ds-title">{t('absences.newTitle')}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>

                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('absences.kind')}>
                    {TYPES.map(k => (
                        <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)} className={`filter-pill h-9 ${type === k ? 'active' : ''}`}>
                            <AbsenceIcon type={k} size={14} /> {t(`absences.type.${k}`)}
                        </button>
                    ))}
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <label><span className={LABEL}>{t('absences.from')}</span>
                        <input type="date" required value={from} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} className="input-field" />
                    </label>
                    <label><span className={LABEL}>{t('absences.to')}</span>
                        <input type="date" required min={from} value={to} onChange={e => setTo(e.target.value)} className="input-field" />
                    </label>
                </div>

                {singleDay && (
                    <div>
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('absences.extent')}>
                            {MODES.map(k => (
                                <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={`filter-pill ${mode === k ? 'active' : ''}`}>{t(`absences.mode.${k}`)}</button>
                            ))}
                        </div>
                        {mode === 'custom' && (
                            <div className="grid grid-cols-2 gap-4 mt-4">
                                <input type="time" aria-label={t('absences.from')} value={timeFrom} onChange={e => setTimeFrom(e.target.value)} className="input-field" />
                                <input type="time" aria-label={t('absences.to')} value={timeTo} onChange={e => setTimeTo(e.target.value)} className="input-field" />
                            </div>
                        )}
                    </div>
                )}

                <label className="block"><span className={LABEL}>{t('absences.note')}</span>
                    <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder={t('absences.optional')} className="input-field resize-none" />
                </label>

                {type === 'vacation' && valid && (
                    <div className={`rounded-xl px-4 py-3 text-[13px] ${left < 0 ? 'bg-warning-subtle text-warning-text' : 'bg-subtle text-text-secondary'}`}>
                        {t('absences.days', { count: days })}
                        {' · '}
                        {left < 0
                            ? t('absences.notEnough', { days: Math.max(0, balance.remainingDays).toLocaleString(i18n.language) })
                            : t('absences.leftAfter', { days: left.toLocaleString(i18n.language, { maximumFractionDigits: 1 }) })}
                        {left < 0 && <button type="button" onClick={() => setType('unpaid_vacation')} className="block mt-1 font-semibold underline underline-offset-4">{t('absences.asUnpaid')}</button>}
                    </div>
                )}

                <div className="flex items-center justify-between gap-4">
                    <span className="text-[12px] text-text-muted">{t(instant ? 'absences.instant' : 'absences.needsApproval')}</span>
                    <div className="flex gap-2">
                        <button type="button" onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
                        <button type="submit" disabled={saving} className="btn-dark h-10">{t(instant ? 'absences.enter' : 'absences.request')}</button>
                    </div>
                </div>
            </form>
        </div>,
        document.body,
    );
}
