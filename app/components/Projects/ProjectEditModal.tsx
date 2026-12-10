import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Client, Employee, Project } from '../../types';
import { STATUS_OPTIONS } from '../../utils';

/** Grunddaten eines Projekts. Wird nur gerendert, solange er offen ist. */
export default function ProjectEditModal({ project, clients, employees, onSave, onClose }: {
    project: Project;
    clients: Client[];
    employees: Employee[];
    onSave: (updates: Partial<Project>) => Promise<void | boolean>;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState({
        title: project.title,
        job_number: project.job_number,
        status: project.status,
        client_id: project.client_id,
        project_manager_id: project.project_manager_id || '',
        deadline: project.deadline?.slice(0, 10) || '',
        google_doc_url: project.google_doc_url || '',
    });
    const [saving, setSaving] = useState(false);
    const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        const ok = await onSave({
            ...form,
            title: form.title.trim(),
            project_manager_id: form.project_manager_id || null,
            deadline: form.deadline || null,
            google_doc_url: form.google_doc_url.trim(),
        });
        setSaving(false);
        if (ok !== false) onClose();
    };

    const field = (id: string, label: string, control: React.ReactNode, className = '') => (
        <div className={className}>
            <label htmlFor={`pe-${id}`} className="block text-[12px] text-text-muted mb-1.5">{label}</label>
            {control}
        </div>
    );
    const input = 'input-field h-10 py-0';

    return (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="pe-heading" className="w-full max-w-lg rounded-2xl bg-surface border border-default shadow-lg p-7">
                <div className="flex items-center justify-between mb-6">
                    <h2 id="pe-heading" className="ds-title">{t('project.editTitle')}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <div className="grid grid-cols-3 gap-4">
                    {field('title', t('project.name'), <input id="pe-title" required autoFocus className={input} value={form.title} onChange={set('title')} />, 'col-span-2')}
                    {field('job', t('projects.job'), <input id="pe-job" required className={input} value={form.job_number} onChange={set('job_number')} />)}
                    {field('client', t('project.client'),
                        <select id="pe-client" className={input} value={form.client_id} onChange={set('client_id')}>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>, 'col-span-3')}
                    <div className="col-span-3 grid grid-cols-2 gap-4">
                        {field('pm', t('projects.col.pm'),
                            <select id="pe-pm" className={input} value={form.project_manager_id} onChange={set('project_manager_id')}>
                                <option value="">{t('projects.noPm')}</option>
                                {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                            </select>)}
                        {field('deadline', t('projects.deadline'), <input id="pe-deadline" type="date" className={input} value={form.deadline} onChange={set('deadline')} />)}
                    </div>
                    {field('status', t('projects.statusLabel'),
                        <select id="pe-status" className={input} value={form.status} onChange={set('status')}>{STATUS_OPTIONS.map(s => <option key={s} value={s}>{t(`projects.status.${s}`, s)}</option>)}</select>, 'col-span-3')}
                    {field('doc', t('project.googleDoc'), <input id="pe-doc" type="text" inputMode="url" placeholder="https://" className={input} value={form.google_doc_url} onChange={set('google_doc_url')} />, 'col-span-3')}
                </div>
                <div className="flex justify-end gap-2 mt-7">
                    <button type="button" onClick={onClose} className="btn-secondary h-10 py-0">{t('common.cancel')}</button>
                    <button type="submit" disabled={saving} className="btn-dark h-10">{t('common.save')}</button>
                </div>
            </form>
        </div>
    );
}
