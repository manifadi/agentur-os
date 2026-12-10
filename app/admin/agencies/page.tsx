'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Card, EmptyState, HEAD, Loading, OrgCell, SearchField, SecondaryButton, SectionHeader, StatusBadge, planLabel,
} from '../../components/SuperAdmin/AdminUI';
import RestoreAgencyDialog from '../../components/SuperAdmin/RestoreAgencyDialog';
import { useSuperAdmin } from '../../components/SuperAdmin/SuperAdminContext';

export default function AgenciesListPage() {
    const router = useRouter();
    const { orgs, loading } = useSuperAdmin();
    const [query, setQuery] = useState('');
    const [planFilter, setPlanFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [showRestore, setShowRestore] = useState(false);

    const filtered = useMemo(() => {
        return orgs.filter(o => {
            if (query && !`${o.name} ${o.slug || ''} ${o.industry || ''}`.toLowerCase().includes(query.toLowerCase()))
                return false;
            if (planFilter !== 'all' && o.plan !== planFilter) return false;
            if (statusFilter !== 'all' && o.status !== statusFilter) return false;
            return true;
        });
    }, [orgs, query, planFilter, statusFilter]);

    return (
        <>
            <SectionHeader title="Agenturen" action={<>
                <SecondaryButton onClick={() => setShowRestore(true)}>Aus Backup wiederherstellen</SecondaryButton>
                <Link href="/admin/agencies/new" className="btn-dark">Agentur anlegen</Link>
            </>} />
            {showRestore && <RestoreAgencyDialog onClose={() => setShowRestore(false)} />}

            <div className="flex flex-wrap gap-3 mb-5">
                <SearchField value={query} onChange={setQuery} placeholder="Agentur suchen" />
                <select aria-label="Plan" value={planFilter} onChange={e => setPlanFilter(e.target.value)} className="input-field !w-auto">
                    <option value="all">Alle Pläne</option>
                    {['trial', 'pro', 'agency', 'internal'].map(p => <option key={p} value={p}>{planLabel(p)}</option>)}
                </select>
                <select aria-label="Status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="input-field !w-auto">
                    <option value="all">Alle Status</option>
                    <option value="active">Aktiv</option>
                    <option value="read_only">Nur lesen</option>
                    <option value="suspended">Gesperrt</option>
                </select>
            </div>

            <Card padded={false}>
                {loading ? <Loading /> : !filtered.length ? (
                    <EmptyState title={orgs.length ? 'Nichts gefunden' : 'Noch keine Agentur angelegt'} />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-[13px]">
                            <thead>
                                <tr className="border-b border-default">
                                    <th className={`${HEAD} !pl-7`}>Agentur</th>
                                    <th className={HEAD}>Plan</th>
                                    <th className={HEAD}>Status</th>
                                    <th className={`${HEAD} !text-right`}>Personen</th>
                                    <th className={`${HEAD} !text-right`}>Projekte</th>
                                    <th className={`${HEAD} !text-right !pr-7`}>Angelegt</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map(o => (
                                    <tr key={o.id} className="ds-table-row h-14" onClick={() => router.push(`/admin/agencies/${o.id}`)}>
                                        <td className="pl-7 pr-3"><Link href={`/admin/agencies/${o.id}`} onClick={e => e.stopPropagation()}><OrgCell name={o.name} sub={o.industry} /></Link></td>
                                        <td className="px-3 text-text-secondary">{planLabel(o.plan)}</td>
                                        <td className="px-3"><StatusBadge status={o.status} /></td>
                                        <td className="px-3 text-right tabular-nums text-text-primary">{o.employee_count}{o.max_employees != null && <span className="text-text-muted"> / {o.max_employees}</span>}</td>
                                        <td className="px-3 text-right tabular-nums text-text-primary">{o.project_count}{o.max_projects != null && <span className="text-text-muted"> / {o.max_projects}</span>}</td>
                                        <td className="pl-3 pr-7 text-right tabular-nums text-text-muted">{o.created_at ? new Date(o.created_at).toLocaleDateString('de-DE') : '–'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </>
    );
}
