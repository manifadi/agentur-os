'use client';

import React, { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { RegistrationRequest, Organization } from '../../types';
import { toast } from 'sonner';
import ConfirmModal from '../../components/Modals/ConfirmModal';
import { Card, EmptyState, GhostButton, Loading, PrimaryButton, SectionHeader } from '../../components/SuperAdmin/AdminUI';
import { useSuperAdmin } from '../../components/SuperAdmin/SuperAdminContext';

export default function RequestsPage() {
    const { requests, orgs, loading } = useSuperAdmin();

    return (
        <>
            <SectionHeader title="Anfragen" />
            <Card padded={false}>
                {loading ? <Loading /> : !requests.length ? <EmptyState title="Keine offenen Anfragen" /> : requests.map(req => <RequestRow key={req.id} request={req} organizations={orgs as unknown as Organization[]} />)}
            </Card>
        </>
    );
}

function RequestRow({ request, organizations }: { request: RegistrationRequest; organizations: Organization[] }) {
    const [selectedOrgId, setSelectedOrgId] = useState(request.organization_id || '');
    const [loading, setLoading] = useState(false);
    const [confirmReject, setConfirmReject] = useState(false);

    const sortedOrgs = [...organizations].sort((a, b) => a.name.localeCompare(b.name));

    const handleOrgChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newId = e.target.value;
        const previous = selectedOrgId;
        setSelectedOrgId(newId);
        const { error } = await supabase.from('registration_requests').update({ organization_id: newId || null }).eq('id', request.id);
        if (error) { setSelectedOrgId(previous); toast.error('Fehler: ' + error.message); }
    };

    const handleApprove = async () => {
        if (!selectedOrgId) {
            toast.warning('Bitte zuerst eine Agentur zuweisen.');
            return;
        }
        setLoading(true);

        const initials = request.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

        const { error } = await supabase.rpc('approve_registration_request', {
            request_id:     request.id,
            target_org_id:  selectedOrgId,
            emp_name:       request.name,
            emp_email:      request.email,
            emp_initials:   initials,
        });

        setLoading(false);
        if (error) toast.error('Fehler: ' + error.message);
        else toast.success(`${request.name} bestätigt.`);
    };

    const handleReject = async () => {
        setConfirmReject(false);
        const { error } = await supabase.rpc('delete_registration_request_super_admin', {
            p_request_id: request.id,
        });
        if (error) toast.error('Fehler: ' + error.message);
        else toast.success(`Anfrage von ${request.name} abgelehnt.`);
    };

    return (
        <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-7 py-4 border-b border-subtle last:border-0">
                <div className="flex-1 min-w-[220px]">
                    <div className="text-[14px] font-medium text-text-primary">{request.name}</div>
                    <div className="text-[12px] text-text-muted">{[request.company_name, request.email, new Date(request.created_at).toLocaleDateString('de-DE')].filter(Boolean).join(' · ')}</div>
                </div>
                <select value={selectedOrgId} onChange={handleOrgChange} aria-label="Agentur" className="input-field !w-[220px]">
                    <option value="">Agentur wählen</option>
                    {sortedOrgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <div className="flex gap-2">
                    <GhostButton onClick={() => setConfirmReject(true)} disabled={loading}>Ablehnen</GhostButton>
                    <PrimaryButton onClick={handleApprove} disabled={loading || !selectedOrgId}>Bestätigen</PrimaryButton>
                </div>
            </div>

            {confirmReject && (
                <ConfirmModal
                    isOpen={true}
                    title="Anfrage ablehnen?"
                    message={`Die Anfrage von ${request.name} (${request.email}) wird gelöscht.`}
                    onConfirm={handleReject}
                    onCancel={() => setConfirmReject(false)}
                    type="danger"
                    confirmText="Ablehnen"
                />
            )}
        </>
    );
}
