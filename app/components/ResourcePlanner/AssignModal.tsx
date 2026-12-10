'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Employee, Project } from '../../types';
import ClientLogo from '../UI/ClientLogo';
import SearchableSelect from '../UI/SearchableSelect';
import UserAvatar from '../UI/UserAvatar';

// Wird nur bei Bedarf gemountet, startet also immer mit frischem Zustand.
export default function AssignModal({ people, projects, employeeId, onAssign, onClose }: {
    people: Employee[];
    projects: Project[];
    employeeId: string;
    onAssign: (employeeId: string, projectId: string) => Promise<boolean>;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const [person, setPerson] = useState(employeeId);
    const [project, setProject] = useState('');
    const [busy, setBusy] = useState(false);

    // Am Fenster statt am Dialog, weil beim Öffnen noch kein Feld fokussiert ist.
    // defaultPrevented: Escape hat dann schon die Auswahlliste geschlossen.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const peopleOptions = useMemo(() => people.map(p => ({
        value: p.id, label: p.name, sublabel: p.job_title, searchText: `${p.name} ${p.job_title ?? ''}`.toLowerCase(),
        leading: <UserAvatar src={p.avatar_url} name={p.name} initials={p.initials} size="xs" />,
    })), [people]);
    const projectOptions = useMemo(() => projects.map(p => ({
        value: p.id, label: p.title, sublabel: [p.job_number, p.clients?.name].filter(Boolean).join(' · '),
        searchText: `${p.title} ${p.job_number ?? ''} ${p.clients?.name ?? ''}`.toLowerCase(),
        leading: <ClientLogo src={p.clients?.logo_url} name={p.clients?.name} size={22} />,
    })), [projects]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        const ok = await onAssign(person, project);
        setBusy(false);
        if (ok) onClose();
    };

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40"
            onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
        >
            <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="assign-title" className="w-full max-w-md rounded-2xl p-7 bg-surface border border-default shadow-lg">
                <div className="flex items-center justify-between mb-6">
                    <h2 id="assign-title" className="ds-title">{t('resources.assign')}</h2>
                    <button type="button" onClick={onClose} className="side-icon-btn" aria-label={t('common.close')}><X size={17} /></button>
                </div>
                <div className="space-y-5">
                    <div>
                        <div className="text-[12px] font-medium mb-1.5 text-text-secondary">{t('resources.choosePerson')}</div>
                        <SearchableSelect value={person} onChange={setPerson} options={peopleOptions} placeholder={t('resources.person')} />
                    </div>
                    <div>
                        <div className="text-[12px] font-medium mb-1.5 text-text-secondary">{t('resources.chooseProject')}</div>
                        <SearchableSelect value={project} onChange={setProject} options={projectOptions} placeholder={t('resources.searchProject')} emptyText={t('resources.noProject')} />
                        <Link href="/uebersicht?action=create" className="inline-block mt-2 text-[12px] text-text-muted hover:text-text-primary">{t('resources.newProject')}</Link>
                    </div>
                </div>
                <div className="flex justify-end gap-2 mt-8">
                    <button type="button" onClick={onClose} className="btn-ghost px-4">{t('common.cancel')}</button>
                    <button type="submit" disabled={busy || !person || !project} className="btn-dark h-10">{t('resources.assign')}</button>
                </div>
            </form>
        </div>
    );
}
