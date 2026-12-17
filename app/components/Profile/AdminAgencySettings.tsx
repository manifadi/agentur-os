import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../supabaseClient';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import { AgencySettings, OrganizationTemplate } from '../../types';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import ConfirmModal from '../Modals/ConfirmModal';
import { SettingsFormSkeleton } from '../UI/Skeleton';
import { toast } from 'sonner';
import ViewSwitcher from '../UI/ViewSwitcher';
import Dialog, { Field } from '../UI/Dialog';
import { Group, SaveButton, SettingsSection } from './settingsUi';

interface Props {
    section: 'company' | 'branding' | 'templates';
}

const INPUT = 'input-field';
type TemplateType = 'intro' | 'outro';
type Draft = { id?: string; name: string; content: string; type: TemplateType };

// Die Platzhalter selbst sind in jeder Sprache gleich, weil sie in gespeicherten Texten stehen.
const PLACEHOLDERS = ['grußformel', 'anrede', 'vorname', 'nachname', 'name', 'email', 'telefon', 'firma', 'datum'];

export default function AdminAgencySettings({ section }: Props) {
    const { t } = useTranslation();
    const [settings, setSettings] = useState<AgencySettings | null>(null);
    const [templates, setTemplates] = useState<OrganizationTemplate[]>([]);
    const [allDepartments, setAllDepartments] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [tLoading, setTLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);

    const [templateTab, setTemplateTab] = useState<TemplateType>('intro');
    const [draft, setDraft] = useState<Draft | null>(null);
    const [toDelete, setToDelete] = useState<OrganizationTemplate | null>(null);

    useEffect(() => { fetchSettings(); }, []);

    const fetchSettings = async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            const { data: { user }, error: authError } = await supabase.auth.getUser();
            if (authError || !user) { setErrorMsg(t('settings.agency.noLogin')); setLoading(false); return; }

            // Self-Heal: Account mit Mitarbeiter-Eintrag verknüpfen, falls noch nicht geschehen
            await supabase.rpc('link_invited_employee');

            // Aktive Organisation auflösen (respektiert Multi-Org-Auswahl + Impersonation —
            // dieselbe Quelle wie überall sonst in der App, statt einer eigenen employees-Query,
            // die bei mehreren Org-Mitgliedschaften nicht mehr eindeutig wäre).
            const { data: organizationId, error: orgError } = await supabase.rpc('get_my_organization_id');

            if (orgError || !organizationId) {
                setErrorMsg(t('settings.agency.noProfile'));
                setLoading(false);
                return;
            }

            const { data, error: settingsError } = await supabase
                .from('agency_settings').select('*').eq('organization_id', organizationId).maybeSingle();

            if (settingsError) {
                setErrorMsg(settingsError.message);
            } else if (data) {
                setSettings(data);
                fetchTemplates(data.organization_id);
                fetchDepartments(data.organization_id);
            } else {
                const defaults: AgencySettings = {
                    id: '', organization_id: organizationId,
                    company_name: '', address: '', tax_id: '', bank_name: '',
                    iban: '', bic: '', commercial_register: '', footer_text: '',
                    logo_url: '', resource_planner_departments: [],
                    default_tax_rate: 20, invoice_number_prefix: 'RE'
                };
                setSettings(defaults);
                fetchTemplates(organizationId);
                fetchDepartments(organizationId);
            }
        } catch (e: any) {
            setErrorMsg(e.message);
        } finally {
            setLoading(false);
        }
    };

    const fetchTemplates = async (orgId: string) => {
        const { data } = await supabase.from('organization_templates')
            .select('*').eq('organization_id', orgId).order('created_at', { ascending: true });
        if (data) setTemplates(data as any);
    };

    const fetchDepartments = async (orgId: string) => {
        const { data } = await supabase.from('departments').select('*').eq('organization_id', orgId).order('name');
        if (data) setAllDepartments(data);
    };

    const handleSave = async () => {
        if (!settings) return;
        setLoading(true);
        const { error } = await supabase.from('agency_settings').upsert({
            organization_id: settings.organization_id,
            company_name: settings.company_name,
            address: settings.address,
            tax_id: settings.tax_id,
            bank_name: settings.bank_name,
            iban: settings.iban,
            bic: settings.bic,
            commercial_register: settings.commercial_register,
            general_email: settings.general_email,
            general_phone: settings.general_phone,
            website: settings.website,
            footer_text: settings.footer_text,
            logo_url: settings.logo_url,
            document_header_url: settings.document_header_url,
            resource_planner_departments: settings.resource_planner_departments || [],
            default_tax_rate: settings.default_tax_rate ?? 20,
            invoice_number_prefix: settings.invoice_number_prefix || 'RE',
            // Die Spalte gibt es erst seit invoice_payments_migration.
            ...(settings.payment_terms_days === undefined ? {} : { payment_terms_days: settings.payment_terms_days }),
        }, { onConflict: 'organization_id' });

        setLoading(false);
        if (error) {
            console.error('[Einstellungen]', error);
            toast.error(t('settings.saveError'));
        } else {
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        }
    };

    const set = (field: keyof AgencySettings, value: string | number) =>
        setSettings(prev => prev ? { ...prev, [field]: value } : prev);

    const saveTemplate = async () => {
        if (!draft || !settings?.organization_id) return;
        const values = { name: draft.name.trim(), content: draft.content, type: draft.type };
        if (!values.name || !values.content.trim()) { toast.error(t('settings.template.missing')); return; }
        setTLoading(true);
        const { error } = draft.id
            ? await supabase.from('organization_templates').update(values).eq('id', draft.id)
            : await supabase.from('organization_templates').insert([{ ...values, organization_id: settings.organization_id }]);
        setTLoading(false);
        if (error) { toast.error(t('settings.saveError')); return; }
        setDraft(null);
        fetchTemplates(settings.organization_id);
    };

    const deleteTemplate = async () => {
        if (!toDelete) return;
        const { error } = await supabase.from('organization_templates').delete().eq('id', toDelete.id);
        setToDelete(null);
        if (error) { toast.error(t('settings.deleteError')); return; }
        if (settings?.organization_id) fetchTemplates(settings.organization_id);
    };

    // Bilder speichern sofort: in diesem Bereich gibt es keinen Speichern-Knopf.
    const saveImage = async (field: 'logo_url' | 'document_header_url', url: string) => {
        if (!settings) return;
        const updated = { ...settings, [field]: url };
        // Eine neue Agentur hat noch keine Zeile und damit keine id.
        const { id, ...values } = updated;
        const { error } = await supabase.from('agency_settings').upsert(
            { ...values, ...(id ? { id } : {}), resource_planner_departments: updated.resource_planner_departments || [] },
            { onConflict: 'organization_id' },
        );
        if (error) throw error;
        setSettings(updated);
    };
    const removeImage = async (field: 'logo_url' | 'document_header_url') => {
        try { await saveImage(field, ''); } catch { toast.error(t('settings.saveError')); }
    };

    const uploadImage = async (file: File, field: 'logo_url' | 'document_header_url') => {
        setLoading(true);
        try { await saveImage(field, await uploadFileToSupabase(file, 'documents')); }
        catch (err) { console.error('[Branding]', err); toast.error(t('settings.uploadError')); }
        setLoading(false);
    };

    if (loading && !settings) return <SettingsFormSkeleton />;

    if (errorMsg) return (
        <div className="empty-state">
            <div className="empty-state-title">{t('settings.loadError')}</div>
            <div className="empty-state-subtitle">{errorMsg}</div>
            <button type="button" onClick={fetchSettings} className="btn-secondary">{t('settings.agency.retry')}</button>
        </div>
    );

    const text = (field: keyof AgencySettings, grow: 'line' | 'block' | false = false, minRows = 1) => {
        const props = { className: INPUT, value: (settings?.[field] as string) || '', onChange: (e: React.ChangeEvent<any>) => set(field, e.target.value) };
        return (
            <Field label={t(`settings.agency.${field}`)}>
                {grow ? <AutoGrowTextarea {...props} singleLine={grow === 'line'} minRows={minRows} /> : <input {...props} />}
            </Field>
        );
    };
    const GRID = 'grid grid-cols-1 sm:grid-cols-2 gap-5';

    if (section === 'company') return (
        <SettingsSection title={t('settings.company')} hint={t('settings.agency.hint')}>
            <Group title={t('settings.agency.groupCompany')}>
                <div className={GRID}>{text('company_name', 'line')}{text('address', 'block')}{text('tax_id')}{text('commercial_register')}</div>
            </Group>
            <Group title={t('settings.agency.groupContact')}>
                <div className={GRID}>{text('general_email', 'line')}{text('general_phone')}{text('website', 'line')}</div>
            </Group>
            <Group title={t('settings.agency.groupBank')}>
                <div className={GRID}>{text('bank_name', 'line')}{text('iban', 'line')}{text('bic')}</div>
            </Group>
            <Group title={t('settings.agency.groupInvoices')}>
                <div className={GRID}>
                    <Field label={t('settings.agency.default_tax_rate')}>
                        <input className={INPUT} type="number" min="0" max="100" value={settings?.default_tax_rate ?? 20} onChange={e => set('default_tax_rate', parseFloat(e.target.value) || 0)} />
                    </Field>
                    <Field label={t('settings.agency.invoice_number_prefix')} hint={t('settings.agency.prefixHint', { example: `${settings?.invoice_number_prefix || 'RE'}-${new Date().getFullYear()}-001` })}>
                        <input className={INPUT} value={settings?.invoice_number_prefix ?? 'RE'} onChange={e => set('invoice_number_prefix', e.target.value)} />
                    </Field>
                    {settings?.payment_terms_days !== undefined && (
                        <Field label={t('settings.agency.payment_terms_days')}>
                            <input className={INPUT} type="number" min="0" max="365" value={settings.payment_terms_days} onChange={e => set('payment_terms_days', Math.min(365, Math.max(0, parseInt(e.target.value) || 0)))} />
                        </Field>
                    )}
                </div>
                <div className="mt-5">{text('footer_text', 'block', 2)}</div>
            </Group>
            {allDepartments.length > 0 && (
                <Group title={t('settings.agency.groupPlanner')}>
                    <div className="flex flex-wrap gap-2">
                        {allDepartments.map(dept => {
                            const current = settings?.resource_planner_departments || [];
                            const on = current.includes(dept.id);
                            return (
                                <button
                                    key={dept.id} type="button" aria-pressed={on} className={`filter-pill ${on ? 'active' : ''}`}
                                    onClick={() => settings && setSettings({ ...settings, resource_planner_departments: on ? current.filter(id => id !== dept.id) : [...current, dept.id] })}
                                >{dept.name}</button>
                            );
                        })}
                    </div>
                </Group>
            )}
            <div className="flex justify-end mt-7"><SaveButton onClick={handleSave} loading={loading} saved={saved} /></div>
        </SettingsSection>
    );

    if (section === 'branding') {
        const image = (field: 'logo_url' | 'document_header_url', frame: string, fit: string) => (
            <Group title={t(`settings.agency.${field}`)}>
                <div className="flex flex-wrap items-center gap-6">
                    <div className={`${frame} bg-subtle border border-default rounded-sm flex items-center justify-center overflow-hidden text-[12px] text-text-muted`}>
                        {settings?.[field] ? <img src={settings[field]} className={`w-full h-full ${fit}`} alt={t(`settings.agency.${field}`)} /> : t('settings.agency.noImage')}
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <label className="btn-secondary cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2">
                                {t(settings?.[field] ? 'settings.agency.replace' : 'settings.agency.upload')}
                                <input type="file" accept="image/*" className="sr-only" disabled={loading} onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f, field); e.target.value = ''; }} />
                            </label>
                            {settings?.[field] && <button type="button" onClick={() => removeImage(field)} className="btn-ghost px-4">{t('settings.agency.remove')}</button>}
                        </div>
                        <p className="mt-2 text-[12px] text-text-muted">{t(`settings.agency.${field}Hint`)}</p>
                    </div>
                </div>
            </Group>
        );
        return (
            <SettingsSection title={t('settings.branding')}>
                {image('logo_url', 'w-20 h-20', 'object-contain p-2')}
                {image('document_header_url', 'w-full max-w-[420px] h-[60px]', 'object-cover')}
            </SettingsSection>
        );
    }

    const shown = templates.filter(x => x.type === templateTab);
    return (
        <SettingsSection
            title={t('settings.templates')}
            hint={t('settings.template.hint')}
            action={<button type="button" onClick={() => setDraft({ name: '', content: '', type: templateTab })} className="btn-dark">{t('settings.template.create')}</button>}
        >
            <ViewSwitcher<TemplateType>
                options={(['intro', 'outro'] as TemplateType[]).map(v => ({ value: v, label: t(`settings.template.${v}`) }))}
                value={templateTab}
                onChange={setTemplateTab}
                className="mb-4"
            />
            {!shown.length && <p className="py-6 text-[13px] text-text-muted">{t('settings.template.empty')}</p>}
            {shown.map(x => (
                <div key={x.id} className="group flex items-center gap-2 min-h-[64px] py-3 border-t border-subtle first-of-type:border-0">
                    <button type="button" onClick={() => setDraft({ id: x.id, name: x.name, content: x.content, type: x.type })} className="flex-1 min-w-0 text-left">
                        <span className="block text-[14px] font-semibold text-text-primary truncate">{x.name}</span>
                        <span className="block text-[12px] text-text-muted truncate">{x.content}</span>
                    </button>
                    <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button type="button" onClick={() => setDraft({ id: x.id, name: x.name, content: x.content, type: x.type })} className="side-icon-btn !w-8 !h-8" title={t('common.edit')} aria-label={`${x.name}: ${t('common.edit')}`}><Pencil size={14} /></button>
                        <button type="button" onClick={() => setToDelete(x)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={`${x.name}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                    </span>
                </div>
            ))}

            {draft && (
                <Dialog
                    title={t(draft.id ? 'settings.template.edit' : 'settings.template.create')} onClose={() => setDraft(null)} onSubmit={saveTemplate} dismissable={!tLoading} width={600} className="space-y-5"
                    footer={<>
                        <button type="button" onClick={() => setDraft(null)} disabled={tLoading} className="btn-ghost px-4">{t('common.cancel')}</button>
                        <button type="submit" disabled={tLoading} className="btn-dark">{t('common.save')}</button>
                    </>}
                >
                    <ViewSwitcher<TemplateType>
                        options={(['intro', 'outro'] as TemplateType[]).map(v => ({ value: v, label: t(`settings.template.${v}`) }))}
                        value={draft.type}
                        onChange={type => setDraft({ ...draft, type })}
                    />
                    <Field label={t('settings.template.name')}><input autoFocus className={INPUT} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
                    <Field label={t('settings.template.content')}><AutoGrowTextarea minRows={6} className={INPUT} value={draft.content} onChange={e => setDraft({ ...draft, content: e.target.value })} /></Field>
                    <div>
                        <span className="block mb-2 text-[12px] font-medium text-text-muted">{t('settings.template.placeholders')}</span>
                        <div className="flex flex-wrap gap-2">
                            {PLACEHOLDERS.map(key => (
                                <button key={key} type="button" title={t(`settings.template.placeholder.${key}`)} onClick={() => setDraft({ ...draft, content: `${draft.content}[${key}]` })} className="badge badge-default hover:text-text-primary">[{key}]</button>
                            ))}
                        </div>
                    </div>
                </Dialog>
            )}
            <ConfirmModal isOpen={!!toDelete} title={t('settings.template.deleteTitle', { name: toDelete?.name ?? '' })} message={t('settings.template.deleteText')} confirmText={t('common.delete')} onConfirm={deleteTemplate} onCancel={() => setToDelete(null)} />
        </SettingsSection>
    );
}

// Wächst mit dem Inhalt statt ihn bei fester Höhe abzuschneiden — für Adresse,
// Footer-Text und Vorlagen-Inhalte, die je nach Agentur unterschiedlich lang sind.
function AutoGrowTextarea({ className, value, onChange, placeholder, minRows = 1, singleLine }: {
    className?: string;
    value: string;
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
    placeholder?: string;
    minRows?: number;
    /** Verhindert Zeilenumbrüche per Enter — für einzeilige Felder (z.B. Firmenname),
     *  die trotzdem umbrechen/wachsen sollen, wenn der Text breiter als das Feld ist. */
    singleLine?: boolean;
}) {
    const ref = useRef<HTMLTextAreaElement>(null);

    const resize = (el: HTMLTextAreaElement | null) => {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    };

    useEffect(() => { resize(ref.current); }, [value]);

    return (
        <textarea
            ref={ref}
            rows={minRows}
            className={`${className} resize-none overflow-hidden`}
            value={value}
            onChange={e => { onChange(e); resize(e.target); }}
            onKeyDown={singleLine ? (e => { if (e.key === 'Enter') e.preventDefault(); }) : undefined}
            placeholder={placeholder}
        />
    );
}
