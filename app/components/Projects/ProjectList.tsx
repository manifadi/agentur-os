import React from 'react';
import { useTranslation } from 'react-i18next';
import { Project } from '../../types';
import { CLOSED_STATUS, getDeadlineColorClass, getStatusStyle } from '../../utils';
import { fmtEur } from '../../utils/projectFinance';
import { ProjectFigures } from '../../hooks/useProjectFigures';
import { spaLinkClick } from '../../lib/navlink';
import ClientLogo from '../UI/ClientLogo';
import UserAvatar from '../UI/UserAvatar';

export const PROJECT_COLUMNS = ['job', 'status', 'pm', 'budget', 'deadline', 'toBill'] as const;
export type ProjectColumn = typeof PROJECT_COLUMNS[number];
export type Density = 'airy' | 'normal' | 'compact';
export const DENSITIES: Density[] = ['airy', 'normal', 'compact'];

const ROW_HEIGHT: Record<Density, string> = { airy: 'h-14', normal: 'h-12', compact: 'h-10' };
const WITHOUT_FIGURES: ProjectColumn[] = ['job', 'status', 'pm', 'deadline'];

export function StatusPill({ status }: { status: string }) {
    const { t } = useTranslation();
    return (
        <span className={`inline-flex items-center h-[22px] px-2.5 rounded-full text-[12px] font-medium whitespace-nowrap ${getStatusStyle(status)}`}>
            {t(`projects.status.${status}`, status)}
        </span>
    );
}

export function BudgetBar({ pct, className = '' }: { pct: number; className?: string }) {
    return (
        <span className={`block h-1.5 rounded-full overflow-hidden ${className}`} style={{ background: 'var(--bg-hover)' }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%`, background: pct > 100 ? 'var(--color-danger)' : 'var(--text-primary)' }} />
        </span>
    );
}

export function Deadline({ project }: { project: Project }) {
    const { i18n } = useTranslation();
    if (!project.deadline) return <span className="text-text-placeholder">–</span>;
    const date = new Date(project.deadline);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return (
        // Bei abgeschlossenen Projekten ist eine alte Deadline kein Alarm mehr.
        <span className={CLOSED_STATUS.includes(project.status) ? 'text-text-muted' : getDeadlineColorClass(project.deadline)}>
            {date.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })}
        </span>
    );
}

interface ProjectListProps {
    projects: Project[];
    onSelectProject: (project: Project) => void;
    columns?: ProjectColumn[];
    density?: Density;
    figures?: Map<string, ProjectFigures> | null;
    /** Schnellaktionen am rechten Zeilenrand, sichtbar beim Darüberfahren. */
    renderActions?: (project: Project) => React.ReactNode;
}

export default function ProjectList({ projects, onSelectProject, columns = WITHOUT_FIGURES, density = 'airy', figures, renderActions }: ProjectListProps) {
    const { t } = useTranslation();
    const show = (c: ProjectColumn) => columns.includes(c);
    const head = 'h-[52px] px-3 text-[11px] font-semibold uppercase text-text-muted whitespace-nowrap';

    if (!projects.length) return <div className="card empty-state"><div className="empty-state-title">{t('projects.empty')}</div></div>;

    return (
        <div className="card overflow-x-auto">
            <table className="stack-table project-register w-full min-w-[760px] text-left text-[13px]">
                <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-default)' }}>
                        <th className={`${head} pl-7`}>{t('projects.project')}</th>
                        {show('job') && <th className={head}>{t('projects.job')}</th>}
                        {show('status') && <th className={head}>{t('projects.statusLabel')}</th>}
                        {show('pm') && <th className={head}>{t('projects.pm')}</th>}
                        {show('budget') && <th className={head}>{t('projects.budget')}</th>}
                        {show('deadline') && <th className={head}>{t('projects.deadline')}</th>}
                        {show('toBill') && <th className={`${head} text-right`}>{t('projects.toBill')}</th>}
                        <th className={renderActions ? 'w-[156px]' : 'w-4'} />
                    </tr>
                </thead>
                <tbody>
                    {projects.map(project => {
                        const f = figures?.get(project.id);
                        return (
                            <tr key={project.id} onClick={() => onSelectProject(project)} className={`ds-table-row group ${ROW_HEIGHT[density]}`}>
                                <td className="pl-7 pr-3 max-w-[380px]">
                                    <div className="flex items-center gap-3">
                                    <ClientLogo cover src={project.clients?.logo_url} name={project.clients?.name} size={density === 'airy' ? 32 : density === 'normal' ? 28 : 24} rounded={density === 'compact' ? 'rounded-[6px]' : 'rounded-sm'} />
                                    <div className="min-w-0">
                                    <a
                                        href={`/projekte/${project.id}`}
                                        onClick={e => spaLinkClick(e, () => onSelectProject(project), { stopPropagation: true })}
                                        className="block truncate text-[14px] font-semibold text-text-primary"
                                        title={project.title}
                                    >
                                        {project.title}
                                        {density === 'compact' && <span className="font-normal text-text-muted"> · {project.clients?.name}</span>}
                                    </a>
                                    {density !== 'compact' && <span className="block truncate text-[12px] text-text-muted">{project.clients?.name ?? '–'}</span>}
                                    </div>
                                    </div>
                                </td>
                                {show('job') && <td data-label={t('projects.job')} className="px-3 text-text-muted tabular-nums whitespace-nowrap">{project.job_number}</td>}
                                {show('status') && <td data-label={t('projects.statusLabel')} className="px-3"><StatusPill status={project.status} /></td>}
                                {show('pm') && (
                                    <td data-label={t('projects.pm')} className="px-3">
                                        {project.employees
                                            ? <span title={project.employees.name}><UserAvatar src={project.employees.avatar_url} name={project.employees.name} initials={project.employees.initials} size="xs" /></span>
                                            : <span className="text-text-placeholder" title={t('projects.noPm')}>–</span>}
                                    </td>
                                )}
                                {show('budget') && (
                                    <td data-label={t('projects.budget')} className="px-3 whitespace-nowrap">
                                        {!f ? <span className="text-text-placeholder">…</span>
                                            : f.usedPct === null ? <span className="text-text-placeholder">{t('projects.noBudget')}</span>
                                                : (
                                                    <span className="flex items-center gap-3.5">
                                                        <BudgetBar pct={f.usedPct} className="w-[110px]" />
                                                        <span className={`tabular-nums ${f.usedPct > 100 ? 'font-semibold text-danger-text' : 'text-text-muted'}`}>{f.usedPct} %</span>
                                                    </span>
                                                )}
                                    </td>
                                )}
                                {show('deadline') && <td data-label={t('projects.deadline')} className="px-3 whitespace-nowrap"><Deadline project={project} /></td>}
                                {show('toBill') && (
                                    <td data-label={t('projects.toBill')} className="px-3 text-right tabular-nums whitespace-nowrap">
                                        {f?.toBill
                                            ? <span className="text-[14px] font-semibold text-text-primary">{fmtEur(f.toBill)}</span>
                                            : <span className="text-text-placeholder">{figures ? '–' : '…'}</span>}
                                    </td>
                                )}
                                {renderActions ? (
                                    // Auch Klicks aus Menüs landen hier und dürfen das Projekt nicht öffnen.
                                    <td onClick={e => e.stopPropagation()} className="sticky right-0 pr-4 cursor-default">
                                        <div className="flex justify-end rounded-sm opacity-0 group-hover:opacity-100 focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity" style={{ background: 'var(--bg-hover)' }}>
                                            {renderActions(project)}
                                        </div>
                                    </td>
                                ) : <td />}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
