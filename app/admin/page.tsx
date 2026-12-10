'use client';

import React from 'react';
import Link from 'next/link';
import { Card, Loading, OrgCell, SectionHeader, StatusBadge, planLabel } from '../components/SuperAdmin/AdminUI';
import { FEEDBACK_CATEGORY_LABEL } from '../types';
import { useSuperAdmin } from '../components/SuperAdmin/SuperAdminContext';
import { actionLabel } from '../components/SuperAdmin/auditLabels';

const WEEK = 7 * 24 * 60 * 60 * 1000;

export default function AdminOverviewPage() {
    const { orgs, audit, requests, feedback, loading } = useSuperAdmin();
    const open = feedback.filter(f => f.status === 'new');
    const employees = orgs.reduce((sum, o) => sum + (Number(o.employee_count) || 0), 0);
    const trials = orgs.filter(o => o.plan === 'trial' && o.trial_ends_at && new Date(o.trial_ends_at).getTime() < Date.now() + WEEK).length;
    const suspended = orgs.filter(o => o.status === 'suspended').length;

    const figures: [string, number][] = [['Agenturen', orgs.length], ['Mitarbeitende', employees], ['Trial endet in 7 Tagen', trials], ['Gesperrt', suspended]];

    return (
        <>
            <SectionHeader title="Übersicht" action={<Link href="/admin/agencies/new" className="btn-dark">Agentur anlegen</Link>} />
            {loading ? <Loading /> : (
                <>
                    <Card padded={false} className="grid grid-cols-2 lg:grid-cols-4 mb-6">
                        {figures.map(([label, value]) => (
                            <div key={label} className="px-7 py-6">
                                <div className="text-[12px] text-text-muted">{label}</div>
                                <div className="mt-1 text-[26px] font-semibold tabular-nums text-text-primary">{value}</div>
                            </div>
                        ))}
                    </Card>
                    <div className="grid lg:grid-cols-2 gap-6 items-start">
                        <ListCard title="Agenturen" href="/admin/agencies" empty={!orgs.length && 'Noch keine Agentur angelegt'}>
                            {orgs.slice(0, 6).map(o => (
                                <Line key={o.id} href={`/admin/agencies/${o.id}`}>
                                    <span className="flex-1 min-w-0"><OrgCell name={o.name} sub={planLabel(o.plan)} /></span>
                                    <StatusBadge status={o.status} />
                                </Line>
                            ))}
                        </ListCard>
                        <ListCard title="Offene Anfragen" href="/admin/requests" empty={!requests.length && 'Keine offenen Anfragen'}>
                            {requests.slice(0, 5).map(r => <Line key={r.id} href="/admin/requests"><Text title={r.name} sub={[r.company_name, r.email].filter(Boolean).join(' · ')} /></Line>)}
                        </ListCard>
                        <ListCard title="Neues Feedback" href="/admin/reports" empty={!open.length && 'Kein neues Feedback'}>
                            {open.slice(0, 5).map(r => (
                                <Line key={r.id} href="/admin/reports?status=new">
                                    <Text title={r.title || r.message} sub={`${r.org_name || 'Unbekannt'} · ${new Date(r.created_at).toLocaleDateString('de-DE')}`} />
                                    <span className="badge badge-default">{FEEDBACK_CATEGORY_LABEL[r.category]}</span>
                                </Line>
                            ))}
                        </ListCard>
                        <ListCard title="Letzte Aktivität" href="/admin/audit" empty={!audit.length && 'Noch keine Einträge'}>
                            {audit.slice(0, 6).map(a => <Line key={a.id}><Text title={actionLabel(a.action)} sub={`${a.actor_email || 'System'} · ${new Date(a.created_at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`} /></Line>)}
                        </ListCard>
                    </div>
                </>
            )}
        </>
    );
}

function ListCard({ title, href, empty, children }: { title: string; href: string; empty: string | false; children: React.ReactNode }) {
    return (
        <Card>
            <div className="flex items-center justify-between mb-3">
                <h2 className="ds-title">{title}</h2>
                <Link href={href} className="text-[13px] text-text-muted hover:text-text-primary">Alle ansehen</Link>
            </div>
            {empty ? <p className="py-4 text-[13px] text-text-muted">{empty}</p> : <div className="-mx-3">{children}</div>}
        </Card>
    );
}

function Line({ href, children }: { href?: string; children: React.ReactNode }) {
    const cls = 'flex items-center gap-4 min-h-[56px] px-3 py-2 rounded-sm';
    return href ? <Link href={href} className={`${cls} hover:bg-hover`}>{children}</Link> : <div className={cls}>{children}</div>;
}

function Text({ title, sub }: { title: string; sub: string }) {
    return (
        <span className="flex-1 min-w-0">
            <span className="block truncate text-[14px] font-medium text-text-primary">{title}</span>
            <span className="block truncate text-[12px] text-text-muted">{sub}</span>
        </span>
    );
}
