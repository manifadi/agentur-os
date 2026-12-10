'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../supabaseClient';
import { Organization, Employee, OrganizationFeature, FEATURE_CATALOG, OrganizationPlan, OrganizationStatus } from '../../../types';
import { toast } from 'sonner';
import { Mail, Trash2 } from 'lucide-react';
import UserAvatar from '../../../components/UI/UserAvatar';
import ViewSwitcher from '../../../components/UI/ViewSwitcher';
import { Row, Switch } from '../../../components/Profile/settingsUi';
import InviteEmployeeModal from '../../../components/SuperAdmin/InviteEmployeeModal';
import ConfirmModal from '../../../components/Modals/ConfirmModal';
import DeleteAgencyDialog from '../../../components/SuperAdmin/DeleteAgencyDialog';
import {
    Card, DangerButton, Facts, Field, HEAD, Loading, PrimaryButton, SecondaryButton, StatusBadge,
} from '../../../components/SuperAdmin/AdminUI';

type Tab = 'overview' | 'employees' | 'features' | 'usage' | 'danger';

const VALID_TABS: Tab[] = ['overview', 'employees', 'features', 'usage', 'danger'];

export default function AgencyDetailPage() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const id = params?.id as string;

    const [org, setOrg] = useState<Organization | null>(null);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [features, setFeatures] = useState<OrganizationFeature[]>([]);
    const [usage, setUsage] = useState<{ projects: number; clients: number; allocations: number; time_entries_week: number } | null>(null);
    const [loading, setLoading] = useState(true);

    // Aktiver Tab lebt in der URL (?tab=…) → bleibt bei Reload erhalten und ist teilbar
    const tabParam = searchParams.get('tab');
    const tab: Tab = tabParam && VALID_TABS.includes(tabParam as Tab) ? (tabParam as Tab) : 'overview';
    const setTab = (t: Tab) => router.replace(`/admin/agencies/${id}?tab=${t}`, { scroll: false });

    const reload = async () => {
        const [orgRes, empRes, featRes, usageRes] = await Promise.all([
            supabase.rpc('get_organization_super_admin', { p_org_id: id }),
            supabase.rpc('get_all_employees_super_admin'),
            supabase.from('organization_features').select('*').eq('organization_id', id),
            supabase.rpc('get_org_usage_super_admin', { p_org_id: id }),
        ]);

        if (orgRes.data && orgRes.data.length > 0) setOrg(orgRes.data[0] as Organization);
        if (empRes.data) setEmployees((empRes.data as Employee[]).filter(e => e.organization_id === id));
        if (featRes.data) setFeatures(featRes.data as OrganizationFeature[]);
        if (usageRes.data && usageRes.data.length > 0) {
            const u = usageRes.data[0];
            setUsage({
                projects:          Number(u.project_count)      || 0,
                clients:           Number(u.client_count)       || 0,
                allocations:       Number(u.allocation_count)   || 0,
                time_entries_week: Number(u.time_entries_week)  || 0,
            });
        }
        setLoading(false);
    };

    useEffect(() => { if (id) reload(); }, [id]);

    if (loading) return <Loading />;
    if (!org) return <p className="py-16 text-center text-[13px] text-text-muted">Agentur nicht gefunden</p>;

    const tabs: [Tab, string][] = [['overview', 'Stammdaten'], ['employees', 'Personen'], ['features', 'Funktionen'], ['usage', 'Nutzung'], ['danger', 'Verwaltung']];

    return (
        <>
            <Link href="/admin/agencies" className="text-[13px] text-text-muted hover:text-text-primary">Agenturen</Link>
            <div className="flex items-center gap-3 mt-1 mb-4">
                <h1 className="ds-display">{org.name}</h1>
                <StatusBadge status={org.status} />
            </div>
            <div role="tablist" className="flex gap-7 overflow-x-auto overflow-y-hidden border-b border-default mb-6">
                {tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`tab-line ${tab === key ? 'active' : ''}`}>{label}</button>)}
            </div>

            {tab === 'overview'  && <OverviewTab org={org} onSaved={reload} />}
            {tab === 'employees' && <EmployeesTab org={org} employees={employees} onChange={reload} />}
            {tab === 'features'  && <FeaturesTab orgId={org.id} features={features} onChange={reload} />}
            {tab === 'usage'     && <UsageTab employees={employees.length} usage={usage} />}
            {tab === 'danger'    && <DangerTab org={org} onChanged={reload} onDeleted={() => router.push('/admin/agencies')} />}
        </>
    );
}

// ─────────────────────────────────────────────────────────────
// Tab: Übersicht
// ─────────────────────────────────────────────────────────────

function OverviewTab({ org, onSaved }: { org: Organization; onSaved: () => void }) {
    const [name, setName]         = useState(org.name);
    const [slug, setSlug]         = useState(org.slug || '');
    const [industry, setIndustry] = useState(org.industry || '');
    const [plan, setPlan]         = useState<OrganizationPlan>(org.plan);
    const [maxEmp, setMaxEmp]     = useState(org.max_employees?.toString() || '');
    const [maxProj, setMaxProj]   = useState(org.max_projects?.toString() || '');
    const [notes, setNotes]       = useState(org.notes || '');
    const [trialEnds, setTrialEnds] = useState(org.trial_ends_at?.slice(0, 10) || '');
    const [saving, setSaving] = useState(false);

    const dirty =
        name !== org.name ||
        slug !== (org.slug || '') ||
        industry !== (org.industry || '') ||
        plan !== org.plan ||
        maxEmp !== (org.max_employees?.toString() || '') ||
        maxProj !== (org.max_projects?.toString() || '') ||
        notes !== (org.notes || '') ||
        trialEnds !== (org.trial_ends_at?.slice(0, 10) || '');

    const save = async () => {
        setSaving(true);
        const { error } = await supabase.rpc('update_organization_super_admin', {
            p_org_id:        org.id,
            p_name:          name,
            p_slug:          slug || null,
            p_industry:      industry || null,
            p_plan:          plan,
            p_max_employees: maxEmp === '' ? null : parseInt(maxEmp, 10),
            p_max_projects:  maxProj === '' ? null : parseInt(maxProj, 10),
            p_notes:         notes || null,
            p_trial_ends_at: trialEnds ? new Date(trialEnds).toISOString() : null,
        });
        setSaving(false);
        if (error) { toast.error('Fehler: ' + error.message); return; }
        toast.success('Stammdaten gespeichert.');
        onSaved();
    };

    return (
        <Card className="max-w-[860px] space-y-5">
            <div className="grid grid-cols-2 gap-5">
                <Field label="Name"><input className="input-field" value={name} onChange={e => setName(e.target.value)} /></Field>
                <Field label="Kürzel"><input className="input-field" value={slug} onChange={e => setSlug(e.target.value)} /></Field>
                <Field label="Branche"><input className="input-field" value={industry} onChange={e => setIndustry(e.target.value)} /></Field>
                <Field label="Plan">
                    <select className="input-field" value={plan} onChange={e => setPlan(e.target.value as OrganizationPlan)}>
                        <option value="trial">Trial</option>
                        <option value="pro">Pro</option>
                        <option value="agency">Agency</option>
                        <option value="internal">Intern</option>
                    </select>
                </Field>
                <Field label="Max. Personen"><input type="number" min={1} placeholder="unbegrenzt" className="input-field" value={maxEmp} onChange={e => setMaxEmp(e.target.value)} /></Field>
                <Field label="Max. Projekte"><input type="number" min={1} placeholder="unbegrenzt" className="input-field" value={maxProj} onChange={e => setMaxProj(e.target.value)} /></Field>
                {plan === 'trial' && <Field label="Trial endet" hint="Danach ist nur noch Lesen möglich."><input type="date" className="input-field" value={trialEnds} onChange={e => setTrialEnds(e.target.value)} /></Field>}
            </div>
            <Field label="Interne Notiz"><textarea rows={3} className="input-field resize-y" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
            <div className="flex items-center justify-between gap-4 pt-5 border-t border-default">
                <span className="text-[12px] text-text-muted">
                    Angelegt am {org.created_at ? new Date(org.created_at).toLocaleDateString('de-DE') : '–'}
                    {org.last_active_at && `, zuletzt aktiv am ${new Date(org.last_active_at).toLocaleDateString('de-DE')}`}
                </span>
                <PrimaryButton onClick={save} disabled={!dirty || saving || !name.trim()}>Speichern</PrimaryButton>
            </div>
        </Card>
    );
}

// ─────────────────────────────────────────────────────────────
// Tab: Mitarbeiter
// ─────────────────────────────────────────────────────────────

function EmployeesTab({ org, employees, onChange }: { org: Organization; employees: Employee[]; onChange: () => void }) {
    const [showInvite, setShowInvite] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState<Employee | null>(null);
    const [resendingId, setResendingId] = useState<string | null>(null);

    const handleRoleChange = async (emp: Employee, newRole: string) => {
        const { error } = await supabase.rpc('update_employee_role_super_admin', {
            target_employee_id: emp.id, new_role: newRole,
        });
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success('Rolle aktualisiert.'); onChange(); }
    };

    const handleRemove = async () => {
        if (!confirmRemove) return;
        const { error } = await supabase.rpc('remove_employee_super_admin', {
            target_employee_id: confirmRemove.id,
        });
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success(`${confirmRemove.name} entfernt.`); onChange(); }
        setConfirmRemove(null);
    };

    const handleResend = async (emp: Employee) => {
        if (!emp.email || resendingId) return;
        setResendingId(emp.id);
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
            body: JSON.stringify({ email: emp.email, name: emp.name, organizationId: org.id, role: emp.role || 'user' }),
        });
        setResendingId(null);
        if (!res.ok) {
            const d = await res.json().catch(() => ({}));
            toast.error('Mail fehlgeschlagen: ' + (d.error || res.statusText));
        } else {
            toast.success(`Link erneut an ${emp.email} gesendet.`);
        }
    };

    return (
        <>
            <Card padded={false}>
                <div className="flex items-center justify-between gap-4 px-7 py-5">
                    <h2 className="ds-title">{employees.length}{org.max_employees != null && ` von ${org.max_employees}`} Personen</h2>
                    <PrimaryButton onClick={() => setShowInvite(true)}>Person einladen</PrimaryButton>
                </div>
                {!!employees.length && (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[640px] text-[13px]">
                            <thead>
                                <tr className="border-y border-default">
                                    <th className={`${HEAD} !pl-7`}>Name</th>
                                    <th className={HEAD}>E-Mail</th>
                                    <th className={HEAD}>Rolle</th>
                                    <th className="w-[100px]" />
                                </tr>
                            </thead>
                            <tbody>
                                {employees.map(emp => (
                                    <tr key={emp.id} className="group h-14 border-b border-subtle last:border-0 hover:bg-hover">
                                        <td className="pl-7 pr-3"><span className="flex items-center gap-3 text-[14px] font-medium text-text-primary"><UserAvatar src={emp.avatar_url} name={emp.name} initials={emp.initials} size="sm" /> {emp.name}</span></td>
                                        <td className="px-3 text-text-secondary">{emp.email}</td>
                                        <td className="px-3">
                                            <select aria-label={`Rolle von ${emp.name}`} value={emp.role || 'user'} onChange={e => handleRoleChange(emp, e.target.value)} className="input-field !w-auto">
                                                <option value="user">Mitarbeiter</option>
                                                <option value="admin">Admin</option>
                                            </select>
                                        </td>
                                        <td className="pr-5">
                                            <div className="flex justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                {emp.email && <button type="button" onClick={() => handleResend(emp)} disabled={resendingId === emp.id} className="side-icon-btn !w-8 !h-8 disabled:opacity-40" title="Login-Link senden" aria-label="Login-Link senden"><Mail size={15} /></button>}
                                                <button type="button" onClick={() => setConfirmRemove(emp)} className="side-icon-btn !w-8 !h-8" title="Entfernen" aria-label="Entfernen"><Trash2 size={15} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {showInvite && (
                <InviteEmployeeModal
                    orgId={org.id}
                    orgName={org.name}
                    currentCount={employees.length}
                    maxAllowed={org.max_employees}
                    onClose={() => setShowInvite(false)}
                    onSuccess={onChange}
                />
            )}

            {confirmRemove && (
                <ConfirmModal
                    isOpen={true}
                    title="Person entfernen?"
                    message={`${confirmRemove.name} (${confirmRemove.email}) wird endgültig aus der Agentur entfernt.`}
                    onConfirm={handleRemove}
                    onCancel={() => setConfirmRemove(null)}
                    type="danger"
                    confirmText="Entfernen"
                />
            )}
        </>
    );
}

// ─────────────────────────────────────────────────────────────
// Tab: Feature-Flags
// ─────────────────────────────────────────────────────────────

function FeaturesTab({ orgId, features, onChange }: { orgId: string; features: OrganizationFeature[]; onChange: () => void }) {
    const [busy, setBusy] = useState<string | null>(null);

    const isEnabled = (key: string): boolean => {
        const f = features.find(x => x.feature_key === key);
        if (f) return f.enabled;
        return FEATURE_CATALOG.find(c => c.key === key)?.defaultEnabled ?? false;
    };

    const toggle = async (key: string, next: boolean) => {
        setBusy(key);
        const { error } = await supabase.rpc('set_org_feature', {
            p_org_id: orgId, p_feature_key: key, p_enabled: next,
        });
        setBusy(null);
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success(next ? 'Aktiviert' : 'Deaktiviert'); onChange(); }
    };

    return (
        <Card className="max-w-[860px]">
            {FEATURE_CATALOG.map(f => (
                <Row key={f.key} title={<>{f.label}{f.requiredPlan && <span className="badge badge-default ml-2">{f.requiredPlan}</span>}</>} sub={f.description}>
                    <Switch checked={isEnabled(f.key)} onChange={() => toggle(f.key, !isEnabled(f.key))} disabled={busy === f.key} label={f.label} />
                </Row>
            ))}
        </Card>
    );
}

// ─────────────────────────────────────────────────────────────
// Tab: Nutzung
// ─────────────────────────────────────────────────────────────

function UsageTab({ employees, usage }: { employees: number; usage: { projects: number; clients: number; allocations: number; time_entries_week: number } | null }) {
    if (!usage) return null;
    return (
        <Card className="max-w-[860px]">
            <Facts items={[['Personen', employees], ['Projekte', usage.projects], ['Kunden', usage.clients], ['Einplanungen', usage.allocations], ['Zeitbuchungen in 7 Tagen', usage.time_entries_week]]} />
        </Card>
    );
}

// ─────────────────────────────────────────────────────────────
// Tab: Gefahrenzone
// ─────────────────────────────────────────────────────────────

function DangerTab({ org, onChanged, onDeleted }: { org: Organization; onChanged: () => void; onDeleted: () => void }) {
    const [working, setWorking] = useState<string | null>(null);
    const [showDelete, setShowDelete] = useState(false);
    const [confirmStatus, setConfirmStatus] = useState<OrganizationStatus | null>(null);

    const changeStatus = async (status: OrganizationStatus) => {
        setWorking(status);
        const { error } = await supabase.rpc('update_organization_super_admin', {
            p_org_id: org.id, p_status: status,
        });
        setWorking(null);
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success('Status geändert.'); onChanged(); }
        setConfirmStatus(null);
    };

    const startImpersonation = async () => {
        setWorking('impersonate');
        const { error } = await supabase.rpc('start_impersonation', { p_target_org_id: org.id });
        if (error) { setWorking(null); toast.error('Fehler: ' + error.message); return; }
        toast.success(`Du siehst jetzt „${org.name}“.`);
        window.location.href = '/dashboard';
    };

    const exportBackup = async () => {
        setWorking('export');
        // Speichert Backup zentral in DB + lädt es zusätzlich lokal runter
        const { error: saveErr } = await supabase.rpc('save_agency_backup', {
            p_org_id: org.id, p_reason: 'manual',
        });
        if (saveErr) {
            setWorking(null);
            toast.error('Backup fehlgeschlagen: ' + saveErr.message);
            return;
        }

        const { data, error } = await supabase.rpc('export_organization_backup', { p_org_id: org.id });
        setWorking(null);
        if (error || !data) { toast.error('Download fehlgeschlagen: ' + (error?.message || 'unbekannt')); return; }

        const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
        const safeName = org.name.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 40);
        const filename = `agentur-os_backup_${safeName}_${stamp}.json`;

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        toast.success(`Backup gespeichert und heruntergeladen.`);
    };

    const extendTrial = async () => {
        setWorking('extend');
        const { data, error } = await supabase.rpc('extend_trial_super_admin', {
            p_org_id: org.id, p_days: 30,
        });
        setWorking(null);
        if (error) { toast.error('Fehler: ' + error.message); return; }
        toast.success(`Trial verlängert bis ${new Date(data as string).toLocaleDateString('de-DE')}`);
        onChanged();
    };

    const resendOwnerMagicLink = async () => {
        setWorking('resend');
        const { data, error } = await supabase.rpc('get_org_owner_super_admin', { p_org_id: org.id });
        if (error || !data || data.length === 0) {
            setWorking(null);
            toast.error('Keine verantwortliche Person gefunden.');
            return;
        }
        const ownerEmail = data[0].email as string;
        const ownerName = (data[0].name as string) || ownerEmail.split('@')[0];

        // Login-Link server-seitig erzeugen + gebrandete Mail über Resend
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/invite', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session?.access_token ?? ''}`,
            },
            body: JSON.stringify({ email: ownerEmail, name: ownerName, organizationId: org.id, role: 'admin' }),
        });
        setWorking(null);
        if (!res.ok) {
            const d = await res.json().catch(() => ({}));
            toast.error('Mail fehlgeschlagen: ' + (d.error || res.statusText));
        } else {
            toast.success(`Login-Link an ${ownerEmail} verschickt.`);
        }
    };

    return (
        <>
            <Card className="max-w-[860px]">
                <Row title="Status" sub="„Nur lesen“ sperrt Änderungen, „Gesperrt“ auch die Anmeldung.">
                    <ViewSwitcher<OrganizationStatus>
                        value={org.status} onChange={next => { if (working || next === org.status) return; if (next === 'active') changeStatus(next); else setConfirmStatus(next); }}
                        options={[{ value: 'active', label: 'Aktiv' }, { value: 'read_only', label: 'Nur lesen' }, { value: 'suspended', label: 'Gesperrt' }]}
                    />
                </Row>
                <Row title="Als Support anmelden" sub="Du siehst die App wie diese Agentur, höchstens zwei Stunden lang.">
                    <SecondaryButton onClick={startImpersonation} disabled={!!working}>Anmelden</SecondaryButton>
                </Row>
                <Row title="Daten exportieren" sub="Speichert ein Backup und lädt es als JSON-Datei herunter.">
                    <SecondaryButton onClick={exportBackup} disabled={!!working}>Exportieren</SecondaryButton>
                </Row>
                {org.plan === 'trial' && (
                    <Row title="Trial verlängern" sub={org.trial_ends_at ? `Endet am ${new Date(org.trial_ends_at).toLocaleDateString('de-DE')}` : 'Kein Ende gesetzt'}>
                        <SecondaryButton onClick={extendTrial} disabled={!!working}>Um 30 Tage verlängern</SecondaryButton>
                    </Row>
                )}
                <Row title="Login-Link senden" sub="Geht an die verantwortliche Person der Agentur.">
                    <SecondaryButton onClick={resendOwnerMagicLink} disabled={!!working}>Link senden</SecondaryButton>
                </Row>
                <Row title="Agentur löschen" sub="Löscht alle Daten. Vorher entsteht automatisch ein Backup.">
                    <DangerButton onClick={() => setShowDelete(true)} disabled={!!working}>Löschen</DangerButton>
                </Row>
            </Card>

            {showDelete && (
                <DeleteAgencyDialog
                    org={org}
                    onClose={() => setShowDelete(false)}
                    onDeleted={onDeleted}
                />
            )}

            {confirmStatus && (
                <ConfirmModal
                    isOpen={true}
                    title={confirmStatus === 'suspended' ? 'Agentur sperren?' : 'Auf „Nur lesen“ stellen?'}
                    message={confirmStatus === 'suspended'
                        ? 'Niemand aus dieser Agentur kann sich anmelden, bis du den Status zurücksetzt.'
                        : 'Alle können sich anmelden, aber nichts mehr ändern oder buchen.'}
                    onConfirm={() => changeStatus(confirmStatus)}
                    onCancel={() => setConfirmStatus(null)}
                    type="warning"
                    confirmText="Status ändern"
                />
            )}
        </>
    );
}
