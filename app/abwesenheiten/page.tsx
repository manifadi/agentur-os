'use client';

import ScreenSkeleton from '../components/UI/ScreenSkeleton';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useCreateShortcut } from '../hooks/useCreateShortcut';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import AbsenceModal from '../components/Absences/AbsenceModal';
import MonthTimeline from '../components/Absences/MonthTimeline';
import { ABSENCE_STYLE } from '../components/Absences/styles';
import ConfirmModal from '../components/Modals/ConfirmModal';
import PeriodNavigator from '../components/UI/PeriodNavigator';
import UserAvatar from '../components/UI/UserAvatar';
import { usePageTitle } from '../hooks/usePageTitle';
import { Absence, AbsenceRequest, AbsenceStatus, Employee } from '../types';
import { absenceDaysInYear, absenceRangeLabel, absenceWorkingDays, computeVacationBalance } from '../utils/absences';
import { isoLocal } from '../utils/date';
import { findOwnEmployee } from '../utils/employee';
import { fetchAll } from '../utils/fetchAll';

const STATUS_PILL: Record<AbsenceStatus, string> = {
    approved: 'bg-success-subtle text-success-text',
    requested: 'bg-warning-subtle text-warning-text',
    rejected: 'bg-danger-subtle text-danger-text',
    cancelled: 'bg-hover text-text-muted',
};

export default function AbwesenheitenPage() {
    const { t, i18n } = useTranslation();
    usePageTitle(t('absences.title'));
    const { session, employees, agencySettings } = useApp();
    const me = findOwnEmployee(employees, session);
    const orgId = me?.organization_id;
    const country: string = (agencySettings as any)?.country_code || 'DE';
    const state: string | null = (agencySettings as any)?.federal_state || null;
    const decides = !!me && (me.role === 'admin' || employees.some(e => e.manager_id === me.id));

    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [absences, setAbsences] = useState<Absence[] | null>(null);
    const [pending, setPending] = useState<AbsenceRequest[]>([]);
    useCreateShortcut(() => { setNewFrom(isoLocal(new Date())); });
    const [newFrom, setNewFrom] = useState<string | null>(null);   // Startdatum = Dialog offen
    const [cancelling, setCancelling] = useState<Absence | null>(null);
    const [deciding, setDeciding] = useState<string | null>(null);

    const reload = useCallback(async () => {
        if (!orgId) return;
        try {
            const [all, requests] = await Promise.all([
                fetchAll<Absence>('absences', '*', 'organization_id', orgId),
                decides ? supabase.rpc('get_pending_absence_requests') : { data: [], error: null },
            ]);
            if (requests.error) throw requests.error;
            setAbsences(all);
            setPending((requests.data ?? []) as AbsenceRequest[]);
        } catch (e: any) {
            console.error('[Abwesenheiten]', e.message);
            toast.error(t('absences.loadError'), { id: 'absences' });
        }
    }, [orgId, decides, t]);

    useEffect(() => { reload(); }, [reload]);
    useEffect(() => {
        if (!orgId) return;
        const ch = supabase.channel(`absences:${orgId}`)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'absences', filter: `organization_id=eq.${orgId}` }, reload)
            .subscribe();
        return () => { supabase.removeChannel(ch); };
    }, [orgId, reload]);

    const mine = useMemo(() => (absences ?? []).filter(a => a.employee_id === me?.id), [absences, me?.id]);

    if (!me) return <div className="page text-[13px] text-text-muted">{t('common.loading')}</div>;

    const cancel = async () => {
        const id = cancelling!.id;
        setCancelling(null);
        const { error } = await supabase.rpc('cancel_absence', { p_absence_id: id });
        if (error) { toast.error(t('absences.cancelError')); return; }
        toast.success(t('absences.cancelled'));
        reload();
    };

    const decide = async (r: AbsenceRequest, decision: 'approved' | 'rejected') => {
        setDeciding(r.id);
        const { error } = await supabase.rpc('decide_absence', { p_absence_id: r.id, p_decision: decision, p_notes: null });
        setDeciding(null);
        if (error) { toast.error(t('absences.decideError')); return; }
        toast.success(t(decision === 'approved' ? 'absences.approvedToast' : 'absences.rejectedToast', { name: r.employee_name }));
        reload();
    };

    const now = new Date();
    const year = month.getFullYear();
    const shift = (n: number) => setMonth(d => new Date(d.getFullYear(), d.getMonth() + n, 1));

    return (
        <div className="page">
            <header className="page-head">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <h1 className="ds-display">{t('absences.title')}</h1>
                    <PeriodNavigator
                        onPrev={() => shift(-1)} onNext={() => shift(1)}
                        centerLabel={month.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' })}
                        hoverLabel={t('absences.currentMonth')} centerMinWidth={130}
                        onCenterClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}
                        prevTitle={t('absences.prevMonth')} nextTitle={t('absences.nextMonth')}
                    />
                </div>
                <button onClick={() => setNewFrom(isoLocal(now))} className={pending.length ? 'btn-secondary' : 'btn-dark'}>{t('absences.new')}</button>
            </header>

            {pending.length > 0 && (
                <section className="card p-7 mb-6">
                    <h2 className="ds-title mb-2">{t('absences.toDecide', { count: pending.length })}</h2>
                    {pending.map(r => {
                        const e = employees.find(x => x.id === r.employee_id);
                        return (
                            <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 border-b border-default last:border-b-0 last:pb-0">
                                <UserAvatar src={e?.avatar_url} name={r.employee_name} initials={e?.initials} size="sm" />
                                <div className="flex-1 min-w-[220px]">
                                    <p className="text-[14px] text-text-primary"><span className="font-semibold">{r.employee_name}</span> · {t(`absences.type.${r.type}`)}</p>
                                    <p className="text-[12px] text-text-muted mt-0.5">
                                        {absenceRangeLabel(r, t, i18n.language)} · {t('absences.days', { count: absenceWorkingDays(r, country, state) })}
                                        {r.reason && ` · „${r.reason}“`}
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    <button disabled={deciding === r.id} onClick={() => decide(r, 'rejected')} className="btn-secondary">{t('absences.reject')}</button>
                                    <button disabled={deciding === r.id} onClick={() => decide(r, 'approved')} className="btn-dark h-9">{t('absences.approve')}</button>
                                </div>
                            </div>
                        );
                    })}
                </section>
            )}

            {!absences ? <ScreenSkeleton body/> : (
                <>
                    <MonthTimeline month={month} employees={employees} absences={absences} viewer={me} country={country} state={state} onPickDay={setNewFrom} />
                    <div className="grid gap-6 mt-6 lg:grid-cols-2 items-start">
                        <Account me={me} mine={mine} year={year} country={country} state={state} />
                        <MyRequests mine={mine} country={country} state={state} mayCancelStarted={me.role === 'admin' || me.manager_id === me.id} onCancel={setCancelling} />
                    </div>
                </>
            )}

            {newFrom && (
                <AbsenceModal employee={me} absences={mine} startDate={newFrom} countryCode={country} federalState={state} onClose={() => setNewFrom(null)} onSuccess={reload} />
            )}
            <ConfirmModal
                isOpen={!!cancelling}
                title={t('absences.cancelTitle')}
                message={cancelling ? `${t(`absences.type.${cancelling.type}`)}, ${absenceRangeLabel(cancelling, t, i18n.language)}` : ''}
                confirmText={t('absences.cancelConfirm')} cancelText={t('common.close')}
                type="danger" onConfirm={cancel} onCancel={() => setCancelling(null)}
            />
        </div>
    );
}

function Account({ me, mine, year, country, state }: { me: Employee; mine: Absence[]; year: number; country: string; state: string | null }) {
    const { t, i18n } = useTranslation();
    const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
    const b = computeVacationBalance(me, mine, year, country, state);
    const days = absenceDaysInYear(me, mine, year, isoLocal(new Date()), country, state);
    const taken = days('vacation', 'past');
    const planned = days('vacation', 'future');
    const asked = days('vacation', 'requested');
    const pct = (n: number) => `${b.totalDays > 0 ? Math.min(100, (n / b.totalDays) * 100) : 0}%`;
    const notes = [
        b.carryoverDays > 0 && t('absences.carryover', { days: fmt(b.carryoverDays) }),
        b.proRated && t('absences.proRated'),
        b.seniorityApplied && t('absences.seniority'),
    ].filter(Boolean);
    const legend = [
        { label: t('absences.taken'), n: taken, bg: 'var(--text-primary)' },
        { label: t('absences.planned'), n: planned, bg: 'var(--color-warning)' },
        { label: t('absences.status.requested'), n: asked, bg: 'var(--border-strong)' },
    ];
    const others = (['zeitausgleich', 'home_office', 'sick'] as const)
        .map(type => ({ type, n: days(type, 'past') + days(type, 'future') })).filter(x => x.n > 0);

    return (
        <section className="card p-7">
            <h2 className="ds-title">{t('absences.account', { year })}</h2>
            <p className="flex items-baseline gap-3 mt-5">
                <span className={`ds-display tabular-nums ${b.remainingDays < 0 ? '!text-danger-text' : ''}`}>{fmt(b.remainingDays)}</span>
                <span className="text-[14px] text-text-muted">{t('absences.ofDays', { total: fmt(b.totalDays) })}</span>
            </p>
            <div className="flex h-2 mt-6 rounded-full overflow-hidden bg-hover">
                {legend.map(l => <span key={l.label} style={{ width: pct(l.n), background: l.bg }} />)}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 text-[13px] text-text-muted">
                {legend.filter(l => l.n > 0).map(l => (
                    <span key={l.label} className="inline-flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: l.bg }} />{l.label} <span className="text-text-primary tabular-nums">{fmt(l.n)}</span></span>
                ))}
            </div>
            {others.length > 0 && (
                <dl className="mt-6 pt-5 border-t border-default space-y-3 text-[13px]">
                    {others.map(o => (
                        <div key={o.type} className="flex justify-between gap-4">
                            <dt className="text-text-muted">{t(`absences.type.${o.type}`)}</dt>
                            <dd className="text-text-primary tabular-nums">{t('absences.days', { count: o.n })}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {notes.length > 0 && <p className="mt-5 text-[12px] text-text-muted">{notes.join(' · ')}</p>}
        </section>
    );
}

function MyRequests({ mine, country, state, mayCancelStarted, onCancel }: {
    mine: Absence[]; country: string; state: string | null; mayCancelStarted: boolean; onCancel: (a: Absence) => void;
}) {
    const { t, i18n } = useTranslation();
    const [showPast, setShowPast] = useState(false);
    const today = isoLocal(new Date());
    const upcoming = mine.filter(a => a.end_date >= today && a.status !== 'cancelled').sort((a, b) => a.start_date.localeCompare(b.start_date));
    const past = mine.filter(a => !upcoming.includes(a)).sort((a, b) => b.start_date.localeCompare(a.start_date));

    const row = (a: Absence) => {
        const n = absenceWorkingDays(a, country, state);
        const cancellable = a.status !== 'cancelled' && a.status !== 'rejected' && (a.start_date >= today || (mayCancelStarted && a.end_date >= today));
        return (
            <li key={a.id} className="flex items-center gap-4 py-3.5 border-b border-default last:border-b-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: ABSENCE_STYLE[a.type].dot }} />
                <span className="flex-1 min-w-0">
                    <span className="block text-[14px] text-text-primary truncate">{t(`absences.type.${a.type}`)}{a.reason && <span className="text-text-muted"> · {a.reason}</span>}</span>
                    <span className="block text-[12px] text-text-muted mt-0.5">{absenceRangeLabel(a, t, i18n.language)}{n > 0 && ` · ${t('absences.days', { count: n })}`}</span>
                </span>
                <span className={`px-3 py-1 rounded-full text-[12px] font-medium whitespace-nowrap ${STATUS_PILL[a.status]}`}>{t(`absences.status.${a.status}`)}</span>
                {cancellable
                    ? <button type="button" onClick={() => onCancel(a)} className="side-icon-btn -mr-2" title={t('absences.cancelConfirm')} aria-label={t('absences.cancelConfirm')}><X size={15} /></button>
                    : <span className="w-7 shrink-0" />}
            </li>
        );
    };

    return (
        <section className="card p-7">
            <h2 className="ds-title mb-2">{t('absences.mine')}</h2>
            {upcoming.length === 0 ? <p className="py-3 text-[13px] text-text-muted">{t('absences.nothingPlanned')}</p> : <ul>{upcoming.map(row)}</ul>}
            {showPast && <ul className="border-t border-default">{past.map(row)}</ul>}
            {past.length > 0 && (
                <button type="button" onClick={() => setShowPast(v => !v)} className="mt-4 text-[13px] text-text-muted hover:text-text-primary transition-colors">
                    {showPast ? t('absences.hidePast') : t('absences.showPast', { count: past.length })}
                </button>
            )}
        </section>
    );
}
