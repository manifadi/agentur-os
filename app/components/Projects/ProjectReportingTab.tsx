import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ServiceReport from './ServiceReport';
import { registerCsv } from '../../utils/registerCsv';
import { ChevronDown, Download } from 'lucide-react';
import { Employee, ProjectPosition, ResourceAllocation } from '../../types';
import { isoLocal, isoWeek, parseIsoLocal } from '../../utils/date';
import { ProjectEntry, entryCost, entryRate, fmtEur, laborBudget, remainingPlan, weeklyHours } from '../../utils/projectFinance';
import { fmtHours } from '../ResourcePlanner/shared';
import UserAvatar from '../UI/UserAvatar';
import ViewSwitcher from '../UI/ViewSwitcher';

const PAGE_SIZE = 25;
type Group = 'person' | 'service';

const TH = 'h-11 px-3 text-[11px] font-semibold uppercase text-text-muted whitespace-nowrap';

export default function ProjectReportingTab({ projectTitle, jobNumber, entries: unsorted, positions, allocations, employees, onOpenRatesSidebar }: {
    projectTitle: string;
    jobNumber: string;
    entries: ProjectEntry[];
    positions: ProjectPosition[];
    allocations: ResourceAllocation[];
    employees: Employee[];
    onOpenRatesSidebar: () => void;
}) {
    const { t, i18n } = useTranslation();
    const [showReport, setShowReport] = useState(false);
    const [group, setGroup] = useState<Group>('person');
    const [limit, setLimit] = useState(PAGE_SIZE);
    const date = (iso: string) => parseIsoLocal(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: '2-digit' });

    const entries = useMemo(() => [...unsorted].sort((a, b) => b.date.localeCompare(a.date)), [unsorted]);
    const weeks = useMemo(() => weeklyHours(entries, new Date()), [entries]);
    const peak = Math.max(...weeks.map(w => w.hours), 1);

    const budget = laborBudget(positions);
    const cost = entries.reduce((s, e) => s + entryCost(e), 0);
    const hours = entries.reduce((s, e) => s + (Number(e.hours) || 0), 0);
    const rest = useMemo(
        () => remainingPlan(allocations, entries, id => Number(employees.find(e => e.id === id)?.hourly_rate) || 0, new Date()),
        [allocations, entries, employees]);
    const expected = cost + rest.cost;

    const groups = useMemo(() => {
        const map = new Map<string, { label: string; person?: ProjectEntry['employees']; hours: number; cost: number }>();
        for (const e of entries) {
            const key = group === 'person' ? e.employee_id : (e.agency_positions?.id ?? '');
            const row = map.get(key) ?? {
                label: (group === 'person' ? e.employees?.name : e.agency_positions?.title) ?? (group === 'person' ? '–' : t('project.noService')),
                person: group === 'person' ? e.employees : undefined, hours: 0, cost: 0,
            };
            map.set(key, { ...row, hours: row.hours + (Number(e.hours) || 0), cost: row.cost + entryCost(e) });
        }
        return Array.from(map.entries()).sort((a, b) => b[1].hours - a[1].hours);
    }, [entries, group, t]);

    const external = positions.filter(p => p.is_external).map(p => ({
        ...p, buy: (Number(p.quantity) || 0) * (Number(p.purchase_price) || 0), sell: (Number(p.quantity) || 0) * (Number(p.unit_price) || 0),
    }));

    const exportCSV = () => {
        const rows = [
            [t('project.date'), t('resources.person'), t('project.service'), t('project.description'), t('project.hours'), t('project.rate'), t('project.value')],
            ...entries.map(e => [date(e.date), e.employees?.name || '', e.agency_positions?.title || '', e.description || '', Number(e.hours) || 0, entryRate(e), entryCost(e)]),
        ];
        const blob = new Blob([registerCsv(rows)], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `${jobNumber}-${isoLocal(new Date())}.csv`; a.click();
        URL.revokeObjectURL(url);
    };

    const line = (label: string, value: string, strong = false) => (
        <div className="flex items-baseline justify-between gap-4">
            <dt className="text-text-muted">{label}</dt>
            <dd className={`tabular-nums text-text-primary ${strong ? 'text-[17px] font-semibold' : ''}`}>{value}</dd>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                <section className="card p-7 lg:col-span-2 min-w-0 flex flex-col">
                    <h2 className="ds-title">{t('project.hoursPerWeek')}</h2>
                    {weeks.length === 0 ? <p className="mt-5 text-[13px] text-text-muted">{t('project.noEntries')}</p> : (
                        <div className="flex items-stretch gap-1 mt-6 flex-1 min-h-[210px]">
                            {weeks.map(w => {
                                const kw = isoWeek(parseIsoLocal(w.monday)).week;
                                return (
                                    <div
                                        key={w.monday} tabIndex={0} role="img"
                                        aria-label={t('project.weekHours', { week: kw, hours: fmtHours(w.hours) })}
                                        className="group relative flex-1 flex flex-col items-center rounded-sm outline-none hover:bg-subtle focus-visible:bg-subtle"
                                    >
                                        <span className="flex-1 w-full flex flex-col items-center justify-end">
                                            <span className="h-5 text-[12px] tabular-nums text-text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">{fmtHours(w.hours)} h</span>
                                            <span className="w-full flex items-end justify-center" style={{ height: 'calc(100% - 20px)' }}>
                                                <span className="block w-full max-w-[24px] rounded-t" style={{ height: `${(w.hours / peak) * 100}%`, background: 'var(--text-primary)' }} />
                                            </span>
                                        </span>
                                        <span className="w-full pt-2 pb-1 text-center text-[12px] text-text-muted tabular-nums whitespace-nowrap" style={{ borderTop: '1px solid var(--border-default)' }}>{kw}</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {weeks.length > 0 && <p className="mt-1 text-[12px] text-text-muted">{t('project.weekAxis')}</p>}
                </section>

                <section className="card p-7">
                    <div className="flex items-center justify-between gap-4 mb-5">
                        <h2 className="ds-title">{t('project.forecast')}</h2>
                        <button onClick={onOpenRatesSidebar} className="text-[13px] text-text-muted hover:text-text-primary transition-colors">{t('project.rates')}</button>
                    </div>
                    <dl className="space-y-3.5 text-[13px]">
                        {line(t('project.soFar', { hours: fmtHours(hours) }), fmtEur(cost))}
                        {line(t('project.stillPlanned', { hours: fmtHours(rest.hours) }), fmtEur(rest.cost))}
                        <div className="border-t border-default pt-3.5">{line(t('project.expected'), fmtEur(expected), true)}</div>
                        {budget > 0 && line(t('project.calculated'), fmtEur(budget))}
                    </dl>
                    {budget > 0 && (
                        <p className={`mt-5 px-4 py-3 rounded-sm text-[13px] ${expected > budget ? 'bg-danger-subtle text-danger-text' : 'bg-success-subtle text-success-text'}`}>
                            {t(expected > budget ? 'project.over' : 'project.within', { amount: fmtEur(Math.abs(budget - expected)) })}
                        </p>
                    )}
                    <p className="mt-4 text-[12px] text-text-muted">{t('project.forecastHint')}</p>
                </section>
            </div>

            {entries.length > 0 && (
                <section className="card overflow-x-auto">
                    <div className="flex items-center justify-between gap-4 px-7 pt-6 pb-3">
                        <h2 className="ds-title">{t('project.whoWhat')}</h2>
                        <ViewSwitcher<Group> size="sm" value={group} onChange={setGroup} options={[{ value: 'person', label: t('resources.person') }, { value: 'service', label: t('project.service') }]} />
                    </div>
                    <table className="w-full min-w-[560px] text-[13px]">
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-default)' }}>
                                <th className={`${TH} pl-7 text-left`}>{t(group === 'person' ? 'resources.person' : 'project.service')}</th>
                                <th className={`${TH} text-right w-28`}>{t('project.hours')}</th>
                                <th className={`${TH} text-right w-32`}>{t('project.value')}</th>
                                <th className={`${TH} pr-7 text-left w-56`}>{t('project.share')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {groups.map(([key, g]) => {
                                const share = hours ? Math.round((g.hours / hours) * 100) : 0;
                                return (
                                    <tr key={key} className="h-14 border-b border-border-subtle last:border-b-0">
                                        <td className="pl-7 pr-3">
                                            <span className="flex items-center gap-3 text-text-primary">
                                                {g.person && <UserAvatar src={g.person.avatar_url} name={g.person.name} initials={g.person.initials} size="xs" />}{g.label}
                                            </span>
                                        </td>
                                        <td className="px-3 text-right tabular-nums text-text-primary">{fmtHours(g.hours)}</td>
                                        <td className="px-3 text-right tabular-nums text-text-primary">{fmtEur(g.cost)}</td>
                                        <td className="pl-3 pr-7">
                                            <span className="flex items-center gap-3">
                                                <span className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-hover)' }}>
                                                    <span className="block h-full rounded-full" style={{ width: `${share}%`, background: 'var(--text-primary)' }} />
                                                </span>
                                                <span className="w-10 text-right tabular-nums text-text-muted">{share} %</span>
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </section>
            )}

            {external.length > 0 && (
                <section className="card overflow-x-auto">
                    <h2 className="ds-title px-7 pt-6 pb-3">{t('project.external')}</h2>
                    <table className="w-full min-w-[560px] text-[13px]">
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-default)' }}>
                                <th className={`${TH} pl-7 text-left`}>{t('project.service')}</th>
                                <th className={`${TH} text-right w-32`}>{t('project.buy')}</th>
                                <th className={`${TH} text-right w-32`}>{t('project.sell')}</th>
                                <th className={`${TH} pr-7 text-right w-36`}>{t('project.margin')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {external.map(p => (
                                <tr key={p.id} className="h-12 border-b border-border-subtle last:border-b-0 tabular-nums">
                                    <td className="pl-7 pr-3 text-text-primary">{p.title || '–'}</td>
                                    <td className="px-3 text-right text-text-muted">{fmtEur(p.buy)}</td>
                                    <td className="px-3 text-right text-text-primary">{fmtEur(p.sell)}</td>
                                    <td className={`pl-3 pr-7 text-right ${p.sell < p.buy ? 'text-danger-text font-semibold' : 'text-text-primary'}`}>{fmtEur(p.sell - p.buy)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            )}

            {entries.length > 0 && (
                <section className="card overflow-x-auto">
                    <div className="flex flex-wrap items-center gap-3 px-7 pt-6 pb-3">
                        <h2 className="ds-title mr-auto">{t('project.entries')} <span className="font-normal text-text-muted">{entries.length}</span></h2>
                        <button className="btn-secondary" onClick={() => setShowReport(true)}>{t('workflows.report')}</button>
                        {showReport && <ServiceReport entries={entries} title={[jobNumber, projectTitle].filter(Boolean).join(' · ')} onClose={() => setShowReport(false)} />}
                        <button onClick={exportCSV} className="btn-ghost"><Download size={14} /> CSV</button>
                    </div>
                    <table className="w-full min-w-[760px] text-[13px]">
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-default)' }}>
                                <th className={`${TH} pl-7 text-left w-28`}>{t('project.date')}</th>
                                <th className={`${TH} text-left`}>{t('resources.person')}</th>
                                <th className={`${TH} text-left`}>{t('project.service')}</th>
                                <th className={`${TH} text-left`}>{t('project.description')}</th>
                                <th className={`${TH} text-right`}>{t('project.hours')}</th>
                                <th className={`${TH} pr-7 text-right`}>{t('project.value')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {entries.slice(0, limit).map(e => (
                                <tr key={e.id} className="h-12 border-b border-border-subtle last:border-b-0">
                                    <td className="pl-7 pr-3 text-text-muted tabular-nums">{date(e.date)}</td>
                                    <td className="px-3 text-text-primary whitespace-nowrap">{e.employees?.name ?? '–'}</td>
                                    <td className="px-3 text-text-muted">{e.agency_positions?.title ?? '–'}</td>
                                    <td className="px-3 text-text-muted max-w-[320px] truncate" title={e.description ?? undefined}>{e.description || '–'}</td>
                                    <td className="px-3 text-right tabular-nums text-text-primary">{fmtHours(Number(e.hours) || 0)}</td>
                                    <td className="pl-3 pr-7 text-right tabular-nums text-text-muted">{entryRate(e) ? fmtEur(entryCost(e)) : '–'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {entries.length > limit && (
                        <button onClick={() => setLimit(l => l + PAGE_SIZE)} className="btn-ghost mx-auto my-4 flex"><ChevronDown size={14} /> {t('projects.more', { count: entries.length - limit })}</button>
                    )}
                </section>
            )}
        </div>
    );
}
