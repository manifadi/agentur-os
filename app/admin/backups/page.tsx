'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../supabaseClient';
import { toast } from 'sonner';
import { ArchiveRestore, Download, Trash2 } from 'lucide-react';
import { Card, EmptyState, HEAD, Loading, OrgCell, SearchField, SectionHeader } from '../../components/SuperAdmin/AdminUI';
import ConfirmModal from '../../components/Modals/ConfirmModal';
import { useSuperAdmin, AgencyBackup } from '../../components/SuperAdmin/SuperAdminContext';

const REASON_LABEL: Record<string, string> = {
    pre_delete: 'Vor Löschung',
    manual:     'Manuell',
    pre_restore: 'Vor Wiederherstellung',
};

function fmtBytes(b: number): string {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export default function BackupsPage() {
    const router = useRouter();
    const { backups, loading } = useSuperAdmin();
    const [query, setQuery] = useState('');
    const [working, setWorking] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<AgencyBackup | null>(null);
    const [confirmRestore, setConfirmRestore] = useState<AgencyBackup | null>(null);

    const filtered = useMemo(() => backups.filter(b => {
        if (!query) return true;
        const hay = `${b.org_name} ${b.created_by_email || ''} ${b.reason}`.toLowerCase();
        return hay.includes(query.toLowerCase());
    }), [backups, query]);

    const handleDownload = async (b: AgencyBackup) => {
        setWorking(b.id);
        const { data, error } = await supabase.rpc('get_agency_backup_super_admin', { p_backup_id: b.id });
        setWorking(null);
        if (error || !data) { toast.error('Download fehlgeschlagen: ' + (error?.message || 'unbekannt')); return; }

        const stamp = new Date(b.created_at).toISOString().slice(0, 19).replace(/[T:]/g, '-');
        const safeName = b.org_name.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 40);
        const filename = `agentur-os_backup_${safeName}_${stamp}.json`;

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success('Backup heruntergeladen.');
    };

    const handleRestore = async () => {
        if (!confirmRestore) return;
        const b = confirmRestore;
        setConfirmRestore(null);
        setWorking(b.id);
        const { data, error } = await supabase.rpc('restore_agency_backup_from_db', { p_backup_id: b.id });
        setWorking(null);
        if (error) { toast.error('Wiederherstellen fehlgeschlagen: ' + error.message); return; }

        toast.success(`"${b.org_name}" wurde wiederhergestellt.`);
        const orgId = (data as any).org_id;
        if (orgId) router.push(`/admin/agencies/${orgId}`);
    };

    const handleDelete = async () => {
        if (!confirmDelete) return;
        const b = confirmDelete;
        setConfirmDelete(null);
        setWorking(b.id);
        const { error } = await supabase.rpc('delete_agency_backup_super_admin', { p_backup_id: b.id });
        setWorking(null);
        if (error) { toast.error('Löschen fehlgeschlagen: ' + error.message); return; }
        toast.success(`Backup gelöscht.`);
    };

    return (
        <>
            <SectionHeader title="Backups" action={<SearchField value={query} onChange={setQuery} placeholder="Agentur suchen" />} />
            <Card padded={false}>
                {loading ? <Loading /> : !filtered.length ? (
                    <EmptyState title={backups.length ? 'Nichts gefunden' : 'Noch keine Backups'} subtitle={backups.length ? undefined : 'Vor jedem Löschen einer Agentur entsteht automatisch eines.'} />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] text-[13px]">
                            <thead>
                                <tr className="border-b border-default">
                                    <th className={`${HEAD} !pl-7`}>Agentur</th>
                                    <th className={HEAD}>Grund</th>
                                    <th className={HEAD}>Erstellt</th>
                                    <th className={HEAD}>Inhalt</th>
                                    <th className={`${HEAD} !text-right`}>Größe</th>
                                    <th className="w-[130px]" />
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map(b => {
                                    const busy = working === b.id;
                                    return (
                                        <tr key={b.id} className="group h-14 border-b border-subtle last:border-0 hover:bg-hover">
                                            <td className="pl-7 pr-3"><OrgCell name={b.org_name} sub={b.org_still_exists ? undefined : 'Agentur gelöscht'} /></td>
                                            <td className="px-3 text-text-secondary">{REASON_LABEL[b.reason] || b.reason}</td>
                                            <td className="px-3 whitespace-nowrap tabular-nums text-text-secondary" title={b.created_by_email || undefined}>{new Date(b.created_at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                                            <td className="px-3 whitespace-nowrap text-text-muted">{b.employee_count} Personen · {b.project_count} Projekte</td>
                                            <td className="px-3 text-right whitespace-nowrap tabular-nums text-text-muted">{fmtBytes(b.size_bytes)}</td>
                                            <td className="pr-5">
                                                <div className="flex justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                    <button type="button" onClick={() => handleDownload(b)} disabled={busy} className="side-icon-btn !w-8 !h-8 disabled:opacity-40" title="Herunterladen" aria-label="Herunterladen"><Download size={15} /></button>
                                                    {!b.org_still_exists && <button type="button" onClick={() => setConfirmRestore(b)} disabled={busy} className="side-icon-btn !w-8 !h-8 disabled:opacity-40" title="Wiederherstellen" aria-label="Wiederherstellen"><ArchiveRestore size={15} /></button>}
                                                    <button type="button" onClick={() => setConfirmDelete(b)} disabled={busy} className="side-icon-btn !w-8 !h-8 disabled:opacity-40" title="Löschen" aria-label="Löschen"><Trash2 size={15} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {confirmRestore && (
                <ConfirmModal
                    isOpen={true}
                    title={`"${confirmRestore.org_name}" wiederherstellen?`}
                    message={`Aus dem Backup vom ${new Date(confirmRestore.created_at).toLocaleString('de-DE')} werden ${confirmRestore.employee_count} Mitarbeiter und ${confirmRestore.project_count} Projekte wiederhergestellt. Alle Personen melden sich danach einmal per Login-Link neu an.`}
                    onConfirm={handleRestore}
                    onCancel={() => setConfirmRestore(null)}
                    type="info"
                    confirmText="Wiederherstellen"
                />
            )}

            {confirmDelete && (
                <ConfirmModal
                    isOpen={true}
                    title="Backup löschen?"
                    message={`Das Backup von "${confirmDelete.org_name}" (${fmtBytes(confirmDelete.size_bytes)}) wird unwiderruflich entfernt.`}
                    onConfirm={handleDelete}
                    onCancel={() => setConfirmDelete(null)}
                    type="danger"
                    confirmText="Endgültig löschen"
                />
            )}
        </>
    );
}
