'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { useApp } from '../../context/AppContext';
import { Absence, Employee, ResourceAllocation } from '../../types';
import { addDays, isoLocal, isoWeek, mondayOf } from '../../utils/date';
import ConfirmModal from '../Modals/ConfirmModal';
import PeriodNavigator from '../UI/PeriodNavigator';
import ViewSwitcher from '../UI/ViewSwitcher';
import AssignModal from './AssignModal';
import MyWeek from './MyWeek';
import TeamWeek from './TeamWeek';
import { ALLOCATION_STATUS, DAYS, canPlanResources } from './shared';

type View = 'team' | 'mine';

// Spalten aus v3_foundation_migration. Fehlt die Migration, wird ohne sie
// gespeichert, damit das Einplanen trotzdem funktioniert.
const withoutV3Columns = ({ assigned_by, scope_open, ...row }: Record<string, any>) => row;
const isMissingColumn = (error: any) => error?.code === 'PGRST204' || error?.code === '42703';

async function insertAllocations(rows: Record<string, any>[]) {
    const res = await supabase.from('resource_allocations').insert(rows).select();
    return isMissingColumn(res.error)
        ? supabase.from('resource_allocations').insert(rows.map(withoutV3Columns)).select()
        : res;
}

export default function ResourcePlanner() {
    const { t, i18n } = useTranslation();
    const { employees, projects, currentUser, departments, agencySettings, activeOrganizationId } = useApp();

    const [monday, setMonday] = useState(() => mondayOf(new Date()));
    const canPlan = canPlanResources(currentUser, projects);
    const [pickedView, setPickedView] = useState<View | null>(null);
    const view = pickedView ?? (canPlan ? 'team' : 'mine');
    const [departmentId, setDepartmentId] = useState('');
    const [allocations, setAllocations] = useState<ResourceAllocation[]>([]);
    const [absences, setAbsences] = useState<Absence[]>([]);
    const [loading, setLoading] = useState(true);
    const [assignFor, setAssignFor] = useState<string | null>(null); // '' = Person noch offen
    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [copying, setCopying] = useState(false);

    const { year, week } = isoWeek(monday);
    const previous = isoWeek(addDays(monday, -7));
    const days = useMemo(() => DAYS.map((_, i) => addDays(monday, i)), [monday]);
    const fromIso = isoLocal(monday);
    const toIso = isoLocal(addDays(monday, 6));
    const weekKey = useRef(fromIso);
    weekKey.current = fromIso;

    const load = useCallback(async () => {
        if (!activeOrganizationId) return;
        const [plan, off] = await Promise.all([
            supabase.from('resource_allocations').select('*')
                .eq('organization_id', activeOrganizationId).eq('year', year).eq('week_number', week).order('id'),
            supabase.from('absences').select('*')
                .eq('organization_id', activeOrganizationId).eq('status', 'approved').lte('start_date', toIso).gte('end_date', fromIso),
        ]);
        if (weekKey.current !== fromIso) return; // inzwischen weitergeblättert
        if (plan.error || off.error) toast.error(t('resources.loadError'));
        if (plan.data) setAllocations(plan.data as ResourceAllocation[]);
        if (off.data) setAbsences(off.data as Absence[]);
        setLoading(false);
    }, [activeOrganizationId, year, week, fromIso, toIso, t]);

    useEffect(() => {
        setAllocations([]); setAbsences([]); setLoading(true);
        load();
        const channel = supabase.channel(`resources:${fromIso}`)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'resource_allocations' }, load)
            .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'absences' }, load)
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [load, fromIso]);

    const joined = useMemo(() => {
        const byId = new Map(projects.map(p => [p.id, p]));
        return allocations.map(a => ({ ...a, projects: byId.get(a.project_id) }));
    }, [allocations, projects]);

    // Admins können in den Einstellungen festlegen, welche Abteilungen geplant werden.
    const planned = useMemo(() => {
        const allowed = agencySettings?.resource_planner_departments;
        return allowed?.length
            ? { departments: departments.filter(d => allowed.includes(d.id)), people: employees.filter(e => e.department_id && allowed.includes(e.department_id)) }
            : { departments, people: employees };
    }, [agencySettings, departments, employees]);
    const people: Employee[] = departmentId ? planned.people.filter(e => e.department_id === departmentId) : planned.people;

    const update = async (id: string, patch: Partial<ResourceAllocation>) => {
        setAllocations(list => list.map(a => (a.id === id ? { ...a, ...patch } : a)));
        const { error } = await supabase.from('resource_allocations').update(patch).eq('id', id);
        if (error) { toast.error(t('resources.saveError')); load(); }
    };

    const addMembers = (rows: { project_id: string; employee_id: string }[]) =>
        supabase.from('project_members').upsert(
            rows.map(r => ({ project_id: r.project_id, employee_id: r.employee_id, organization_id: activeOrganizationId, role: 'member' })),
            { onConflict: 'project_id, employee_id', ignoreDuplicates: true },
        );

    const assign = async (employeeId: string, projectId: string): Promise<boolean> => {
        if (allocations.some(a => a.employee_id === employeeId && a.project_id === projectId)) {
            toast.info(t('resources.alreadyAssigned'));
            return false;
        }
        const row = {
            organization_id: activeOrganizationId, employee_id: employeeId, project_id: projectId,
            year, week_number: week, monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0,
            assigned_by: currentUser?.id,
        };
        const { error } = await insertAllocations([row]);
        if (error) { toast.error(t('resources.saveError')); return false; }
        await Promise.all([addMembers([row]), load()]);
        return true;
    };

    const copyPreviousWeek = async () => {
        setCopying(true);
        const { data, error } = await supabase.from('resource_allocations').select('*')
            .eq('organization_id', activeOrganizationId).eq('year', previous.year).eq('week_number', previous.week);
        if (error) { setCopying(false); toast.error(t('resources.loadError')); return; }

        const visible = new Set(people.map(p => p.id));
        const existing = new Set(allocations.map(a => `${a.employee_id}:${a.project_id}`));
        const rows = (data as ResourceAllocation[])
            .filter(a => visible.has(a.employee_id) && a.allocation_status !== 'Erledigt' && !existing.has(`${a.employee_id}:${a.project_id}`))
            .map(a => ({
                organization_id: activeOrganizationId, employee_id: a.employee_id, project_id: a.project_id, position_id: a.position_id ?? null,
                year, week_number: week,
                monday: a.monday, tuesday: a.tuesday, wednesday: a.wednesday, thursday: a.thursday, friday: a.friday,
                task_description: a.task_description ?? null, allocation_status: a.allocation_status ?? 'Geplant',
                scope_open: a.scope_open ?? false, assigned_by: currentUser?.id,
            }));
        if (rows.length) {
            const res = await insertAllocations(rows);
            if (res.error) toast.error(t('resources.saveError'));
            else { toast.success(t('resources.copied', { count: rows.length })); await load(); }
        } else toast.info(t('resources.copyNone', { week: previous.week }));
        setCopying(false);
    };

    const remove = async () => {
        const id = deleteId;
        setDeleteId(null);
        if (!id) return;
        setAllocations(list => list.filter(a => a.id !== id));
        const { error } = await supabase.from('resource_allocations').delete().eq('id', id);
        if (error) { toast.error(t('resources.saveError')); load(); }
    };

    const toggleHomeoffice = async (employeeId: string, date: Date, existing: Absence | null) => {
        const { error } = existing
            ? await supabase.rpc('cancel_absence', { p_absence_id: existing.id })
            : await supabase.rpc('request_absence', {
                p_employee_id: employeeId, p_type: 'home_office',
                p_start_date: isoLocal(date), p_end_date: isoLocal(date), p_half_day: 'none', p_reason: null,
            });
        if (error) toast.error(t('resources.saveError'));
        load();
    };

    const range = `${monday.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })} – ${days[4].toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })}`;
    const shared = { employees, allocations: joined, absences, days, todayIso: isoLocal(new Date()), isoOf: isoLocal };

    return (
        <div className="page">
            <header className="page-head">
                <div>
                    <div className="flex flex-wrap items-center gap-4">
                        <h1 className="ds-display">{t('resources.title')}</h1>
                        <ViewSwitcher<View>
                            value={view} onChange={setPickedView}
                            options={[{ value: 'team', label: t('resources.team') }, { value: 'mine', label: t('resources.myWeek') }]}
                        />
                    </div>
                    <p className="text-[13px] mt-1.5 text-text-muted">{range}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {view === 'team' && canPlan && (
                        <button onClick={copyPreviousWeek} disabled={copying || loading} className="btn-secondary h-10 py-0 bg-surface">
                            {t('resources.copyWeek', { week: previous.week })}
                        </button>
                    )}
                    <PeriodNavigator
                        onPrev={() => setMonday(m => addDays(m, -7))} onNext={() => setMonday(m => addDays(m, 7))}
                        centerLabel={`KW ${week}`} hoverLabel={t('resources.today')}
                        onCenterClick={() => setMonday(mondayOf(new Date()))} centerMinWidth={112}
                    />
                    {view === 'team' && canPlan && (
                        <button onClick={() => setAssignFor('')} className="btn-create"><Plus size={15} /> {t('resources.assign')}</button>
                    )}
                </div>
            </header>

            {view === 'team' ? (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                        <div className="flex flex-wrap gap-2">
                            {planned.departments.length > 0 && [{ id: '', name: t('resources.all') }, ...planned.departments].map(d => (
                                <button key={d.id} onClick={() => setDepartmentId(d.id)} aria-pressed={departmentId === d.id} className={`filter-pill ${departmentId === d.id ? 'active' : ''}`}>
                                    {d.name} {d.id ? planned.people.filter(e => e.department_id === d.id).length : planned.people.length}
                                </button>
                            ))}
                        </div>
                        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-text-muted">
                            {ALLOCATION_STATUS.filter(s => s.color !== 'transparent').map(s => (
                                <li key={s.value} className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{t(s.i18n)}</li>
                            ))}
                        </ul>
                    </div>
                    {loading
                        ? <div className="card h-64 animate-pulse" aria-busy="true" />
                        : <TeamWeek
                            {...shared} people={people} canPlan={canPlan} currentUserId={currentUser?.id}
                            onUpdate={update} onAssign={setAssignFor} onDelete={setDeleteId} onToggleHomeoffice={toggleHomeoffice}
                        />}
                </>
            ) : currentUser && !loading
                ? <MyWeek {...shared} me={currentUser} />
                : <div className="card h-64 animate-pulse" aria-busy="true" />}

            {assignFor !== null && (
                <AssignModal people={planned.people} projects={projects} employeeId={assignFor} onAssign={assign} onClose={() => setAssignFor(null)} />
            )}
            <ConfirmModal
                isOpen={!!deleteId} title={t('resources.removeTitle')} message={t('resources.removeText')}
                confirmText={t('resources.remove')} cancelText={t('common.cancel')}
                onConfirm={remove} onCancel={() => setDeleteId(null)}
            />
        </div>
    );
}
