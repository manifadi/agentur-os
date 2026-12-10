'use client';

import React, { useMemo, useState } from 'react';
import { Card, EmptyState, HEAD, Loading, SearchField, SectionHeader } from '../../components/SuperAdmin/AdminUI';
import { actionLabel } from '../../components/SuperAdmin/auditLabels';
import { useSuperAdmin } from '../../components/SuperAdmin/SuperAdminContext';

export default function AuditLogPage() {
    const { audit, loading } = useSuperAdmin();
    const [query, setQuery] = useState('');
    const [actionFilter, setActionFilter] = useState<string>('all');

    const uniqueActions = useMemo(() => Array.from(new Set(audit.map(e => e.action))), [audit]);

    const filtered = useMemo(() => audit.filter(e => {
        if (actionFilter !== 'all' && e.action !== actionFilter) return false;
        if (query) {
            const hay = `${e.actor_email || ''} ${e.action} ${actionLabel(e.action)} ${e.target_id || ''} ${JSON.stringify(e.payload || {})}`.toLowerCase();
            if (!hay.includes(query.toLowerCase())) return false;
        }
        return true;
    }), [audit, query, actionFilter]);

    return (
        <>
            <SectionHeader title="Protokoll" />
            <div className="flex flex-wrap gap-3 mb-5">
                <SearchField value={query} onChange={setQuery} placeholder="Person, Aktion oder Ziel suchen" />
                <select aria-label="Aktion" value={actionFilter} onChange={e => setActionFilter(e.target.value)} className="input-field !w-auto">
                    <option value="all">Alle Aktionen</option>
                    {uniqueActions.map(a => <option key={a} value={a}>{actionLabel(a)}</option>)}
                </select>
            </div>
            <Card padded={false}>
                {loading ? <Loading /> : !filtered.length ? <EmptyState title="Keine Einträge" /> : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] text-[13px]">
                            <thead>
                                <tr className="border-b border-default">
                                    <th className={`${HEAD} !pl-7`}>Aktion</th>
                                    <th className={HEAD}>Person</th>
                                    <th className={HEAD}>Ziel</th>
                                    <th className={HEAD}>Details</th>
                                    <th className={`${HEAD} !text-right !pr-7`}>Zeit</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map(e => {
                                    const details = e.payload && Object.keys(e.payload).length > 0 ? JSON.stringify(e.payload) : '';
                                    return (
                                        <tr key={e.id} className="h-14 border-b border-subtle last:border-0">
                                            <td className="pl-7 pr-3 whitespace-nowrap text-[14px] font-medium text-text-primary">{actionLabel(e.action)}</td>
                                            <td className="px-3 text-text-secondary">{e.actor_email || '–'}</td>
                                            <td className="px-3 whitespace-nowrap text-text-muted">{e.target_type ? `${e.target_type} ${(e.target_id || '').slice(0, 8)}` : '–'}</td>
                                            <td className="px-3 max-w-[280px] truncate text-text-muted" title={details}>{details || '–'}</td>
                                            <td className="pl-3 pr-7 text-right whitespace-nowrap tabular-nums text-text-muted">{new Date(e.created_at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </>
    );
}
