import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Project } from '../../types';
import { CLOSED_STATUS, STATUS_OPTIONS, getStatusDot } from '../../utils';
import { spaLinkClick } from '../../lib/navlink';
import ClientLogo from '../UI/ClientLogo';
import UserAvatar from '../UI/UserAvatar';
import { Deadline } from './ProjectList';

/** Projekte nach Status. Karte in eine andere Spalte ziehen ändert den Status. */
export default function ProjectBoard({ projects, onSelectProject, onStatusChange }: {
    projects: Project[];
    onSelectProject: (project: Project) => void;
    onStatusChange: (project: Project, status: string) => void;
}) {
    const { t } = useTranslation();
    const [dragged, setDragged] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);

    // Abschluss-Spalten nur zeigen, wenn dort etwas liegt oder gerade gezogen wird.
    const columns = STATUS_OPTIONS.filter(s => !CLOSED_STATUS.includes(s) || dragged || projects.some(p => p.status === s));

    const drop = (status: string) => {
        const project = projects.find(p => p.id === dragged);
        setDragged(null); setOver(null);
        if (project && project.status !== status) onStatusChange(project, status);
    };

    return (
        <div className="flex gap-4 overflow-x-auto pb-4 items-start">
            {columns.map(status => {
                const items = projects.filter(p => p.status === status);
                return (
                    <section
                        key={status}
                        onDragOver={e => { e.preventDefault(); setOver(status); }}
                        onDragLeave={() => setOver(null)}
                        onDrop={() => drop(status)}
                        className="w-[270px] shrink-0 rounded-2xl p-2 min-h-[160px] transition-colors"
                        style={{ background: over === status ? 'var(--bg-hover)' : undefined }}
                    >
                        <h2 className="flex items-center gap-2 px-2 pt-1 pb-3 text-[13px] font-semibold text-text-primary">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${getStatusDot(status)}`} />
                            <span className="truncate">{t(`projects.status.${status}`, status)}</span>
                            <span className="font-normal text-text-muted">{items.length}</span>
                        </h2>
                        <div className="space-y-2">
                            {items.map(p => (
                                <a
                                    key={p.id}
                                    href={`/projekte/${p.id}`}
                                    onClick={e => spaLinkClick(e, () => onSelectProject(p))}
                                    draggable
                                    onDragStart={() => setDragged(p.id)}
                                    onDragEnd={() => { setDragged(null); setOver(null); }}
                                    className={`card block p-4 cursor-grab active:cursor-grabbing ${dragged === p.id ? 'opacity-40' : ''}`}
                                >
                                    <span className="block text-[14px] font-semibold text-text-primary leading-snug">{p.title}</span>
                                    <span className="flex items-center gap-2 mt-2 text-[12px] text-text-muted">
                                        <ClientLogo cover src={p.clients?.logo_url} name={p.clients?.name} size={24} rounded="rounded-[6px]" />
                                        <span className="truncate">{p.clients?.name}</span>
                                    </span>
                                    <span className="flex items-center justify-between mt-3 text-[12px] h-6">
                                        <Deadline project={p} />
                                        {p.employees && <UserAvatar src={p.employees.avatar_url} name={p.employees.name} initials={p.employees.initials} size="xs" />}
                                    </span>
                                </a>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
