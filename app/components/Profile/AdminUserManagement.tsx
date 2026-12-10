import React, { useState, useEffect } from 'react';
import { Employee, Department } from '../../types';
import { supabase } from '../../supabaseClient';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import ConfirmModal from '../Modals/ConfirmModal';
import UserAvatar from '../UI/UserAvatar';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import { toast } from 'sonner';
import Dialog, { Field } from '../UI/Dialog';
import { SettingsSection } from './settingsUi';

interface AdminUserManagementProps {
    employees: Employee[];
    departments: Department[];
    currentEmployee: Employee;
    onUpdate: () => void;
}

interface UserModalProps {
    isOpen: boolean;
    mode: 'create' | 'edit';
    user: Partial<Employee>;
    departments: Department[];
    agencyPositions: any[]; // Added prop
    allEmployees: Employee[]; // für Manager-Dropdown
    onClose: () => void;
    onSave: (user: Partial<Employee>) => Promise<void>;
    isLoading: boolean;
}

function UserModal({ isOpen, mode, user, departments, agencyPositions, allEmployees, onClose, onSave, isLoading }: UserModalProps) {
    const { t } = useTranslation();
    const [formData, setFormData] = useState<Partial<Employee>>(user);

    useEffect(() => {
        setFormData(user);
    }, [user, isOpen]);

    if (!isOpen) return null;

    const set = (patch: Partial<Employee>) => setFormData(f => ({ ...f, ...patch }));
    const schedule: number[] = formData.weekly_schedule || [8, 8, 8, 8, 8, 0, 0];
    const weeklyHours = schedule.reduce((s, h) => s + (h || 0), 0);
    const weeks = formData.vacation_weeks_per_year ?? 5;
    // Urlaub ist stundenbasiert (österr. Recht): Anspruch = Wochen × Wochenstunden.
    const baseHours = Math.round(weeks * weeklyHours * 100) / 100;
    const num = (v: string) => parseFloat(v) || 0;

    return (
        <Dialog
            title={t(mode === 'create' ? 'settings.people.new' : 'settings.people.edit')} onClose={onClose} onSubmit={() => onSave(formData)} dismissable={!isLoading} width={600} className="space-y-5"
            footer={<>
                <button type="button" onClick={onClose} disabled={isLoading} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={isLoading} className="btn-dark">{t(mode === 'create' ? 'common.create' : 'common.save')}</button>
            </>}
        >
            <div className="flex items-center gap-4">
                <UserAvatar src={formData.avatar_url} name={formData.name} initials={formData.initials} size="xl" />
                <label className="btn-secondary cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2">
                    {t('settings.changePhoto')}
                    <input
                        type="file" className="sr-only" accept="image/*"
                        onChange={async e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try { set({ avatar_url: await uploadFileToSupabase(file, 'avatars') }); }
                            catch (err) { console.error(err); toast.error(t('settings.uploadError')); }
                        }}
                    />
                </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field label={t('settings.name')}><input autoFocus={mode === 'create'} required className="input-field" value={formData.name || ''} onChange={e => set({ name: e.target.value })} /></Field>
                <Field label={t('settings.people.initials')}><input className="input-field uppercase" maxLength={3} value={formData.initials || ''} onChange={e => set({ initials: e.target.value })} /></Field>
                <Field label={t('settings.people.email')}><input type="email" className="input-field" value={formData.email || ''} onChange={e => set({ email: e.target.value })} /></Field>
                <Field label={t('settings.phone')}><input type="tel" className="input-field" value={formData.phone || ''} onChange={e => set({ phone: e.target.value })} /></Field>
                <Field label={t('settings.people.role')}>
                    <select className="input-field" value={formData.role || 'user'} onChange={e => set({ role: e.target.value as 'admin' | 'user' })}>
                        <option value="user">{t('settings.employee')}</option>
                        <option value="admin">{t('settings.admin')}</option>
                    </select>
                </Field>
                <Field label={t('settings.people.jobTitle')} hint={t('settings.people.jobTitleHint')}>
                    <select className="input-field" value={formData.job_title || ''} onChange={e => set({ job_title: e.target.value })}>
                        <option value="">{t('settings.people.none')}</option>
                        {agencyPositions.map((p, i) => <option key={i} value={p.title}>{p.title} ({p.hourly_rate} €)</option>)}
                    </select>
                </Field>
                <Field label={t('settings.department')}>
                    <select className="input-field" value={formData.department_id || ''} onChange={e => set({ department_id: e.target.value })}>
                        <option value="">{t('settings.noDepartment')}</option>
                        {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                </Field>
                <Field label={t('settings.people.manager')}>
                    <select className="input-field" value={formData.manager_id || ''} onChange={e => set({ manager_id: e.target.value || null })}>
                        <option value="">{t('settings.people.managerAdmins')}</option>
                        {allEmployees.filter(e => e.id !== formData.id).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                </Field>
                <Field label={t('settings.people.startDate')}><input type="date" className="input-field" value={formData.started_at || ''} onChange={e => set({ started_at: e.target.value || null })} /></Field>
            </div>

            <fieldset className="pt-5 border-t border-default">
                <div className="flex items-center justify-between mb-3">
                    <legend className="section-header-label float-left">{t('settings.people.schedule')}</legend>
                    <span className="text-[13px] font-semibold tabular-nums text-text-primary">{t('settings.people.perWeek', { hours: weeklyHours })}</span>
                </div>
                <div className="grid grid-cols-7 gap-2 clear-both">
                    {(t('settings.people.weekdays', { returnObjects: true }) as string[]).map((day, idx) => (
                        <label key={day} className="block text-center">
                            <span className="block mb-1 text-[12px] text-text-muted">{day}</span>
                            <input
                                type="number" min={0} max={24} step={0.5} className="input-field !px-1 text-center tabular-nums" value={schedule[idx] ?? 0}
                                onChange={e => { const next = [...schedule]; next[idx] = num(e.target.value); set({ weekly_schedule: next, weekly_hours: next.reduce((s, h) => s + h, 0) }); }}
                            />
                        </label>
                    ))}
                </div>
            </fieldset>

            <fieldset className="pt-5 border-t border-default">
                <legend className="section-header-label float-left mb-3">{t('settings.people.vacation')}</legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 clear-both">
                    <Field label={t('settings.people.vacationWeeks')} hint={t('settings.people.vacationWeeksHint')}><input type="number" min={0} max={52} step={0.5} className="input-field" value={weeks} onChange={e => set({ vacation_weeks_per_year: num(e.target.value) })} /></Field>
                    <Field label={t('settings.people.carryover')}><input type="number" min={0} step={0.5} className="input-field" value={formData.vacation_carryover_hours ?? 0} onChange={e => set({ vacation_carryover_hours: num(e.target.value) })} /></Field>
                    <Field label={t('settings.people.fixedHours')} hint={t('settings.people.fixedHoursHint')}><input type="number" min={0} step={0.5} className="input-field" placeholder={`${baseHours} h`} value={formData.vacation_hours_override ?? ''} onChange={e => set({ vacation_hours_override: e.target.value === '' ? null : num(e.target.value) })} /></Field>
                </div>
            </fieldset>
        </Dialog>
    );
}

function InviteModal({ isOpen, onClose, organizationId }: { isOpen: boolean; onClose: () => void; organizationId: string }) {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [name, setName] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async () => {
        if (!email || !name) return;
        setLoading(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const res = await fetch('/api/invite', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({ email, name, organizationId }),
            });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error || t('settings.people.inviteError'));
            } else {
                toast.success(t('settings.people.invited', { email }));
                setEmail('');
                setName('');
                onClose();
            }
        } catch {
            toast.error(t('settings.people.inviteError'));
        }
        setLoading(false);
    };

    if (!isOpen) return null;

    return (
        <Dialog
            title={t('settings.people.invite')} onClose={onClose} onSubmit={handleSubmit} dismissable={!loading} width={440} className="space-y-5"
            footer={<>
                <button type="button" onClick={onClose} disabled={loading} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={loading || !email || !name} className="btn-dark">{t('settings.people.sendInvite')}</button>
            </>}
        >
            <Field label={t('settings.name')}><input autoFocus required className="input-field" value={name} onChange={e => setName(e.target.value)} /></Field>
            <Field label={t('settings.people.email')}><input type="email" required className="input-field" value={email} onChange={e => setEmail(e.target.value)} /></Field>
        </Dialog>
    );
}

export default function AdminUserManagement({ employees, departments, currentEmployee, onUpdate }: AdminUserManagementProps) {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    const [requests, setRequests] = useState<any[]>([]);
    const [agencyPositions, setAgencyPositions] = useState<any[]>([]);
    const [showInviteModal, setShowInviteModal] = useState(false);

    useEffect(() => {
        const fetchPositions = async () => {
            const { data } = await supabase.from('agency_positions').select('title, hourly_rate').order('title');
            if (data) setAgencyPositions(data);
        };
        fetchPositions();
    }, []);

    // Modal State
    const [modalState, setModalState] = useState<{
        isOpen: boolean;
        mode: 'create' | 'edit';
        user: Partial<Employee>;
    }>({
        isOpen: false,
        mode: 'create',
        user: { role: 'user' }
    });

    const [toDelete, setToDelete] = useState<Employee | null>(null);
    const [toReject, setToReject] = useState<any | null>(null);

    useEffect(() => {
        if (currentEmployee.organization_id) {
            fetchRequests();
            onUpdate();
        }
    }, [currentEmployee.organization_id]);

    const fetchRequests = async () => {
        const { data } = await supabase.from('registration_requests')
            .select('*')
            .eq('organization_id', currentEmployee.organization_id)
            .eq('status', 'pending');
        if (data) setRequests(data);
    };

    const handleOpenCreate = () => {
        setModalState({ isOpen: true, mode: 'create', user: { role: 'user', organization_id: currentEmployee.organization_id } });
    };

    const handleOpenEdit = (emp: Employee) => {
        setModalState({ isOpen: true, mode: 'edit', user: emp });
    };

    // Schlägt das Speichern fehl, bleibt der Dialog offen und die Eingaben sind noch da.
    const handleModalSave = async (userData: Partial<Employee>) => {
        setLoading(true);
        const { error } = modalState.mode === 'create'
            ? await supabase.from('employees').insert([{ ...userData, organization_id: currentEmployee.organization_id }])
            : await supabase.from('employees').update(userData).eq('id', userData.id);
        setLoading(false);
        if (error) { toast.error(`${t('settings.saveError')} ${error.message}`); return; }
        setModalState(prev => ({ ...prev, isOpen: false }));
        onUpdate();
    };

    const handleDeleteEmployee = async () => {
        if (!toDelete) return;
        setLoading(true);
        const { error } = await supabase.from('employees').delete().eq('id', toDelete.id);
        setLoading(false);
        setToDelete(null);
        if (error) { toast.error(`${t('settings.deleteError')} ${error.message}`); return; }
        onUpdate();
    };

    const handleRejectRequest = async () => {
        if (!toReject) return;
        setLoading(true);
        const { error } = await supabase.from('registration_requests').update({ status: 'rejected' }).eq('id', toReject.id);
        setLoading(false);
        if (error) toast.error(`${t('settings.saveError')} ${error.message}`);
        else setRequests(prev => prev.filter(r => r.id !== toReject.id));
        setToReject(null);
    };

    const handleApproveRequest = async (req: any) => {
        setLoading(true);
        const initials = req.name.substring(0, 2).toUpperCase();
        const { error } = await supabase.from('employees').insert([{
            name: req.name, email: req.email, initials, role: 'user', organization_id: currentEmployee.organization_id
        }]);
        if (!error) await supabase.from('registration_requests').update({ status: 'approved' }).eq('id', req.id);
        setLoading(false);
        if (error) { toast.error(`${t('settings.saveError')} ${error.message}`); return; }
        onUpdate();
        setRequests(prev => prev.filter(r => r.id !== req.id));
    };

    const head = 'h-11 px-3 first:pl-0 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';

    return (
        <SettingsSection
            title={t('settings.team')}
            action={
                <div className="flex gap-2">
                    <button type="button" onClick={handleOpenCreate} className="btn-secondary">{t('settings.people.createManually')}</button>
                    <button type="button" onClick={() => setShowInviteModal(true)} className="btn-dark">{t('settings.people.inviteShort')}</button>
                </div>
            }
        >
            {requests.length > 0 && (
                <div className="mb-8 px-5 py-4 rounded-sm bg-subtle">
                    <h3 className="section-header-label mb-2">{t('settings.people.requests')}</h3>
                    {requests.map(req => (
                        <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 min-h-[52px] py-2">
                            <div className="min-w-0">
                                <div className="text-[14px] font-semibold text-text-primary truncate">{req.name}</div>
                                <div className="text-[12px] text-text-muted truncate">{req.email}</div>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" onClick={() => setToReject(req)} disabled={loading} className="btn-ghost px-4">{t('settings.people.reject')}</button>
                                <button type="button" onClick={() => handleApproveRequest(req)} disabled={loading} className="btn-secondary">{t('settings.people.approve')}</button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                    <thead>
                        <tr className="border-b border-default">
                            <th className={head}>{t('settings.name')}</th>
                            <th className={head}>{t('settings.people.email')}</th>
                            <th className={head}>{t('settings.department')}</th>
                            <th className={head}>{t('settings.people.role')}</th>
                            <th className="w-20" />
                        </tr>
                    </thead>
                    <tbody>
                        {employees.map(emp => (
                            <tr key={emp.id} onClick={() => handleOpenEdit(emp)} className="ds-table-row group h-14">
                                <td className="pr-3">
                                    <div className="flex items-center gap-3">
                                        <UserAvatar src={emp.avatar_url} name={emp.name} initials={emp.initials} size="sm" />
                                        <div className="min-w-0">
                                            <div className="text-[14px] font-semibold text-text-primary truncate">{emp.name}</div>
                                            {emp.job_title && <div className="text-[12px] text-text-muted truncate">{emp.job_title}</div>}
                                        </div>
                                    </div>
                                </td>
                                <td className="px-3 text-text-muted">
                                    <span className="flex items-center gap-2"><span className="truncate max-w-[220px]">{emp.email || '–'}</span>{!emp.user_id && emp.email && <span className="badge badge-warning">{t('settings.people.pending')}</span>}</span>
                                </td>
                                <td className="px-3 text-text-secondary">{departments.find(d => d.id === emp.department_id)?.name || '–'}</td>
                                <td className="px-3 text-text-secondary">{t(emp.role === 'admin' ? 'settings.admin' : 'settings.employee')}</td>
                                <td>
                                    <span className="flex justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                        <button type="button" onClick={e => { e.stopPropagation(); handleOpenEdit(emp); }} className="side-icon-btn !w-8 !h-8 hover:!bg-surface" title={t('common.edit')} aria-label={`${emp.name}: ${t('common.edit')}`}><Pencil size={14} /></button>
                                        {currentEmployee.id !== emp.id && <button type="button" onClick={e => { e.stopPropagation(); setToDelete(emp); }} className="side-icon-btn !w-8 !h-8 hover:!bg-surface" title={t('common.delete')} aria-label={`${emp.name}: ${t('common.delete')}`}><Trash2 size={14} /></button>}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <InviteModal isOpen={showInviteModal} onClose={() => { setShowInviteModal(false); onUpdate(); }} organizationId={currentEmployee.organization_id || ''} />
            <UserModal
                isOpen={modalState.isOpen}
                mode={modalState.mode}
                user={modalState.user}
                departments={departments}
                agencyPositions={agencyPositions}
                allEmployees={employees}
                onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
                onSave={handleModalSave}
                isLoading={loading}
            />
            <ConfirmModal isOpen={!!toDelete} isLoading={loading} title={t('settings.people.deleteTitle', { name: toDelete?.name ?? '' })} message={t('settings.people.deleteText')} confirmText={t('common.delete')} onConfirm={handleDeleteEmployee} onCancel={() => setToDelete(null)} />
            <ConfirmModal isOpen={!!toReject} isLoading={loading} title={t('settings.people.rejectTitle', { name: toReject?.name ?? '' })} message={t('settings.people.rejectText')} confirmText={t('settings.people.reject')} onConfirm={handleRejectRequest} onCancel={() => setToReject(null)} />
        </SettingsSection>
    );
}
