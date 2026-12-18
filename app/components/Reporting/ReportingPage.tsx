'use client';
import ScreenSkeleton from '../UI/ScreenSkeleton';
import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder, Building2, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { TimeEntry, Employee, AttendanceEntry } from '../../types';
import {
    startOfWeek, endOfWeek, startOfMonth, endOfMonth,
    isoDate, formatRangeLabel, aggregatePeriod, aggregateAttendance, attendanceHours, buildAttendanceSegments,
    buildCsv, buildAttendanceCsv, buildTimeEntriesCsv, downloadCsv,
} from '../../utils/reporting';
import { useRealtimeTable } from '../../hooks/useRealtimeTable';
import { BudgetBar } from '../Projects/ProjectList';
import UserAvatar from '../UI/UserAvatar';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import ViewSwitcher from '../UI/ViewSwitcher';
import PeriodNavigator from '../UI/PeriodNavigator';
import SearchableSelect, { SearchableOption } from '../UI/SearchableSelect';
import AttendanceEntryModal from '../Modals/AttendanceEntryModal';
import ConfirmModal from '../Modals/ConfirmModal';
import { correctionTitle } from '../../utils/attendanceCorrection';

type RangeMode = 'week' | 'month' | 'custom';
type Mode = 'me' | 'employee' | 'project' | 'client';

interface Props {
    currentUser: Employee;
}

export default function ReportingPage({ currentUser }: Props) {
    const { t, i18n } = useTranslation();
    const { employees, projects, clients } = useApp();
    const isAdmin = currentUser.role === 'admin';
    const orgId = currentUser.organization_id;

    const [mode, setMode] = useLocalStorage<Mode>('reporting:mode', 'me');
    const [rangeMode, setRangeMode] = useLocalStorage<RangeMode>('reporting:rangeMode', 'week');
    const [anchor, setAnchor] = useState(new Date());
    const [customFrom, setCustomFrom] = useState(() => isoDate(startOfWeek(new Date())));
    const [customTo, setCustomTo] = useState(() => isoDate(endOfWeek(new Date())));

    // Entitäts-Auswahl
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
    const [selectedProjectId, setSelectedProjectId] = useState<string>('');
    const [selectedClientId, setSelectedClientId] = useState<string>('');

    // Anwesenheits-Korrektur-Modal
    const [attModalOpen, setAttModalOpen] = useState(false);
    const [attToEdit, setAttToEdit] = useState<AttendanceEntry | null>(null);
    const [attToDelete, setAttToDelete] = useState<AttendanceEntry | null>(null);

    // Nicht-Admins dürfen nur den eigenen Mitarbeiter-Modus nicht öffnen
    const effectiveMode: Mode = (mode === 'employee' && !isAdmin) ? 'me' : mode;

    // Sortierte Auswahllisten
    const orgEmployees = useMemo(
        () => employees.filter(e => e.organization_id === orgId).sort((a, b) => a.name.localeCompare(b.name)),
        [employees, orgId],
    );
    const sortedProjects = useMemo(
        () => [...projects].sort((a, b) => (a.title || '').localeCompare(b.title || '')),
        [projects],
    );
    const sortedClients = useMemo(
        () => [...clients].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
        [clients],
    );

    // ── Such-Optionen für die Combobox-Picker ──
    const employeeOptions: SearchableOption[] = useMemo(() => orgEmployees.map(e => ({
        value: e.id,
        label: e.name,
        sublabel: e.job_title || e.email || undefined,
        searchText: `${e.name} ${e.job_title || ''} ${e.email || ''}`.toLowerCase(),
        leading: <UserAvatar src={e.avatar_url} name={e.name} initials={e.initials} size="xs" />,
    })), [orgEmployees]);

    const projectOptions: SearchableOption[] = useMemo(() => sortedProjects.map(p => ({
        value: p.id,
        label: p.title,
        // Untere Zeile exakt: "Projektnummer | Kundenname"
        sublabel: `${p.job_number || '—'} | ${p.clients?.name || t('reporting.noClient')}`,
        // Suche matcht auch über den Kundennamen → tippt man einen Kunden,
        // erscheinen alle seine Projekte.
        searchText: `${p.title} ${p.job_number || ''} ${p.clients?.name || ''}`.toLowerCase(),
        leading: <LeadingBadge icon={Folder} />,
    })), [sortedProjects, t]);

    const clientOptions: SearchableOption[] = useMemo(() => sortedClients.map(c => ({
        value: c.id,
        label: c.name,
        sublabel: c.full_name || c.website || undefined,
        searchText: `${c.name} ${c.full_name || ''}`.toLowerCase(),
        leading: <LeadingBadge icon={Building2} />,
    })), [sortedClients]);

    // Ziel-Mitarbeiter (für Ich / Mitarbeiter)
    const targetEmployee: Employee | undefined =
        effectiveMode === 'me' ? currentUser
        : effectiveMode === 'employee' ? orgEmployees.find(e => e.id === selectedEmployeeId)
        : undefined;
    const targetEmployeeId = targetEmployee?.id;

    // ── Zeitraum ──
    const { from, to } = useMemo(() => {
        if (rangeMode === 'week') return { from: startOfWeek(anchor), to: endOfWeek(anchor) };
        if (rangeMode === 'month') return { from: startOfMonth(anchor), to: endOfMonth(anchor) };
        // Freier Zeitraum — leere/ungültige Eingaben tolerieren:
        //   „von" leer → ganz früh (= alle Einträge ab Beginn)
        //   „bis" leer → heute (Ende des Tages)
        const pf = customFrom ? new Date(`${customFrom}T00:00:00`) : null;
        const pt = customTo ? new Date(`${customTo}T23:59:59`) : null;
        const f = pf && !isNaN(pf.getTime()) ? pf : new Date(2000, 0, 1);
        const t = pt && !isNaN(pt.getTime()) ? pt : endOfToday();
        return { from: f, to: t };
    }, [rangeMode, anchor, customFrom, customTo]);

    // Bei offenem freien Zeitraum den Label-Text sprechender machen
    const rangeLabel = useMemo(() => {
        if (rangeMode === 'custom' && !customFrom) {
            return customTo ? t('reporting.totalUntil', { date: formatRangeLabel(to, to) }) : t('reporting.allTime');
        }
        return formatRangeLabel(from, to);
    }, [rangeMode, customFrom, customTo, from, to, t]);

    const fromIso = useMemo(() => isoDate(from), [from]);
    const toIso = useMemo(() => isoDate(to), [to]);
    const fromTs = useMemo(() => from.toISOString(), [from]);
    const toTs = useMemo(() => to.toISOString(), [to]);

    const needsTimeEntries = true;
    const needsAttendance = effectiveMode === 'me' || effectiveMode === 'employee';

    // ── Projektzeit-Query (mode-abhängig) ──
    const timeQuery = useRealtimeTable<TimeEntry>({
        table: 'time_entries',
        filter: null,
        enabled: !!orgId && needsTimeEntries,
        fetchFn: async () => {
            if (!orgId) return [];
            let q = supabase.from('time_entries')
                .select('*, employees(id, name, initials, avatar_url), projects!inner(id, title, job_number, client_id, clients(id, name)), positions:agency_positions(id, title)')
                .gte('date', fromIso)
                .lte('date', toIso);
            if (effectiveMode === 'me' || effectiveMode === 'employee') {
                if (!targetEmployeeId) return [];
                q = q.eq('employee_id', targetEmployeeId);
            } else if (effectiveMode === 'project') {
                if (!selectedProjectId) return [];
                q = q.eq('project_id', selectedProjectId);
            } else if (effectiveMode === 'client') {
                if (!selectedClientId) return [];
                q = q.eq('projects.client_id', selectedClientId);
            }
            const { data } = await q;
            return (data as TimeEntry[]) || [];
        },
        deps: [orgId, fromIso, toIso, effectiveMode, targetEmployeeId, selectedProjectId, selectedClientId],
    });
    const timeEntries = timeQuery.data;

    // ── Anwesenheits-Query (nur Ich / Mitarbeiter) ──
    const attQuery = useRealtimeTable<AttendanceEntry>({
        table: 'attendance_entries',
        filter: null,
        enabled: !!orgId && needsAttendance && !!targetEmployeeId,
        fetchFn: async () => {
            if (!targetEmployeeId) return [];
            const { data } = await supabase.from('attendance_entries')
                .select('*, employees(id, name)')
                .eq('employee_id', targetEmployeeId)
                .gte('clock_in', fromTs)
                .lte('clock_in', toTs)
                .order('clock_in', { ascending: true });
            return (data as AttendanceEntry[]) || [];
        },
        deps: [orgId, effectiveMode, targetEmployeeId, fromTs, toTs],
    });
    const attendance = attQuery.data;

    // ── Navigation ──
    const navigate = (dir: -1 | 1) => {
        const d = new Date(anchor);
        if (rangeMode === 'week') d.setDate(d.getDate() + dir * 7);
        else if (rangeMode === 'month') d.setMonth(d.getMonth() + dir);
        setAnchor(d);
    };
    const goNow = () => setAnchor(new Date());

    const handleDeleteAttendance = async () => {
        if (!attToDelete) return;
        const { error } = await supabase.from('attendance_entries').delete().eq('id', attToDelete.id);
        if (error) { toast.error(t('reporting.deleteError')); return; }
        setAttToDelete(null);
        attQuery.refresh();
    };

    const canEditAttendance = effectiveMode === 'me' || (effectiveMode === 'employee' && isAdmin);

    const loading = timeQuery.loading || attQuery.loading;

    return (
        <div className="page">
            <div className="page-head">
                <h1 className="ds-display">{t('reporting.title')}</h1>
                <div className="flex flex-wrap items-center gap-3">
                    <ViewSwitcher<RangeMode>
                        options={(['week', 'month', 'custom'] as RangeMode[]).map(v => ({ value: v, label: t(`reporting.range.${v}`) }))}
                        value={rangeMode}
                        onChange={setRangeMode}
                    />
                    {rangeMode === 'custom' ? (
                        <div className="flex items-center gap-2">
                            <input type="date" aria-label={t('reporting.from')} value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} className="input-field !w-auto !text-[13px]" />
                            <span className="text-[13px] text-text-muted">–</span>
                            <input type="date" aria-label={t('reporting.to')} value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} className="input-field !w-auto !text-[13px]" />
                        </div>
                    ) : (
                        <PeriodNavigator
                            onPrev={() => navigate(-1)}
                            onNext={() => navigate(1)}
                            centerLabel={rangeMode === 'week' ? t('reporting.weekNo', { week: getWeekNumber(from) }) : from.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' })}
                            hoverLabel={t(rangeMode === 'week' ? 'reporting.thisWeek' : 'reporting.thisMonth')}
                            onCenterClick={goNow}
                            centerMinWidth={132}
                            prevTitle={t('reporting.prev')}
                            nextTitle={t('reporting.next')}
                        />
                    )}
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-6">
                <div className="flex flex-wrap gap-2">
                    {((isAdmin ? ['me', 'employee', 'project', 'client'] : ['me', 'project', 'client']) as Mode[]).map(m => (
                        <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={effectiveMode === m} className={`filter-pill ${effectiveMode === m ? 'active' : ''}`}>{t(`reporting.mode.${m}`)}</button>
                    ))}
                </div>
                {effectiveMode === 'employee' && (
                    <SearchableSelect value={selectedEmployeeId} onChange={setSelectedEmployeeId} placeholder={t('reporting.findEmployee')} emptyText={t('reporting.noResults')} options={employeeOptions} minWidth={260} />
                )}
                {effectiveMode === 'project' && (
                    <SearchableSelect value={selectedProjectId} onChange={setSelectedProjectId} placeholder={t('reporting.findProject')} emptyText={t('reporting.noResults')} options={projectOptions} minWidth={300} />
                )}
                {effectiveMode === 'client' && (
                    <SearchableSelect value={selectedClientId} onChange={setSelectedClientId} placeholder={t('reporting.findClient')} emptyText={t('reporting.noResults')} options={clientOptions} minWidth={260} />
                )}
                <span className="ml-auto text-[13px] text-text-muted tabular-nums">{loading ? t('common.loading') : rangeLabel}</span>
            </div>

            {loading ? <ScreenSkeleton body/> : effectiveMode === 'me' || effectiveMode === 'employee' ? (
                targetEmployee ? (
                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
                        <ProjectTimeReport employee={targetEmployee} entries={timeEntries} from={from} to={to} projects={projects} />
                        <AttendanceSection
                            employeeName={targetEmployee.name}
                            entries={attendance}
                            from={from}
                            to={to}
                            canEdit={canEditAttendance}
                            onAdd={() => { setAttToEdit(null); setAttModalOpen(true); }}
                            onEdit={(e) => { setAttToEdit(e); setAttModalOpen(true); }}
                            onDelete={(e) => setAttToDelete(e)}
                        />
                    </div>
                ) : <EmptyState text={t('reporting.pickEmployee')} />
            ) : effectiveMode === 'project' ? (
                selectedProjectId
                    ? <ScopedReport entries={timeEntries} groupBy="employee" employees={orgEmployees} projects={projects} from={from} title={sortedProjects.find(p => p.id === selectedProjectId)?.title || 'Projekt'} />
                    : <EmptyState text={t('reporting.pickProject')} />
            ) : (
                selectedClientId
                    ? <ScopedReport entries={timeEntries} groupBy="project" employees={orgEmployees} projects={projects} from={from} title={sortedClients.find(c => c.id === selectedClientId)?.name || 'Kunde'} />
                    : <EmptyState text={t('reporting.pickClient')} />
            )}

            {/* Anwesenheits-Korrektur */}
            {targetEmployee && orgId && (
                <AttendanceEntryModal
                    isOpen={attModalOpen}
                    onClose={() => setAttModalOpen(false)}
                    organizationId={orgId}
                    employeeId={targetEmployee.id}
                    entryToEdit={attToEdit}
                    onSaved={() => attQuery.refresh()}
                />
            )}
            <ConfirmModal
                isOpen={!!attToDelete}
                title={t('reporting.deleteTitle')}
                message={t('reporting.deleteText')}
                type="danger"
                confirmText={t('common.delete')}
                onConfirm={handleDeleteAttendance}
                onCancel={() => setAttToDelete(null)}
            />
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────
//  Anwesenheit (Stempelzeit)
// ─────────────────────────────────────────────────────────────────────
function AttendanceSection({
    employeeName, entries, from, to, canEdit, onAdd, onEdit, onDelete,
}: {
    employeeName: string;
    entries: AttendanceEntry[];
    from: Date; to: Date;
    canEdit: boolean;
    onAdd: () => void;
    onEdit: (e: AttendanceEntry) => void;
    onDelete: (e: AttendanceEntry) => void;
}) {
    const { t, i18n } = useTranslation();
    const stats = useMemo(() => aggregateAttendance(entries, from, to), [entries, from, to]);

    const handleExport = () => {
        const csv = buildAttendanceCsv(stats.sessions, employeeName);
        downloadCsv(csv, `anwesenheit_${employeeName.replace(/\s+/g, '_')}_${isoDate(from)}_${isoDate(to)}.csv`);
    };

    return (
        <Card title={t('reporting.attendance')} right={<CsvButton onClick={handleExport} />}>
            <Figures items={[
                [t('reporting.clockedIn'), `${formatHours(stats.totalHours)} h`],
                [t('reporting.days'), String(stats.days.length)],
                [t('reporting.perDay'), stats.days.length ? `${formatHours(stats.totalHours / stats.days.length)} h` : '–'],
            ]} />
            {stats.days.map(day => (
                <div key={day.date} className="py-4 border-t border-subtle">
                    <div className="flex items-center justify-between text-[13px] font-semibold text-text-primary">
                        {new Date(day.date).toLocaleDateString(i18n.language, { weekday: 'long', day: '2-digit', month: '2-digit' })}
                        <span className="tabular-nums">{formatHours(day.hours)} h</span>
                    </div>
                    {buildAttendanceSegments(day.sessions).map((seg, i) => seg.type === 'work' && seg.session ? (
                        <div key={i} className="group flex items-center gap-3 min-h-[32px] text-[13px] text-text-secondary">
                            <span className="tabular-nums whitespace-nowrap">
                                {fmtClock(seg.session.clock_in)} – {seg.session.clock_out ? fmtClock(seg.session.clock_out) : t('reporting.running')}
                            </span>
                            {seg.session.corrected_at && (
                                <span className="badge badge-warning shrink-0" title={correctionTitle(seg.session, t, i18n.language) ?? undefined}>
                                    {t('clock.correct.marker')}
                                </span>
                            )}
                            {seg.session.note && <span className="min-w-0 truncate text-text-muted" title={seg.session.note}>{seg.session.note}</span>}
                            {canEdit && (
                                <span className="ml-auto flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                    <button type="button" onClick={() => onEdit(seg.session!)} title={t('common.edit')} aria-label={t('common.edit')} className="side-icon-btn !w-8 !h-8"><Pencil size={14} /></button>
                                    <button type="button" onClick={() => onDelete(seg.session!)} title={t('common.delete')} aria-label={t('common.delete')} className="side-icon-btn !w-8 !h-8"><Trash2 size={14} /></button>
                                </span>
                            )}
                            <span className={`tabular-nums text-text-muted whitespace-nowrap ${canEdit ? '' : 'ml-auto'}`}>{formatHours(attendanceHours(seg.session))} h</span>
                        </div>
                    ) : (
                        <div key={i} className="flex items-center gap-3 min-h-[32px] text-[13px] text-text-muted">
                            <span className="tabular-nums whitespace-nowrap">{fmtClock(seg.start)} – {seg.end ? fmtClock(seg.end) : '…'}</span>
                            {t('reporting.break')}
                        </div>
                    ))}
                </div>
            ))}
            {canEdit && <button type="button" onClick={onAdd} className="btn-secondary w-full mt-1">{t('reporting.addAttendance')}</button>}
        </Card>
    );
}

// ─────────────────────────────────────────────────────────────────────
//  Projektzeit eines Mitarbeiters (Ich / Mitarbeiter)
// ─────────────────────────────────────────────────────────────────────
function ProjectTimeReport({
    employee, entries, from, to, projects,
}: {
    employee: Employee;
    entries: TimeEntry[];
    from: Date; to: Date;
    projects: any[];
}) {
    const { t } = useTranslation();
    const schedule = employee.weekly_schedule || defaultSchedule(employee.weekly_hours);
    const stats = useMemo(() => aggregatePeriod(entries, from, to, schedule, projects), [entries, from, to, schedule, projects]);

    const handleExport = () => {
        const csv = buildCsv(entries, employee, projects);
        downloadCsv(csv, `projektzeit_${employee.name.replace(/\s+/g, '_')}_${isoDate(from)}_${isoDate(to)}.csv`);
    };

    return (
        <div className="space-y-6 min-w-0">
            <Card title={t('reporting.projectTime')} right={<CsvButton onClick={handleExport} />}>
                <Figures items={[
                    [t('reporting.logged'), `${formatHours(stats.totalHours)} h`],
                    [t('reporting.target'), `${formatHours(stats.targetHours)} h`],
                    [t('reporting.difference'), `${stats.deltaHours > 0 ? '+' : ''}${formatHours(stats.deltaHours)} h`],
                ]} />
                {stats.days.length > 0 && stats.days.length <= 62 && stats.totalHours > 0 && <DayBars days={stats.days} schedule={schedule} />}
            </Card>
            {stats.projects.length > 0 && (
                <Card title={t('reporting.byProject')}>
                    <RankBars items={stats.projects.map(p => ({ id: p.projectId, label: p.projectTitle, sub: p.clientName, hours: p.hours, pct: p.pct }))} />
                </Card>
            )}
            {entries.length > 0 && <Card title={t('reporting.entries')} flush><EntriesTable entries={entries} showProject showEmployee={false} /></Card>}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────
//  Projekt- / Kunden-Report (gruppiert)
// ─────────────────────────────────────────────────────────────────────
function ScopedReport({
    entries, groupBy, employees, projects, from, title,
}: {
    entries: TimeEntry[];
    groupBy: 'employee' | 'project';
    employees: Employee[];
    projects: any[];
    from: Date;
    title: string;
}) {
    const { t } = useTranslation();
    const total = entries.reduce((s, e) => s + Number(e.hours || 0), 0);

    const groups = useMemo(() => {
        const map = new Map<string, { id: string; label: string; sub?: string; hours: number }>();
        for (const e of entries) {
            if (groupBy === 'employee') {
                const emp = (e as any).employees || employees.find(em => em.id === e.employee_id);
                const id = e.employee_id;
                const cur = map.get(id);
                if (cur) cur.hours += Number(e.hours || 0);
                else map.set(id, { id, label: emp?.name || t('reporting.unknown'), sub: emp?.job_title, hours: Number(e.hours || 0) });
            } else {
                const proj = e.projects || projects.find(p => p.id === e.project_id);
                const id = e.project_id;
                const cur = map.get(id);
                if (cur) cur.hours += Number(e.hours || 0);
                else map.set(id, { id, label: proj?.title || t('reporting.unknown'), sub: (proj as any)?.clients?.name, hours: Number(e.hours || 0) });
            }
        }
        return Array.from(map.values())
            .map(g => ({ ...g, pct: total > 0 ? g.hours / total : 0 }))
            .sort((a, b) => b.hours - a.hours);
    }, [entries, groupBy, employees, projects, total, t]);

    const handleExport = () => {
        const csv = buildTimeEntriesCsv(entries, employees, projects);
        const scope = groupBy === 'employee' ? 'projekt' : 'kunde';
        downloadCsv(csv, `${scope}_${title.replace(/\s+/g, '_')}_${isoDate(from)}.csv`);
    };

    if (!entries.length) return <EmptyState text={t('reporting.noEntries')} />;
    return (
        <div className="space-y-6">
            <Card title={t(groupBy === 'employee' ? 'reporting.byEmployee' : 'reporting.byProject')} right={<CsvButton onClick={handleExport} />}>
                <Figures items={[
                    [t('reporting.logged'), `${formatHours(total)} h`],
                    [t(groupBy === 'employee' ? 'reporting.people' : 'reporting.projects'), String(groups.length)],
                ]} />
                <RankBars items={groups} />
            </Card>
            <Card title={t('reporting.entries')} flush><EntriesTable entries={entries} showProject={groupBy === 'project'} showEmployee /></Card>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────
//  Shared UI primitives
// ─────────────────────────────────────────────────────────────────────
function LeadingBadge({ icon: Icon }: { icon: React.ComponentType<any> }) {
    return (
        <span className="w-7 h-7 rounded-sm flex items-center justify-center shrink-0 bg-hover text-text-muted">
            <Icon size={14} />
        </span>
    );
}

function EmptyState({ text }: { text: string }) {
    return <div className="card empty-state"><div className="empty-state-title !mb-0">{text}</div></div>;
}

function CsvButton({ onClick }: { onClick: () => void }) {
    const { t } = useTranslation();
    return <button type="button" onClick={onClick} className="btn-ghost !px-3">{t('reporting.csv')}</button>;
}

function Card({ title, right, flush, children }: { title: string; right?: React.ReactNode; flush?: boolean; children: React.ReactNode }) {
    return (
        <section className="card">
            <div className="flex items-center justify-between min-h-[68px] px-7 pt-2">
                <h2 className="ds-title">{title}</h2>
                {right && <div className="-mr-3">{right}</div>}
            </div>
            <div className={flush ? 'pb-2' : 'px-7 pb-7'}>{children}</div>
        </section>
    );
}

/** Kennzahlen in einer Zeile: die erste ist die wichtigste. */
function Figures({ items }: { items: [string, string][] }) {
    return (
        <dl className="flex flex-wrap gap-x-10 gap-y-3 mb-6">
            {items.map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse">
                    <dt className="text-[12px] text-text-muted">{label}</dt>
                    <dd className="ds-heading tabular-nums">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function EntriesTable({ entries, showProject, showEmployee }: { entries: TimeEntry[]; showProject: boolean; showEmployee: boolean }) {
    const { t, i18n } = useTranslation();
    const sorted = useMemo(() => [...entries].sort((a, b) => b.date.localeCompare(a.date)), [entries]);
    const head = 'h-11 px-3 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[13px]">
                <thead>
                    <tr className="border-y border-default">
                        <th className={`${head} pl-7`}>{t('reporting.date')}</th>
                        {showEmployee && <th className={head}>{t('reporting.mode.employee')}</th>}
                        {showProject && <th className={head}>{t('reporting.mode.project')}</th>}
                        <th className={head}>{t('reporting.description')}</th>
                        <th className={`${head} pr-7 text-right`}>{t('reporting.hours')}</th>
                    </tr>
                </thead>
                <tbody>
                    {sorted.map(e => (
                        <tr key={e.id} className="h-14 border-b border-subtle last:border-0">
                            <td className="pl-7 pr-3 tabular-nums whitespace-nowrap text-text-muted">
                                {new Date(e.date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: '2-digit' })}
                            </td>
                            {showEmployee && <td className="px-3 whitespace-nowrap text-text-primary">{(e as any).employees?.name || '–'}</td>}
                            {showProject && (
                                <td className="px-3 max-w-[280px]">
                                    <span className="block truncate text-[14px] font-semibold text-text-primary">{e.projects?.title || '–'}</span>
                                    {(e.projects as any)?.clients?.name && <span className="block truncate text-[12px] text-text-muted">{(e.projects as any).clients.name}</span>}
                                </td>
                            )}
                            <td className="px-3 py-2 text-text-secondary">{e.description || <span className="text-text-placeholder">–</span>}</td>
                            <td className="pl-3 pr-7 text-right tabular-nums font-semibold text-text-primary">{formatHours(Number(e.hours || 0))}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function RankBars({ items }: { items: { id: string; label: string; sub?: string; hours: number; pct: number }[] }) {
    const max = Math.max(...items.map(i => i.hours), 1);
    return (
        <div>
            {items.map(i => (
                <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_88px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_72px_48px] items-center gap-x-5 min-h-[56px] border-t border-subtle first:border-0 text-[13px]">
                    <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-text-primary" title={i.label}>{i.label}</div>
                        {i.sub && <div className="truncate text-[12px] text-text-muted">{i.sub}</div>}
                    </div>
                    <BudgetBar pct={(i.hours / max) * 100} className="hidden sm:block" />
                    <span className="text-right tabular-nums text-text-primary">{formatHours(i.hours)} h</span>
                    <span className="hidden sm:block text-right tabular-nums text-text-muted">{Math.round(i.pct * 100)} %</span>
                </div>
            ))}
        </div>
    );
}

function DayBars({ days, schedule }: { days: { date: string; hours: number }[]; schedule: number[] }) {
    const { t, i18n } = useTranslation();
    const max = Math.max(...schedule, ...days.map(d => d.hours), 1);
    const dense = days.length > 14;
    return (
        <div className={`flex items-end ${dense ? 'gap-1' : 'gap-3'}`}>
            {days.map(d => {
                const dt = new Date(d.date);
                const target = schedule[(dt.getDay() + 6) % 7] ?? 0;
                const title = `${dt.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}: ${formatHours(d.hours)} h · ${target ? t('reporting.targetHours', { hours: formatHours(target) }) : t('reporting.dayOff')}`;
                return (
                    <div key={d.date} className="flex-1 min-w-0 text-center" title={title}>
                        <div className="h-4 text-[12px] leading-4 font-semibold tabular-nums text-text-secondary">{!dense && d.hours > 0 ? formatHours(d.hours) : ''}</div>
                        <div className="relative flex items-end justify-center h-32 mt-1.5 border-b border-default">
                            {target > 0 && <div className="absolute inset-x-0 border-t border-dashed border-strong" style={{ bottom: `${(target / max) * 100}%` }} />}
                            <div className="relative w-full max-w-[40px] rounded-t-[4px]" style={{ height: `${(d.hours / max) * 100}%`, background: 'var(--text-primary)' }} />
                        </div>
                        <div className="mt-2 text-[12px] leading-4 tabular-nums text-text-muted overflow-visible whitespace-nowrap">
                            {dense ? (dt.getDate() % 5 === 0 || dt.getDate() === 1 ? dt.getDate() : '\u00a0') : `${dt.toLocaleDateString(i18n.language, { weekday: 'short' })} ${dt.getDate()}.`}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// ── Helpers ──
function formatHours(h: number): string {
    if (Number.isInteger(h)) return String(h);
    return h.toFixed(1).replace('.', ',');
}

function fmtClock(iso?: string | null): string {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function defaultSchedule(weeklyHours?: number): number[] {
    const h = weeklyHours && weeklyHours > 0 ? weeklyHours / 5 : 8;
    return [h, h, h, h, h, 0, 0];
}

function endOfToday(): Date {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d;
}

function getWeekNumber(d: Date): number {
    const target = new Date(d);
    target.setHours(0, 0, 0, 0);
    target.setDate(target.getDate() + 3 - ((target.getDay() + 6) % 7));
    const week1 = new Date(target.getFullYear(), 0, 4);
    return 1 + Math.round(((target.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
}
