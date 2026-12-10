import React, { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import PositionEditModal from '../Modals/PositionEditModal';
import CalculationImportModal from '../Modals/CalculationImportModal';
import { SummaryCard, eur } from './documentTabShared';
import { UNITS } from './units';

interface WizardSection {
    id: string;
    title: string;
    description: string;
    positions: WizardPosition[];
}

interface WizardPosition {
    id: string;
    title: string;
    description: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    isExternal: boolean;
    purchasePrice: number;
}

interface ProjectLeistungenTabProps {
    projectId: string;
    organizationId: string;
    initialSections: any[];
    onSaved: () => void;
    onOpenRates: () => void;
}

export default function ProjectLeistungenTab({ projectId, organizationId, initialSections, onSaved, onOpenRates }: ProjectLeistungenTabProps) {
    const { t } = useTranslation();
    const [sections, setSections] = useState<WizardSection[]>([]);
    const [saving, setSaving] = useState(false);
    const [isPositionModalOpen, setIsPositionModalOpen] = useState(false);
    const [editingPosition, setEditingPosition] = useState<{ sIdx: number; pIdx: number; data: WizardPosition } | null>(null);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);

    // Ungespeicherte Eingaben nie durch ein Live-Update überschreiben.
    const [dirty, setDirty] = useState(false);
    const dirtyRef = useRef(false);
    const loaded = useRef<{ sections: string[]; positions: string[] }>({ sections: [], positions: [] });
    const markDirty = (v: boolean) => { dirtyRef.current = v; setDirty(v); };

    useEffect(() => {
        if (dirtyRef.current) return;
        const mapped = mapSections(initialSections);
        loaded.current = { sections: mapped.map(s => s.id), positions: mapped.flatMap(s => s.positions.map(p => p.id)) };
        setSections(mapped);
    }, [initialSections]);

    const edit = (next: WizardSection[]) => { markDirty(true); setSections(next); };

    const mapSections = (raw: any[]): WizardSection[] =>
        (raw || []).map((s: any) => ({
            id: s.id,
            title: s.title || '',
            description: s.description || '',
            positions: (s.positions || [])
                .sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
                .map((p: any) => ({
                    id: p.id,
                    title: p.title || '',
                    description: p.description || '',
                    quantity: p.quantity || 0,
                    unit: p.unit || 'Stunden',
                    unitPrice: p.unit_price || 0,
                    isExternal: p.is_external || false,
                    purchasePrice: p.purchase_price || 0,
                })),
        }));

    const addSection = () => {
        edit([...sections, { id: 'TEMP_' + Date.now(), title: '', description: '', positions: [] }]);
    };

    const removeSection = (index: number) => {
        const next = [...sections];
        next.splice(index, 1);
        edit(next);
    };

    const duplicateSection = (index: number) => {
        const copy: WizardSection = {
            ...JSON.parse(JSON.stringify(sections[index])),
            id: 'TEMP_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
            title: `${sections[index].title} (${t('calc.copy')})`,
            positions: sections[index].positions.map((p) => ({
                ...JSON.parse(JSON.stringify(p)),
                id: 'TEMP_POS_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
            })),
        };
        const next = [...sections];
        next.splice(index + 1, 0, copy);
        edit(next);
    };

    const updateSection = (index: number, field: keyof WizardSection, value: any) => {
        const next = [...sections];
        (next[index] as any)[field] = value;
        edit(next);
    };

    const addPosition = (sectionIndex: number, isExternal = false) => {
        const next = [...sections];
        next[sectionIndex].positions.push({
            id: 'TEMP_POS_' + Date.now(),
            title: '',
            description: '',
            quantity: isExternal ? 1 : 0,
            unit: isExternal ? 'Pauschal' : 'Stunden',
            unitPrice: isExternal ? 0 : 100,
            isExternal,
            purchasePrice: 0,
        });
        edit(next);
    };

    const removePosition = (sectionIndex: number, posIndex: number) => {
        const next = [...sections];
        next[sectionIndex].positions.splice(posIndex, 1);
        edit(next);
    };

    const duplicatePosition = (sectionIndex: number, posIndex: number) => {
        const copy: WizardPosition = {
            ...JSON.parse(JSON.stringify(sections[sectionIndex].positions[posIndex])),
            id: 'TEMP_POS_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
            title: `${sections[sectionIndex].positions[posIndex].title} (${t('calc.copy')})`,
        };
        const next = [...sections];
        next[sectionIndex].positions.splice(posIndex + 1, 0, copy);
        edit(next);
    };

    const updatePosition = (sectionIndex: number, posIndex: number, field: keyof WizardPosition, value: any) => {
        const next = [...sections];
        (next[sectionIndex].positions[posIndex] as any)[field] = value;
        edit(next);
    };

    const handleSavePosition = (updatedPos: WizardPosition) => {
        if (!editingPosition) return;
        const next = [...sections];
        next[editingPosition.sIdx].positions[editingPosition.pIdx] = updatedPos;
        edit(next);
        setIsPositionModalOpen(false);
        setEditingPosition(null);
    };

    const handleImportCalculation = (importedSections: any[]) => {
        const next = [...sections];
        importedSections.forEach((importData) => {
            const mappedPositions = importData.positions.map((p: any) => ({
                id: 'TEMP_POS_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                title: p.title,
                description: p.description || '',
                quantity: p.quantity || 0,
                unit: p.unit || 'Stunden',
                unitPrice: p.unit_price || 0,
                isExternal: p.is_external || false,
                purchasePrice: p.purchase_price || 0,
            }));
            if (importData.isFullSection) {
                next.push({
                    id: 'TEMP_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    title: importData.title,
                    description: importData.description || '',
                    positions: mappedPositions,
                });
            } else if (next.length > 0) {
                next[next.length - 1].positions.push(...mappedPositions);
            } else {
                next.push({
                    id: 'TEMP_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    title: t('calc.imported'),
                    description: '',
                    positions: mappedPositions,
                });
            }
        });
        edit(next);
    };

    // Bestehende Zeilen behalten ihre ID: Rechnungen verweisen auf Positionen.
    // Gelöscht wird erst ganz am Ende, damit bei einem Abbruch nichts verloren geht.
    const handleSave = async () => {
        setSaving(true);
        const next: WizardSection[] = JSON.parse(JSON.stringify(sections));
        const isNew = (id: string) => id.startsWith('TEMP_');
        const save = async (table: string, id: string, row: Record<string, any>): Promise<string> => {
            const { data, error } = isNew(id)
                ? await supabase.from(table).insert([{ ...row, project_id: projectId, organization_id: organizationId }]).select('id').single()
                : await supabase.from(table).update(row).eq('id', id).select('id').single();
            if (error) throw error;
            return data.id;
        };
        const remove = async (table: string, ids: string[]) => {
            if (!ids.length) return;
            const { error } = await supabase.from(table).delete().in('id', ids);
            if (error) throw error;
        };

        try {
            for (const [i, s] of Array.from(next.entries())) {
                s.id = await save('project_sections', s.id, { title: s.title, description: s.description, order_index: i });
                for (const [j, p] of Array.from(s.positions.entries())) {
                    p.id = await save('project_positions', p.id, {
                        section_id: s.id, title: p.title, description: p.description,
                        quantity: p.quantity, unit: p.unit, unit_price: p.unitPrice,
                        is_external: p.isExternal, purchase_price: p.purchasePrice,
                        order_index: j, position_nr: `${i + 1}.${j + 1}`,
                    });
                }
            }
            const keptSections = next.map(s => s.id);
            const keptPositions = next.flatMap(s => s.positions.map(p => p.id));
            await remove('project_positions', loaded.current.positions.filter(id => !keptPositions.includes(id)));
            await remove('project_sections', loaded.current.sections.filter(id => !keptSections.includes(id)));

            loaded.current = { sections: keptSections, positions: keptPositions };
            setSections(next);
            markDirty(false);
            toast.success(t('calc.saved'));
            onSaved();
        } catch (e) {
            console.error('Error saving leistungen:', e);
            setSections(next); // schon angelegte Zeilen mit echter ID behalten → kein Duplikat beim nächsten Versuch
            toast.error(t('calc.saveError'));
        } finally {
            setSaving(false);
        }
    };

    const discard = () => {
        markDirty(false);
        setSections(mapSections(initialSections));
    };

    const all = sections.flatMap(s => s.positions);
    const net = all.reduce((sum, p) => sum + p.quantity * p.unitPrice, 0);
    const hours = all.reduce((sum, p) => sum + (p.isExternal ? 0 : p.unit === 'Stunden' ? p.quantity : p.unit === 'Tage' ? p.quantity * 8 : 0), 0);
    const external = all.filter(p => p.isExternal);
    const purchase = external.reduce((sum, p) => sum + p.quantity * p.purchasePrice, 0);
    const head = 'h-10 px-2 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';
    // Felder in der Tabelle sehen aus wie Text und werden erst beim Überfahren oder Fokus zu Feldern.
    const cell = 'w-full h-9 px-2 rounded-sm border border-transparent bg-transparent text-[13px] text-text-primary placeholder:text-text-placeholder hover:border-default focus:border-strong focus:bg-surface focus:outline-none focus:ring-0';

    return (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
            <div className="space-y-6 min-w-0">
                {sections.map((section, sIdx) => {
                    const hasExternal = section.positions.some(p => p.isExternal);
                    return (
                        <section key={section.id} className="card">
                            <div className="group flex items-start gap-3 px-5 pt-5 pb-3">
                                <div className="flex-1 min-w-0">
                                    <input className={`${cell} !text-[16px] font-semibold`} placeholder={t('calc.groupTitle')} aria-label={t('calc.groupTitle')} value={section.title} onChange={e => updateSection(sIdx, 'title', e.target.value)} />
                                    <textarea rows={Math.min(6, (section.description || '').split('\n').length)} className={`${cell} !h-auto py-2 !text-text-muted resize-none`} placeholder={t('calc.groupText')} aria-label={t('calc.groupText')} value={section.description} onChange={e => updateSection(sIdx, 'description', e.target.value)} />
                                </div>
                                <span className="flex pt-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                    <button type="button" onClick={() => duplicateSection(sIdx)} className="side-icon-btn !w-8 !h-8" title={t('calc.duplicate')} aria-label={`${section.title}: ${t('calc.duplicate')}`}><Copy size={14} /></button>
                                    <button type="button" onClick={() => removeSection(sIdx)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={`${section.title}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                                </span>
                                <span className="h-9 flex items-center pr-2 text-[14px] font-semibold tabular-nums whitespace-nowrap text-text-primary">{eur(section.positions.reduce((sum, p) => sum + p.quantity * p.unitPrice, 0))}</span>
                            </div>

                            {section.positions.length > 0 && (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[640px] text-left text-[13px]">
                                        <thead>
                                            <tr className="border-y border-default">
                                                <th className={`${head} !pl-7`}>{t('calc.service')}</th>
                                                <th className={`${head} w-20 text-right`}>{t('calc.quantity')}</th>
                                                <th className={`${head} w-28`}>{t('calc.unit')}</th>
                                                {hasExternal && <th className={`${head} w-24 text-right`}>{t('calc.purchase')}</th>}
                                                <th className={`${head} w-24 text-right`}>{t('calc.price')}</th>
                                                <th className={`${head} w-28 text-right !pr-7`}>{t('calc.total')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {section.positions.map((pos, pIdx) => {
                                                const number = (key: 'quantity' | 'unitPrice' | 'purchasePrice', label: string) => (
                                                    <input type="number" step="any" className={`${cell} text-right tabular-nums`} aria-label={`${pos.title}: ${label}`} value={pos[key]} onChange={e => updatePosition(sIdx, pIdx, key, parseFloat(e.target.value) || 0)} />
                                                );
                                                return (
                                                    <tr key={pos.id} className="group h-14 border-b border-subtle">
                                                        <td className="pl-5 pr-2">
                                                            <div className="flex items-center gap-2">
                                                                <div className="flex-1 min-w-0">
                                                                    <input className={`${cell} !text-[14px] font-medium`} placeholder={t('calc.service')} aria-label={t('calc.service')} value={pos.title} onChange={e => updatePosition(sIdx, pIdx, 'title', e.target.value)} />
                                                                    {pos.description && <button type="button" onClick={() => { setEditingPosition({ sIdx, pIdx, data: pos }); setIsPositionModalOpen(true); }} className="block w-full max-w-[420px] truncate px-2 pb-2 -mt-0.5 text-left text-[12px] text-text-muted" title={pos.description}>{pos.description}</button>}
                                                                </div>
                                                                {pos.isExternal && <span className="badge badge-default">{t('calc.externalShort')}</span>}
                                                                <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                                    <button type="button" onClick={() => { setEditingPosition({ sIdx, pIdx, data: pos }); setIsPositionModalOpen(true); }} className="side-icon-btn !w-7 !h-7" title={t('common.edit')} aria-label={`${pos.title}: ${t('common.edit')}`}><Pencil size={13} /></button>
                                                                    <button type="button" onClick={() => duplicatePosition(sIdx, pIdx)} className="side-icon-btn !w-7 !h-7" title={t('calc.duplicate')} aria-label={`${pos.title}: ${t('calc.duplicate')}`}><Copy size={13} /></button>
                                                                    <button type="button" onClick={() => removePosition(sIdx, pIdx)} className="side-icon-btn !w-7 !h-7" title={t('common.delete')} aria-label={`${pos.title}: ${t('common.delete')}`}><Trash2 size={13} /></button>
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td>{number('quantity', t('calc.quantity'))}</td>
                                                        <td>
                                                            <select className={`${cell} cursor-pointer`} aria-label={`${pos.title}: ${t('calc.unit')}`} value={pos.unit} onChange={e => updatePosition(sIdx, pIdx, 'unit', e.target.value)}>
                                                                {UNITS.map(u => <option key={u.value} value={u.value}>{t(u.label)}</option>)}
                                                                {!UNITS.some(u => u.value === pos.unit) && <option value={pos.unit}>{pos.unit}</option>}
                                                            </select>
                                                        </td>
                                                        {hasExternal && <td>{pos.isExternal && number('purchasePrice', t('calc.purchase'))}</td>}
                                                        <td>{number('unitPrice', t('calc.price'))}</td>
                                                        <td className="pl-2 pr-7 text-right tabular-nums whitespace-nowrap font-semibold text-text-primary">{eur(pos.quantity * pos.unitPrice)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            <div className="flex gap-6 px-7 py-4 text-[13px] text-text-secondary">
                                <button type="button" onClick={() => addPosition(sIdx)} className="hover:text-text-primary hover:underline">{t('calc.addService')}</button>
                                <button type="button" onClick={() => addPosition(sIdx, true)} className="hover:text-text-primary hover:underline">{t('calc.addExternal')}</button>
                            </div>
                        </section>
                    );
                })}

                {!sections.length && <div className="card empty-state"><p className="empty-state-title">{t('calc.empty')}</p></div>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={addSection} className="btn-secondary">{t('calc.addGroup')}</button>
                    <button type="button" onClick={() => setIsImportModalOpen(true)} className="btn-ghost px-4">{t('calc.import')}</button>
                    <button type="button" onClick={onOpenRates} className="btn-ghost px-4">{t('project.rates')}</button>
                </div>
            </div>

            <SummaryCard
                title={t('calc.sum')} amount={net} sub={t('calc.netSub')}
                badge={dirty && <span className="badge badge-warning">{t('docs.unsaved')}</span>}
                facts={[
                    ...(hours ? [[t('calc.units.hours'), `${new Intl.NumberFormat('de-AT', { maximumFractionDigits: 2 }).format(hours)} h`] as [string, string]] : []),
                    ...(external.length ? [[t('calc.purchaseTotal'), eur(purchase)], [t('calc.grossProfit'), eur(net - purchase)]] as [string, string][] : []),
                ]}
            >
                {dirty && <>
                    <button type="button" onClick={handleSave} disabled={saving} className="btn-dark w-full">{t('common.save')}</button>
                    <button type="button" onClick={discard} disabled={saving} className="btn-ghost w-full min-h-[36px]">{t('docs.discard')}</button>
                </>}
            </SummaryCard>

            <PositionEditModal isOpen={isPositionModalOpen} onClose={() => { setIsPositionModalOpen(false); setEditingPosition(null); }} onSave={handleSavePosition} position={editingPosition?.data || null} />
            <CalculationImportModal isOpen={isImportModalOpen} onClose={() => setIsImportModalOpen(false)} onImport={handleImportCalculation} currentProjectId={projectId} />
        </div>
    );
}
