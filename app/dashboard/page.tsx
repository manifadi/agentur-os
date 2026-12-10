'use client';

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import UserDashboard from '../components/Dashboard/UserDashboard';
import ClientModal from '../components/Modals/ClientModal';
import CreateProjectModal from '../components/Modals/CreateProjectModal';
import { useApp } from '../context/AppContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { supabase } from '../supabaseClient';

export default function DashboardPage() {
    const { t } = useTranslation();
    usePageTitle(t('nav.dashboard'));
    const { employees, projects, clients, members, fetchData, setClients, currentUser } = useApp();
    const [createProjectOpen, setCreateProjectOpen] = useState(false);
    const [createClientOpen, setCreateClientOpen] = useState(false);
    const joinedProjectIds = useMemo(
        () => members.filter((m: any) => m.employee_id === currentUser?.id).map((m: any) => m.project_id),
        [members, currentUser?.id]);

    const join = (projectId: string) => supabase.from('project_members').insert([{
        project_id: projectId, employee_id: currentUser!.id, organization_id: currentUser!.organization_id, role: 'member',
    }]);

    const createProject = async (d: { title: string; jobNr: string; clientId: string; pmId: string; deadline?: string }) => {
        if (!currentUser) return;
        const { data, error } = await supabase.from('projects').insert([{
            title: d.title, job_number: d.jobNr, client_id: d.clientId, project_manager_id: d.pmId || null,
            status: 'Bearbeitung', deadline: d.deadline || null, organization_id: currentUser.organization_id,
        }]).select().single();
        if (error) { toast.error(t('projects.createError')); return; }
        await join(data.id);
        fetchData();
        setCreateProjectOpen(false);
        toast.success(t('projects.created', { title: d.title }));
    };

    const createClient = async (client: any) => {
        const { data, error } = await supabase.from('clients').insert([{ ...client, organization_id: currentUser?.organization_id }]).select();
        if (error) throw error; // Der Dialog meldet den Fehler und bleibt offen
        setClients([...clients.filter(c => c.id !== data[0].id), data[0]].sort((a, b) => a.name.localeCompare(b.name)));
        setCreateClientOpen(false);
    };

    return (
        <>
            <UserDashboard onCreateProject={() => setCreateProjectOpen(true)} onCreateClient={() => setCreateClientOpen(true)} />
            <ClientModal isOpen={createClientOpen} client={null} onClose={() => setCreateClientOpen(false)} onSave={createClient} />
            <CreateProjectModal
                isOpen={createProjectOpen} clients={clients} employees={employees} projects={projects}
                joinedProjectIds={joinedProjectIds} currentUserId={currentUser?.id || ''}
                onClose={() => setCreateProjectOpen(false)} onCreate={createProject}
                onJoin={async id => { const { error } = await join(id); if (error) toast.error(t('projects.joinError')); else fetchData(); }}
            />
        </>
    );
}
