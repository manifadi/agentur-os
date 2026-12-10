import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../supabaseClient';
import { AgencyPosition } from '../../types';
import ConfirmModal from '../Modals/ConfirmModal';
import Dialog, { Field } from '../UI/Dialog';
import { SettingsSection } from './settingsUi';

type Draft = { id?: string; title: string; category: string; rate: string };

export default function AdminRateManagement() {
    const { t, i18n } = useTranslation();
    const [positions, setPositions] = useState<AgencyPosition[]>([]);
    const [loading, setLoading] = useState(true);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [saving, setSaving] = useState(false);
    const [toDelete, setToDelete] = useState<AgencyPosition | null>(null);

    const fetchPositions = async () => {
        const { data, error } = await supabase
            .from('agency_positions')
            .select('*')
            .order('category', { ascending: true })
            .order('title', { ascending: true });
        if (error) toast.error(t('settings.loadError'));
        if (data) setPositions(data);
        setLoading(false);
    };
    useEffect(() => { fetchPositions(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

    const save = async () => {
        if (!draft) return;
        const rate = parseFloat(draft.rate.replace(',', '.'));
        if (!draft.title.trim()) { toast.error(t('settings.rate.titleMissing')); return; }
        if (!(rate > 0)) { toast.error(t('settings.rate.rateMissing')); return; }
        const values = { title: draft.title.trim(), category: draft.category.trim() || 'Allgemein', hourly_rate: rate };
        setSaving(true);
        let error;
        if (draft.id) {
            ({ error } = await supabase.from('agency_positions').update(values).eq('id', draft.id));
        } else {
            // Aktive Organisation auflösen (respektiert Multi-Org-Auswahl und Impersonation).
            const { data: organizationId, error: orgError } = await supabase.rpc('get_my_organization_id');
            error = orgError ?? (organizationId ? null : new Error('no organization'));
            if (!error) ({ error } = await supabase.from('agency_positions').insert([{ ...values, organization_id: organizationId }]));
        }
        setSaving(false);
        if (error) { console.error('[Stundensatz]', error); toast.error(t('settings.saveError')); return; }
        setDraft(null);
        fetchPositions();
    };

    const remove = async () => {
        if (!toDelete) return;
        const { error } = await supabase.from('agency_positions').delete().eq('id', toDelete.id);
        setToDelete(null);
        if (error) { toast.error(t('settings.deleteError')); return; }
        fetchPositions();
    };

    const groups = new Map<string, AgencyPosition[]>();
    positions.forEach(p => { const c = p.category || t('settings.rate.uncategorized'); groups.set(c, [...(groups.get(c) ?? []), p]); });

    return (
        <SettingsSection
            title={t('settings.rates')}
            hint={t('settings.rate.hint')}
            action={<button type="button" onClick={() => setDraft({ title: '', category: '', rate: '' })} className="btn-dark">{t('settings.rate.create')}</button>}
        >
            {loading && <p className="text-[13px] text-text-muted">{t('common.loading')}</p>}
            {!loading && !positions.length && <p className="text-[13px] text-text-muted">{t('settings.rate.empty')}</p>}
            {Array.from(groups).map(([category, items]) => (
                <section key={category} className="mb-7 last:mb-0">
                    <h3 className="section-header-label mb-2">{category}</h3>
                    {items.map(p => (
                        <div key={p.id} className="group flex items-center gap-2 min-h-[52px] border-t border-subtle text-[14px]">
                            <span className="flex-1 min-w-0 truncate text-text-primary">{p.title}</span>
                            <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                <button type="button" onClick={() => setDraft({ id: p.id, title: p.title, category: p.category || '', rate: String(p.hourly_rate) })} className="side-icon-btn !w-8 !h-8" title={t('common.edit')} aria-label={`${p.title}: ${t('common.edit')}`}><Pencil size={14} /></button>
                                <button type="button" onClick={() => setToDelete(p)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={`${p.title}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                            </span>
                            <span className="w-28 text-right tabular-nums font-semibold text-text-primary">{Number(p.hourly_rate).toLocaleString(i18n.language, { minimumFractionDigits: 2 })} €</span>
                        </div>
                    ))}
                </section>
            ))}

            {draft && (
                <Dialog
                    title={t(draft.id ? 'settings.rate.edit' : 'settings.rate.create')} onClose={() => setDraft(null)} onSubmit={save} dismissable={!saving} className="space-y-5"
                    footer={<>
                        <button type="button" onClick={() => setDraft(null)} disabled={saving} className="btn-ghost px-4">{t('common.cancel')}</button>
                        <button type="submit" disabled={saving} className="btn-dark">{t('common.save')}</button>
                    </>}
                >
                    <Field label={t('settings.rate.title')}><input autoFocus className="input-field" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></Field>
                    <div className="grid grid-cols-2 gap-4">
                        <Field label={t('settings.rate.category')}>
                            <input className="input-field" list="rate-categories" value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })} />
                            <datalist id="rate-categories">{Array.from(new Set(positions.map(p => p.category).filter(Boolean))).map(c => <option key={c} value={c!} />)}</datalist>
                        </Field>
                        <Field label={t('settings.rate.rate')}><input inputMode="decimal" className="input-field tabular-nums" value={draft.rate} onChange={e => setDraft({ ...draft, rate: e.target.value })} /></Field>
                    </div>
                </Dialog>
            )}
            <ConfirmModal isOpen={!!toDelete} title={t('settings.rate.deleteTitle', { name: toDelete?.title ?? '' })} message={t('settings.rate.deleteText')} confirmText={t('common.delete')} onConfirm={remove} onCancel={() => setToDelete(null)} />
        </SettingsSection>
    );
}
