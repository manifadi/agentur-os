'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../supabaseClient';
import { toast } from 'sonner';
import Dialog from '../UI/Dialog';
import ViewSwitcher from '../UI/ViewSwitcher';
import { Facts, GhostButton, Notice, OrgCell, PrimaryButton, SearchField } from './AdminUI';
import { useSuperAdmin, AgencyBackup } from './SuperAdminContext';

interface PeekResult {
    org_id: string;
    org_name: string;
    org_plan: string;
    exported_at: string;
    exported_by: string;
    already_exists: boolean;
    counts: {
        employees: number;
        clients: number;
        projects: number;
        todos: number;
        allocations: number;
        time_entries: number;
        departments: number;
        positions: number;
        calendar_events: number;
    };
}

type Source = 'db' | 'file';
type Stage = 'pick' | 'preview' | 'working' | 'done';

interface RestoreAgencyDialogProps {
    onClose: () => void;
}

function fmtBytes(b: number): string {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export default function RestoreAgencyDialog({ onClose }: RestoreAgencyDialogProps) {
    const router = useRouter();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const { backups } = useSuperAdmin();

    const [stage, setStage] = useState<Stage>('pick');
    const [source, setSource] = useState<Source>('db');
    const [dragOver, setDragOver] = useState(false);
    const [query, setQuery] = useState('');

    const [chosenBackupId, setChosenBackupId] = useState<string | null>(null);
    const [backupJson, setBackupJson] = useState<any | null>(null);
    const [peek, setPeek] = useState<PeekResult | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [doneInfo, setDoneInfo] = useState<{ org_id: string; org_name: string } | null>(null);

    const restorable = useMemo(
        () => backups.filter(b => !b.org_still_exists),
        [backups],
    );
    const filtered = useMemo(
        () => restorable.filter(b => !query || b.org_name.toLowerCase().includes(query.toLowerCase())),
        [restorable, query],
    );

    // DB-Backup auswählen → direkt zu Preview
    const pickDbBackup = async (b: AgencyBackup) => {
        setChosenBackupId(b.id);
        setError(null);
        const { data, error: getErr } = await supabase.rpc('get_agency_backup_super_admin', { p_backup_id: b.id });
        if (getErr || !data) {
            setError(getErr?.message || 'Konnte Backup nicht laden.');
            return;
        }
        setBackupJson(data);
        const { data: peekData, error: peekErr } = await supabase.rpc('peek_backup_super_admin', { p_backup: data });
        if (peekErr) {
            setError(peekErr.message);
            return;
        }
        setPeek(peekData as PeekResult);
        setStage('preview');
    };

    // Datei-Upload
    const handleFile = async (file: File) => {
        setError(null);
        if (!file.name.endsWith('.json')) {
            setError('Bitte eine .json-Datei wählen.');
            return;
        }

        let parsed: any;
        try {
            const text = await file.text();
            parsed = JSON.parse(text);
        } catch {
            setError('Datei ist kein gültiges JSON.');
            return;
        }
        setBackupJson(parsed);

        const { data, error: peekErr } = await supabase.rpc('peek_backup_super_admin', { p_backup: parsed });
        if (peekErr) {
            setError(peekErr.message);
            return;
        }
        setPeek(data as PeekResult);
        setStage('preview');
    };

    const onDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) await handleFile(file);
    };

    const performRestore = async () => {
        setStage('working');

        // DB-Backup: nimm restore_agency_backup_from_db (schreibt zusätzlichen Audit-Eintrag)
        // File-Upload: restore_organization_from_backup direkt
        let result: any, err: any;
        if (source === 'db' && chosenBackupId) {
            ({ data: result, error: err } = await supabase.rpc('restore_agency_backup_from_db', { p_backup_id: chosenBackupId }));
        } else if (backupJson) {
            ({ data: result, error: err } = await supabase.rpc('restore_organization_from_backup', { p_backup: backupJson }));
        }

        if (err) {
            toast.error('Wiederherstellen fehlgeschlagen: ' + err.message);
            setStage('preview');
            return;
        }

        setDoneInfo({
            org_id: result.org_id,
            org_name: result.org_name,
        });
        setStage('done');
    };

    const goToAgency = () => {
        if (doneInfo) router.push(`/admin/agencies/${doneInfo.org_id}`);
        onClose();
    };

    const working = stage === 'working';
    const back = () => { setBackupJson(null); setPeek(null); setStage('pick'); };

    return (
        <Dialog
            title={stage === 'done' ? 'Agentur wiederhergestellt' : 'Agentur wiederherstellen'} onClose={onClose} width={620} dismissable={!working} className="space-y-5"
            onSubmit={() => { if (stage === 'preview' && peek && !peek.already_exists) performRestore(); else if (stage === 'done') goToAgency(); }}
            footer={stage === 'pick' ? undefined : stage === 'done' ? <><GhostButton onClick={onClose}>Schließen</GhostButton><PrimaryButton type="submit">Zur Agentur</PrimaryButton></> : <>
                <GhostButton onClick={back} disabled={working}>Zurück</GhostButton>
                <PrimaryButton type="submit" disabled={working || !!peek?.already_exists}>{working ? 'Wird wiederhergestellt …' : 'Wiederherstellen'}</PrimaryButton>
            </>}
        >
            {stage === 'pick' && <>
                <ViewSwitcher<Source> value={source} onChange={v => { setSource(v); setError(null); }} options={[{ value: 'db', label: 'Gespeicherte Backups' }, { value: 'file', label: 'Datei' }]} />
                {source === 'db' ? (restorable.length === 0 ? <p className="py-8 text-center text-[13px] text-text-muted">Kein Backup einer gelöschten Agentur vorhanden</p> : <>
                    <SearchField value={query} onChange={setQuery} placeholder="Agentur suchen" />
                    <div className="-mx-3 max-h-80 overflow-y-auto">
                        {filtered.map(b => (
                            <button key={b.id} type="button" onClick={() => pickDbBackup(b)} className="w-full flex items-center min-h-[56px] px-3 rounded-sm text-left hover:bg-hover">
                                <OrgCell name={b.org_name} sub={`${new Date(b.created_at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} · ${fmtBytes(b.size_bytes)}`} />
                            </button>
                        ))}
                    </div>
                </>) : (
                    <button
                        type="button" onClick={() => fileInputRef.current?.click()} onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
                        className={`w-full py-12 rounded-sm border border-dashed text-[13px] text-text-secondary transition-colors ${dragOver ? 'border-text-primary bg-hover' : 'border-border-strong hover:bg-hover'}`}
                    >
                        JSON-Datei hierher ziehen oder auswählen
                    </button>
                )}
                <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) handleFile(file); }} />
                {error && <Notice tone="danger">{error}</Notice>}
            </>}

            {(stage === 'preview' || working) && peek && <>
                <OrgCell name={peek.org_name} sub={`Gesichert am ${new Date(peek.exported_at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`} />
                {peek.already_exists && <Notice tone="danger">Diese Agentur existiert noch. Lösche sie zuerst, um das Backup einzuspielen.</Notice>}
                <Facts items={[['Personen', peek.counts.employees], ['Kunden', peek.counts.clients], ['Projekte', peek.counts.projects], ['Aufgaben', peek.counts.todos], ['Einplanungen', peek.counts.allocations], ['Zeitbuchungen', peek.counts.time_entries]]} />
                {!peek.already_exists && <p className="text-[12px] text-text-muted">Danach melden sich alle einmal per Login-Link neu an und verbinden ihre Kalender neu.</p>}
            </>}

            {stage === 'done' && doneInfo && <p className="text-[14px] text-text-secondary">{doneInfo.org_name} ist wieder verfügbar.</p>}
        </Dialog>
    );
}
