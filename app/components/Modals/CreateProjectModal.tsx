import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, Search, X } from 'lucide-react';
import { Client, Employee, Project } from '../../types';
import { StatusPill } from '../Projects/ProjectList';
import ClientLogo from '../UI/ClientLogo';
import ViewSwitcher from '../UI/ViewSwitcher';

interface CreateProjectModalProps {
    isOpen: boolean;
    clients: Client[];
    employees: Employee[];
    projects: Project[];
    joinedProjectIds: string[];
    currentUserId: string;
    onClose: () => void;
    onCreate: (data: { title: string; jobNr: string; clientId: string; pmId: string; deadline?: string }) => Promise<void>;
    onJoin: (projectId: string) => Promise<void>;
}

function generateJobNumber(existingProjects: Project[]): string {
    const yearShort = new Date().getFullYear().toString().slice(-2);
    const prefix = `${yearShort}_`;
    const maxNum = existingProjects
        .filter(p => p.job_number?.startsWith(prefix))
        .reduce((max, p) => {
            const parts = p.job_number.split('_');
            const n = parts.length === 2 ? parseInt(parts[1]) || 0 : 0;
            return n > max ? n : max;
        }, 0);
    return `${prefix}${(maxNum + 1).toString().padStart(4, '0')}`;
}

const EMPTY = { title: '', clientId: '', pmId: '', deadline: '' };
const LABEL = 'block mb-2 text-[12px] font-medium text-text-muted';

/** Neues Projekt anlegen oder einem bestehenden beitreten. */
export default function CreateProjectModal({ isOpen, clients, employees, projects, joinedProjectIds, currentUserId, onClose, onCreate, onJoin }: CreateProjectModalProps) {
    const { t } = useTranslation();
    const [tab, setTab] = useState<'new' | 'join'>('new');
    const [data, setData] = useState(EMPTY);
    const [jobNr, setJobNr] = useState<string | null>(null);   // null = nächste freie Nummer
    const [errors, setErrors] = useState<{ title?: boolean; clientId?: boolean }>({});
    const [busy, setBusy] = useState(false);
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        setTab('new'); setData(EMPTY); setJobNr(null); setErrors({}); setQuery('');
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const set = (patch: Partial<typeof EMPTY>) => { setData(d => ({ ...d, ...patch })); setErrors({}); };
    const number = jobNr ?? generateJobNumber(projects);
    const q = query.trim().toLowerCase();
    const found = projects.filter(p => !q || `${p.title} ${p.job_number} ${p.clients?.name ?? ''}`.toLowerCase().includes(q));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const missing = { title: !data.title.trim(), clientId: !data.clientId };
        setErrors(missing);
        if (missing.title || missing.clientId) return;
        setBusy(true);
        await onCreate({ ...data, title: data.title.trim(), jobNr: number.trim() || generateJobNumber(projects) });
        setBusy(false);
    };

    const error = (text: string) => <span role="alert" className="block mt-1.5 text-[12px] text-danger-text">{text}</span>;

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center p-4 animate-in fade-in duration-200" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="project-new" className="w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl bg-surface border border-default shadow-2xl p-7">
                <div className="flex items-center justify-between mb-5">
                    <h2 id="project-new" className="ds-heading">{t('projects.create')}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <ViewSwitcher<'new' | 'join'>
                    value={tab} onChange={setTab} className="self-start mb-6"
                    options={[{ value: 'new', label: t('projects.tabNew') }, { value: 'join', label: t('projects.tabJoin') }]}
                />

                {tab === 'new' ? (
                    <form onSubmit={submit} noValidate className="space-y-5 overflow-y-auto -mx-1 px-1">
                        <label className="block"><span className={LABEL}>{t('projects.titleLabel')}</span>
                            <input autoFocus value={data.title} onChange={e => set({ title: e.target.value })} aria-invalid={!!errors.title} className="input-field" />
                            {errors.title && error(t('projects.titleMissing'))}
                        </label>
                        <label className="block"><span className={LABEL}>{t('projects.clientLabel')}</span>
                            <select value={data.clientId} onChange={e => set({ clientId: e.target.value })} aria-invalid={!!errors.clientId} className="input-field">
                                <option value="" />
                                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            {errors.clientId && error(t('projects.clientMissing'))}
                        </label>
                        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
                            <label className="block"><span className={LABEL}>{t('projects.col.pm')}</span>
                                <select value={data.pmId} onChange={e => set({ pmId: e.target.value })} className="input-field">
                                    <option value="">–</option>
                                    {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                </select>
                            </label>
                            <label className="block"><span className={LABEL}>{t('projects.deadline')}</span>
                                <input type="date" value={data.deadline} onChange={e => set({ deadline: e.target.value })} className="input-field" />
                            </label>
                            <label className="block"><span className={LABEL}>{t('projects.col.job')}</span>
                                <input value={number} onChange={e => setJobNr(e.target.value)} className="input-field tabular-nums" />
                            </label>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <button type="button" onClick={onClose} className="btn-ghost">{t('common.cancel')}</button>
                            <button type="submit" disabled={busy} className="btn-dark">{t('projects.create')}</button>
                        </div>
                    </form>
                ) : (
                    <>
                        <label className="relative block">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                            <input autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} className="input-field !pl-9" />
                        </label>
                        <ul className="mt-3 h-[340px] overflow-y-auto -mx-2 px-2">
                            {found.map(p => {
                                const joined = joinedProjectIds.includes(p.id) || p.project_manager_id === currentUserId;
                                return (
                                    <li key={p.id} className="flex items-center gap-3 min-h-[56px] border-b border-default last:border-b-0">
                                        <ClientLogo src={p.clients?.logo_url} name={p.clients?.name} size={32} />
                                        <span className="flex-1 min-w-0">
                                            <span className="block truncate text-[14px] font-semibold text-text-primary">{p.title}</span>
                                            <span className="block truncate text-[12px] text-text-muted">{p.clients?.name} · {p.job_number}</span>
                                        </span>
                                        <StatusPill status={p.status} />
                                        {joined
                                            ? <span className="w-[92px] flex justify-center text-success-text" title={t('projects.member')}><Check size={16} aria-label={t('projects.member')} /></span>
                                            : <button type="button" onClick={() => onJoin(p.id)} className="btn-secondary w-[92px] !px-0">{t('projects.joinAction')}</button>}
                                    </li>
                                );
                            })}
                            {!found.length && <li className="py-10 text-center text-[13px] text-text-muted">{t('projects.empty')}</li>}
                        </ul>
                    </>
                )}
            </div>
        </div>,
        document.body,
    );
}
