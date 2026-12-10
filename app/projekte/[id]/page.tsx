'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import ConfirmModal from '../../components/Modals/ConfirmModal';
import { Project } from '../../types';
import { toast } from 'sonner';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';

function Loading() {
    const { t } = useTranslation();
    return <div className="flex items-center justify-center py-32 text-[13px] text-text-muted">{t('common.loading')}</div>;
}

// Detailansicht zieht @react-pdf/renderer → erst beim Öffnen laden.
const ProjectDetail = dynamic(() => import('../../components/Projects/ProjectDetail'), { ssr: false, loading: Loading });

export default function ProjektDetailPage() {
    const { t } = useTranslation();
    const params = useParams();
    const id = (Array.isArray(params?.id) ? params?.id[0] : params?.id) as string;
    const router = useRouter();
    const { projects, employees, members, currentUser, setProjects, fetchData, loading, previousModule } = useApp();

    const project = projects.find(p => p.id === id) || null;
    usePageTitle(project ? project.title : t('projects.title'));

    const [confirmDelete, setConfirmDelete] = useState(false);

    const goBack = () => router.push(previousModule.path);

    const isMember = !!currentUser && !!project && (
        project.project_manager_id === currentUser.id
        || (members?.some((m: any) => m.project_id === project.id && m.employee_id === currentUser.id) ?? false)
    );

    // ── Handlers ──────────────────────────────────────────────
    // Liefert true/false zurück, damit Aufrufer den Ausgang auswerten können
    // (z.B. die Beauftragungs-Abfrage im Rechnungs-Tab). Bestehende Aufrufer
    // ignorieren den Rückgabewert unverändert.
    const handleUpdateProject = async (pid: string, updates: Partial<Project>): Promise<boolean> => {
        const { data, error } = await supabase.from('projects').update(updates).eq('id', pid).select();
        if (error) { toast.error(t('project.saveError')); return false; }
        if (data) {
            await fetchData();
            // Status- und Beauftragungs-Updates haben ihren eigenen Toast
            const ownToast =
                ('status' in updates && Object.keys(updates).length === 1) ||
                'is_commissioned' in updates;
            if (!ownToast) toast.success(t('common.saved'));
        }
        return true;
    };

    const handleDeleteProject = () => setConfirmDelete(true);

    const doDelete = async () => {
        if (!project) return;
        const { error } = await supabase.from('projects').delete().eq('id', project.id);
        if (error) { toast.error(t('project.deleteError')); return; }
        setProjects(projects.filter(p => p.id !== project.id));
        setConfirmDelete(false);
        toast.success(t('project.deleted'));
        router.push(previousModule.path);
    };

    const handleJoin = async () => {
        if (!currentUser || !project) return;
        const { error } = await supabase.from('project_members').insert([{
            project_id: project.id,
            employee_id: currentUser.id,
            organization_id: currentUser.organization_id,
            role: 'member',
        }]);
        if (error) { toast.error(t('project.joinError')); return; }
        await fetchData();
    };

    // ── States ────────────────────────────────────────────────
    // Noch am Laden (Projekte noch nicht da)
    if (loading && projects.length === 0) {
        return <Loading />;
    }

    // Projekt nicht gefunden
    if (!project) {
        return (
            <div className="page">
                <button type="button" onClick={goBack} className="inline-flex items-center gap-1 text-[13px] text-text-muted hover:text-text-primary transition-colors"><ChevronLeft size={14} /> {t(previousModule.label)}</button>
                <div className="empty-state">
                    <h1 className="empty-state-title">{t('project.notFound')}</h1>
                    <p className="empty-state-subtitle">{t('project.notFoundText')}</p>
                </div>
            </div>
        );
    }

    // Kein Mitglied → Beitritts-Abfrage (gilt für alle Einstiegspunkte/Deep-Links)
    if (!isMember) {
        return (
            <div className="page">
                <button type="button" onClick={goBack} className="inline-flex items-center gap-1 text-[13px] text-text-muted hover:text-text-primary transition-colors"><ChevronLeft size={14} /> {t(previousModule.label)}</button>
                <ConfirmModal
                    isOpen={true}
                    title={t('project.joinTitle')}
                    message={t('project.joinText', { title: project.title })}
                    onConfirm={handleJoin}
                    onCancel={goBack}
                    confirmText={t('project.join')}
                    type="info"
                />
            </div>
        );
    }

    return (
        <div className="page">
            <ProjectDetail
                key={project.id}
                project={project}
                employees={employees}
                currentEmployee={currentUser}
                onClose={goBack}
                backLabel={t(previousModule.label)}
                onUpdateProject={handleUpdateProject}
                onDeleteProject={handleDeleteProject}
            />

            <ConfirmModal
                isOpen={confirmDelete}
                title={t('project.deleteAsk')}
                message={t('project.deleteAskText', { title: project.title })}
                onConfirm={doDelete}
                onCancel={() => setConfirmDelete(false)}
                type="danger"
                confirmText={t('common.delete')}
            />
        </div>
    );
}
