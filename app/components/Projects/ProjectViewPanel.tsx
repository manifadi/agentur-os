import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import ViewSwitcher from '../UI/ViewSwitcher';
import { DENSITIES, Density, PROJECT_COLUMNS, ProjectColumn } from './ProjectList';

export type SortOrder = 'deadline_asc' | 'deadline_desc' | 'created_desc' | 'title_asc';
const SORTS: SortOrder[] = ['created_desc', 'deadline_asc', 'deadline_desc', 'title_asc'];

export interface ProjectViewPrefs {
    columns: ProjectColumn[];
    density: Density;
    allProjects: boolean; // auch Projekte, an denen man nicht beteiligt ist
}
export const DEFAULT_VIEW: ProjectViewPrefs = {
    columns: ['status', 'pm', 'budget', 'deadline', 'toBill'],
    density: 'airy',
    allProjects: false,
};

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <label className="flex items-center justify-between gap-4 h-11 cursor-pointer text-[13px] text-text-primary">
            {label}
            <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="switch" />
        </label>
    );
}

export default function ProjectViewPanel({ prefs, onChange, sort, onSort, onClose }: {
    prefs: ProjectViewPrefs;
    onChange: (p: ProjectViewPrefs) => void;
    sort: SortOrder;
    onSort: (s: SortOrder) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[90] bg-black/20" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <aside
                role="dialog" aria-modal="true" aria-labelledby="view-title"
                className="absolute right-4 top-4 bottom-4 w-[380px] max-w-[calc(100vw-2rem)] flex flex-col rounded-2xl p-7 bg-surface border border-default shadow-lg"
            >
                <div className="flex items-start justify-between">
                    <div>
                        <h2 id="view-title" className="ds-title">{t('projects.viewTitle')}</h2>
                        <p className="text-[12px] text-text-muted mt-1">{t('projects.viewHint')}</p>
                    </div>
                    <button onClick={onClose} className="side-icon-btn -mr-2 -mt-1" aria-label={t('common.close')}><X size={17} /></button>
                </div>

                <div className="flex-1 overflow-y-auto mt-6 -mr-3 pr-3">
                    <div className="section-header-label mb-1">{t('projects.columns')}</div>
                    {PROJECT_COLUMNS.map(c => (
                        <Toggle
                            key={c} label={t(`projects.col.${c}`)} checked={prefs.columns.includes(c)}
                            onChange={on => onChange({ ...prefs, columns: on ? [...prefs.columns, c] : prefs.columns.filter(x => x !== c) })}
                        />
                    ))}

                    <div className="section-header-label mt-6 mb-1">{t('projects.scope')}</div>
                    <Toggle label={t('projects.allProjects')} checked={prefs.allProjects} onChange={v => onChange({ ...prefs, allProjects: v })} />

                    <label className="section-header-label block mt-6 mb-2" htmlFor="project-sort">{t('projects.sort')}</label>
                    <select id="project-sort" value={sort} onChange={e => onSort(e.target.value as SortOrder)} className="input-field h-10 py-0">
                        {SORTS.map(s => <option key={s} value={s}>{t(`projects.sortBy.${s}`)}</option>)}
                    </select>

                    <div className="section-header-label mt-6 mb-2">{t('projects.density')}</div>
                    <ViewSwitcher<Density>
                        value={prefs.density} onChange={density => onChange({ ...prefs, density })}
                        options={DENSITIES.map(d => ({ value: d, label: t(`projects.densities.${d}`) }))}
                    />
                </div>

                <button onClick={() => { onChange(DEFAULT_VIEW); onSort('created_desc'); }} className="btn-secondary mt-6 h-10 py-0">{t('projects.reset')}</button>
            </aside>
        </div>
    );
}
