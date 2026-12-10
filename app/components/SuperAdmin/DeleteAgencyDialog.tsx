'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../supabaseClient';
import { Organization } from '../../types';
import { toast } from 'sonner';
import Dialog from '../UI/Dialog';
import { DangerButton, Facts, Field, GhostButton, PrimaryButton } from './AdminUI';

interface UsageSnapshot {
    employee_count: number;
    project_count: number;
    client_count: number;
    allocation_count: number;
    time_entries_total: number;
}

interface DeleteAgencyDialogProps {
    org: Organization;
    onClose: () => void;
    onDeleted: () => void;
}

type Stage = 'confirm-1' | 'confirm-2' | 'working' | 'done';

export default function DeleteAgencyDialog({ org, onClose, onDeleted }: DeleteAgencyDialogProps) {
    const [stage, setStage] = useState<Stage>('confirm-1');
    const [usage, setUsage] = useState<UsageSnapshot | null>(null);
    const [typedName, setTypedName] = useState('');

    useEffect(() => {
        if (stage !== 'confirm-1') return;
        supabase.rpc('get_org_usage_super_admin', { p_org_id: org.id }).then(({ data }) => {
            if (data && data.length > 0) {
                const u = data[0];
                setUsage({
                    employee_count:     Number(u.employee_count)      || 0,
                    project_count:      Number(u.project_count)       || 0,
                    client_count:       Number(u.client_count)        || 0,
                    allocation_count:   Number(u.allocation_count)    || 0,
                    time_entries_total: Number(u.time_entries_total)  || 0,
                });
            }
        });
    }, [org.id, stage]);

    const typedMatches = typedName.trim().toLowerCase() === org.name.trim().toLowerCase();

    const performDelete = async () => {
        setStage('working');

        const { error } = await supabase.rpc('delete_organization_super_admin', { p_org_id: org.id });
        if (error) {
            toast.error('Löschen fehlgeschlagen: ' + error.message);
            setStage('confirm-2');
            return;
        }

        setStage('done');
    };

    if (stage === 'done') {
        const finish = () => { onDeleted(); onClose(); };
        return (
            <Dialog title="Agentur gelöscht" onClose={finish} onSubmit={finish} footer={<><Link href="/admin/backups" onClick={onClose} className="btn-ghost px-4">Backups ansehen</Link><PrimaryButton type="submit">Schließen</PrimaryButton></>}>
                <p className="text-[14px] text-text-secondary">{org.name} wurde entfernt. Das Backup ist gespeichert.</p>
            </Dialog>
        );
    }

    if (stage === 'confirm-1') {
        return (
            <Dialog
                title={`${org.name} löschen?`} onClose={onClose}
                footer={<><GhostButton onClick={onClose}>Abbrechen</GhostButton><DangerButton onClick={() => setStage('confirm-2')}>Weiter</DangerButton></>}
            >
                <p className="mb-4 text-[14px] text-text-secondary">Alle Daten werden gelöscht, niemand kann sich mehr anmelden. Vorher entsteht ein Backup, aus dem du die Agentur wiederherstellen kannst.</p>
                {usage && <Facts items={[['Personen', usage.employee_count], ['Projekte', usage.project_count], ['Kunden', usage.client_count], ['Einplanungen', usage.allocation_count], ['Zeitbuchungen', usage.time_entries_total]]} />}
            </Dialog>
        );
    }

    const working = stage === 'working';
    return (
        <Dialog
            title="Löschen bestätigen" onClose={onClose} dismissable={!working} onSubmit={() => { if (typedMatches && !working) performDelete(); }}
            footer={<><GhostButton onClick={() => setStage('confirm-1')} disabled={working}>Zurück</GhostButton><DangerButton type="submit" disabled={!typedMatches || working}>{working ? 'Wird gelöscht …' : 'Endgültig löschen'}</DangerButton></>}
        >
            <Field label={`Gib zur Bestätigung „${org.name}“ ein`}><input autoFocus className="input-field" disabled={working} value={typedName} onChange={e => setTypedName(e.target.value)} /></Field>
        </Dialog>
    );
}
