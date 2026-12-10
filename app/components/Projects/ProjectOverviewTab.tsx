import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { Client, Employee, Project, ProjectLog, ProjectPosition, ResourceAllocation, Todo } from '../../types';
import { getDeadlineColorClass } from '../../utils';
import { isoWeek, mondayOf, parseIsoLocal } from '../../utils/date';
import { ProjectEntry, entryCost, fmtEur, hoursByService, laborBudget } from '../../utils/projectFinance';
import { spaLinkClick } from '../../lib/navlink';
import { DAYS, allocTotal, fmtHours } from '../ResourcePlanner/shared';
import UserAvatar from '../UI/UserAvatar';
import { BudgetBar, Deadline } from './ProjectList';

function Card({ title, link, children }: { title: string; link?: { label: string; onClick: () => void }; children: React.ReactNode }) {
    return (
        <section className="card p-7">
            <div className="flex items-center justify-between gap-4 mb-5">
                <h2 className="ds-title">{title}</h2>
                {link && <button onClick={link.onClick} className="text-[13px] text-text-muted hover:text-text-primary transition-colors whitespace-nowrap">{link.label} →</button>}
            </div>
            {children}
        </section>
    );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] text-text-muted">{children}</p>;

export type OverviewTarget = 'leistungen' | 'aufgaben' | 'protokolle' | 'rechnung';

export default function ProjectOverviewTab({ project, client, employees, positions, entries, allocations, todos, logs, onTab, onTask, onEdit }: {
    project: Project;
    client?: Client;
    employees: Employee[];
    positions: ProjectPosition[];
    entries: ProjectEntry[];
    allocations: ResourceAllocation[];
    todos: Todo[];
    logs: ProjectLog[];
    onTab: (tab: OverviewTarget) => void;
    onTask: (todo: Todo) => void;
    onEdit: () => void;
}) {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const date = (iso: string) => parseIsoLocal(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });

    const budget = laborBudget(positions);
    const cost = entries.reduce((s, e) => s + entryCost(e), 0);
    const booked = entries.reduce((s, e) => s + (Number(e.hours) || 0), 0);
    const pct = budget > 0 ? Math.round((cost / budget) * 100) : null;
    const services = useMemo(() => hoursByService(positions, entries), [positions, entries]);

    const week = isoWeek(new Date());
    const monday = mondayOf(new Date());
    const planned = allocations
        .filter(a => a.year === week.year && a.week_number === week.week && (allocTotal(a) > 0 || a.scope_open))
        .map(a => ({ a, person: employees.find(e => e.id === a.employee_id) }))
        .filter(x => x.person)
        .sort((x, y) => x.person!.name.localeCompare(y.person!.name));

    const next = todos.filter(x => !x.is_done).sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999')).slice(0, 5);

    const facts: [string, React.ReactNode][] = [
        [t('project.client'), client
            ? <a href={`/clients/${client.id}`} onClick={e => spaLinkClick(e, () => router.push(`/clients/${client.id}`))} className="hover:underline underline-offset-4">{client.name}</a>
            : '–'],
        [t('projects.col.pm'), project.employees?.name ?? t('projects.noPm')],
        [t('project.started'), date(project.created_at)],
        [t('projects.deadline'), <Deadline key="d" project={project} />],
    ];

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6 min-w-0">
                <Card title={t('projects.budget')} link={{ label: t('project.tab.leistungen'), onClick: () => onTab('leistungen') }}>
                    {pct !== null ? (
                        <>
                            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
                                <span className={`text-[28px] font-semibold leading-none tabular-nums ${pct > 100 ? 'text-danger-text' : 'text-text-primary'}`}>
                                    {pct} % <span className="text-[14px] font-normal text-text-muted">{t('project.used')}</span>
                                </span>
                                <span className="text-[13px] text-text-muted tabular-nums">{t('project.ofBudget', { used: fmtEur(cost), total: fmtEur(budget) })}</span>
                            </div>
                            <BudgetBar pct={pct} />
                        </>
                    ) : <Empty>{booked > 0 ? t('project.noBudgetBooked', { hours: fmtHours(booked) }) : t('project.noBudgetYet')}</Empty>}

                    {services.length > 0 && (
                        <ul className="mt-6 space-y-4">
                            {services.map(s => (
                                <li key={s.title ?? '-'} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_120px] items-center gap-5 text-[13px]">
                                    <span className="truncate text-text-primary" title={s.title ?? undefined}>{s.title ?? t('project.noService')}</span>
                                    {s.planned ? <BudgetBar pct={(s.booked / s.planned) * 100} /> : <span className="text-text-placeholder">{t('project.notCalculated')}</span>}
                                    <span className={`text-right tabular-nums ${s.planned && s.booked > s.planned ? 'font-semibold text-danger-text' : 'text-text-muted'}`}>
                                        {s.planned ? t('project.hoursOf', { booked: fmtHours(s.booked), planned: fmtHours(s.planned) }) : `${fmtHours(s.booked)} h`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                <Card title={t('project.thisWeek')} link={{ label: t('nav.resources'), onClick: () => router.push('/ressourcen') }}>
                    {planned.length === 0 ? <Empty>{t('project.nobodyPlanned')}</Empty> : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[480px] text-[13px]">
                                <thead>
                                    <tr className="text-[11px] font-semibold uppercase text-text-muted">
                                        <th className="text-left pb-3">{t('resources.person')}</th>
                                        {DAYS.map((d, i) => (
                                            <th key={d} className="w-14 pb-3 text-center">
                                                {new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i).toLocaleDateString(i18n.language, { weekday: 'short' })}
                                            </th>
                                        ))}
                                        <th className="w-14 pb-3 text-right">{t('resources.sum')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {planned.map(({ a, person }) => (
                                        <tr key={a.id}>
                                            <td className="py-1.5 pr-4">
                                                <span className="flex items-center gap-3">
                                                    <UserAvatar src={person!.avatar_url} name={person!.name} initials={person!.initials} size="xs" />
                                                    <span className="truncate text-text-primary">{person!.name}</span>
                                                </span>
                                            </td>
                                            {DAYS.map(d => {
                                                const h = Number(a[d]) || 0;
                                                return <td key={d} className="px-0.5 py-1.5"><span className={`hour-cell ${h ? 'filled' : ''}`}>{h ? fmtHours(h) : ''}</span></td>;
                                            })}
                                            <td className="text-right font-semibold text-text-primary tabular-nums" title={a.scope_open ? t('resources.scopeOpen') : undefined}>
                                                {allocTotal(a) ? fmtHours(allocTotal(a)) : '?'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>

            <div className="space-y-6 min-w-0">
                <Card title={t('project.facts')} link={{ label: t('common.edit'), onClick: onEdit }}>
                    <dl className="space-y-3.5 text-[13px]">
                        {facts.map(([label, value]) => (
                            <div key={label} className="flex items-baseline justify-between gap-4">
                                <dt className="text-text-muted shrink-0">{label}</dt>
                                <dd className="text-right text-text-primary min-w-0 break-words">{value}</dd>
                            </div>
                        ))}
                    </dl>
                </Card>

                <Card title={t('project.nextSteps')} link={{ label: t('project.tab.aufgaben'), onClick: () => onTab('aufgaben') }}>
                    {next.length === 0 ? <Empty>{t('project.noOpenTasks')}</Empty> : (
                        <ul className="space-y-1 -mx-2">
                            {next.map(x => (
                                <li key={x.id}>
                                    <button onClick={() => onTask(x)} className="w-full text-left px-2 py-2 rounded-xl hover:bg-hover transition-colors">
                                        <span className="block text-[13px] text-text-primary">{x.title}</span>
                                        <span className="block text-[12px] text-text-muted mt-0.5">
                                            {x.deadline && <span className={getDeadlineColorClass(x.deadline)}>{date(x.deadline)}</span>}
                                            {x.deadline && x.employees && ' · '}
                                            {x.employees?.name}
                                            {!x.deadline && !x.employees && t('project.unassigned')}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                <Card title={t('project.latest')} link={{ label: t('project.tab.protokolle'), onClick: () => onTab('protokolle') }}>
                    {logs.length === 0 ? <Empty>{t('project.noLogs')}</Empty> : (
                        <ul className="space-y-3.5">
                            {logs.slice(0, 3).map(l => (
                                <li key={l.id}>
                                    <span className="block text-[13px] text-text-primary">{l.title}</span>
                                    <span className="block text-[12px] text-text-muted mt-0.5">{date(l.entry_date)}{l.employees?.name ? ` · ${l.employees.name}` : ''}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>
        </div>
    );
}
