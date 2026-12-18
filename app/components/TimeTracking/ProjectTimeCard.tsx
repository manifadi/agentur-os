import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { TimeEntry, Employee } from '../../types';
import { dayCapacity } from '../ResourcePlanner/shared';
import ClientLogo from '../UI/ClientLogo';

interface ProjectTimeCardProps {
    entries: TimeEntry[];
    currentUser?: Employee | null;
    selectedDate: Date;
    onEdit: (entry: TimeEntry) => void;
    onDelete: (id: string) => void;
}

/** Gebuchte Projektzeit eines Tages: Summe gegen das Tagessoll, darunter die Einträge. */
export default function ProjectTimeCard({ entries, currentUser, selectedDate, onEdit, onDelete }: ProjectTimeCardProps) {
    const { t, i18n } = useTranslation();
    const hours = (n: number) => `${n.toLocaleString(i18n.language, { maximumFractionDigits: 2 })} h`;
    const total = entries.reduce((s, e) => s + Number(e.hours || 0), 0);
    // 0 = Mo … 6 = So, wie employees.weekly_schedule
    const target = (() => {
        const index = (selectedDate.getDay() + 6) % 7;
        if (index >= 5 && currentUser?.weekly_schedule?.[index] == null) return 0;
        return currentUser ? dayCapacity(currentUser, index) : 8;
    })();

    return (
        <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-7 py-5">
                <h2 className="ds-title">{t('time.projectTime')}</h2>
                <div className="flex-1 min-w-[160px] h-1.5 rounded-full overflow-hidden bg-subtle">
                    <div className="h-full rounded-full" style={{ background: 'var(--action)', width: `${Math.min((total / (target || total || 1)) * 100, 100)}%` }} />
                </div>
                <span className="tabular-nums text-[14px] text-text-muted"><span className="text-[16px] font-semibold text-text-primary">{hours(total)}</span> / {hours(target)}</span>
            </div>
            {!entries.length && <p className="px-7 py-12 border-t border-default text-center text-[13px] text-text-muted">{t('time.noEntries')}</p>}
            {entries.map(entry => {
                const client = entry.projects?.clients;
                return (
                    <div key={entry.id} className="group flex items-center gap-1 sm:gap-4 min-h-[56px] px-3 sm:px-7 py-2 border-t border-subtle hover:bg-hover">
                        <ClientLogo src={client?.logo_url} name={client?.name} size={32} />
                        <button type="button" onClick={() => onEdit(entry)} className="text-left flex-1 md:flex-none md:w-52 min-w-0">
                            <div className="truncate text-[14px] font-medium text-text-primary">{entry.projects?.title || t('time.unknownProject')}</div>
                            <div className="truncate text-[12px] text-text-muted">{[client?.name, entry.projects?.job_number].filter(Boolean).join(' · ')}</div>
                            <div className="text-xs truncate md:hidden">{entry.description}</div>
                        </button>
                        <p className="hidden md:block flex-1 min-w-0 truncate text-[13px] text-text-secondary" title={entry.description}>{entry.description}</p>
                        <div className="flex">
                            <button type="button" onClick={() => onEdit(entry)} className="side-icon-btn !w-8 !h-8" title={t('common.edit')} aria-label={t('common.edit')}><Pencil size={15} /></button>
                            <button type="button" onClick={() => onDelete(entry.id)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={t('common.delete')}><Trash2 size={14} /></button>
                        </div>
                        <span className="w-16 text-right tabular-nums text-[14px] font-medium text-text-primary">{hours(Number(entry.hours))}</span>
                    </div>
                );
            })}
        </div>
    );
}
