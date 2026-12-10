import React, { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Plus, X, Copy, Save, Edit2, Download, PackageOpen } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import PositionEditModal from '../Modals/PositionEditModal';
import CalculationImportModal from '../Modals/CalculationImportModal';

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
}

export default function ProjectLeistungenTab({ projectId, organizationId, initialSections, onSaved }: ProjectLeistungenTabProps) {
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

    const calculateTotal = () =>
        sections.reduce((sum, s) => sum + s.positions.reduce((ps, p) => ps + p.quantity * p.unitPrice, 0), 0);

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
            title: `${sections[index].title} (Kopie)`,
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

    const addPosition = (sectionIndex: number) => {
        const next = [...sections];
        next[sectionIndex].positions.push({
            id: 'TEMP_POS_' + Date.now(),
            title: '',
            description: '',
            quantity: 0,
            unit: 'Stunden',
            unitPrice: 100,
            isExternal: false,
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
            title: `${sections[sectionIndex].positions[posIndex].title} (Kopie)`,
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
                    title: `${importData.title} (Imported)`,
                    description: importData.description || '',
                    positions: mappedPositions,
                });
            } else if (next.length > 0) {
                next[next.length - 1].positions.push(...mappedPositions);
            } else {
                next.push({
                    id: 'TEMP_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    title: 'Importierte Positionen',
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
            toast.success('Kalkulation gespeichert.');
            onSaved();
        } catch (e) {
            console.error('Error saving leistungen:', e);
            setSections(next); // schon angelegte Zeilen mit echter ID behalten → kein Duplikat beim nächsten Versuch
            toast.error('Kalkulation konnte nicht vollständig gespeichert werden. Bitte erneut versuchen.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-6 pb-10">
            <div className="flex justify-between items-end">
                <div>
                    <button
                        onClick={() => setIsImportModalOpen(true)}
                        className="btn-secondary bg-surface"
                    >
                        <Download size={14} strokeWidth={2.5} /> Importieren
                    </button>
                </div>
                <div className="text-right">
                    <div className="text-[12px] text-text-muted">Gesamt netto</div>
                    <div className="text-2xl font-bold text-text-primary">
                        {calculateTotal().toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}
                    </div>
                </div>
            </div>

            <div className="space-y-6">
                {sections.map((section, sIdx) => (
                    <div key={section.id} className="card">
                        <div className="px-6 py-5 border-b border-default flex gap-4 items-start group">
                            <div className="flex-1 space-y-2">
                                <input
                                    type="text"
                                    className="w-full bg-transparent border-none p-0 text-[15px] font-semibold text-text-primary placeholder:text-text-placeholder focus:ring-0"
                                    placeholder="Sektion Titel (z.B. Konzeption)"
                                    value={section.title}
                                    onChange={(e) => updateSection(sIdx, 'title', e.target.value)}
                                />
                                <textarea
                                    className="w-full bg-transparent border-none p-0 text-[13px] text-text-muted placeholder:text-text-placeholder focus:ring-0 resize-none"
                                    placeholder="Beschreibung / Vertragstext für diesen Abschnitt..."
                                    rows={1}
                                    value={section.description}
                                    onChange={(e) => updateSection(sIdx, 'description', e.target.value)}
                                />
                            </div>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                                <button
                                    onClick={() => duplicateSection(sIdx)}
                                    className="p-2 text-text-placeholder hover:text-accent transition"
                                    title="Sektion duplizieren"
                                >
                                    <Copy size={16} />
                                </button>
                                <button
                                    onClick={() => removeSection(sIdx)}
                                    className="p-2 text-text-placeholder hover:text-danger transition"
                                    title="Sektion löschen"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </div>

                        <div className="px-5 py-3 overflow-x-auto">
                            <table className="w-full min-w-[820px] text-[13px]">
                                <thead className="text-[11px] text-text-muted uppercase font-semibold border-b border-default">
                                    <tr>
                                        <th className="text-left py-2 pl-2 w-12">Pos.</th>
                                        <th className="text-left py-2 w-1/3">Leistung</th>
                                        <th className="text-left py-2">Beschreibung</th>
                                        <th className="text-right py-2 w-20">Menge</th>
                                        <th className="text-left py-2 w-24 pl-2">Einheit</th>
                                        <th className="text-right py-2 w-24">EK (€)</th>
                                        <th className="text-right py-2 w-24">VK (€)</th>
                                        <th className="text-right py-2 w-24">Gesamt</th>
                                        <th className="w-8"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-subtle)]">
                                    {section.positions.map((pos, pIdx) => (
                                        <tr key={pos.id} className="group hover:bg-subtle/50">
                                            <td className="py-2 pl-2">
                                                <div className="flex flex-col items-start gap-1">
                                                    <span className="text-text-placeholder tabular-nums text-xs">{sIdx + 1}.{pIdx + 1}</span>
                                                    {pos.isExternal && (
                                                        <span className="flex items-center gap-0.5 text-[9px] font-bold text-warning-text bg-warning-subtle px-1.5 py-0.5 rounded-md leading-none">
                                                            <PackageOpen size={8} /> FL
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-2">
                                                <input
                                                    type="text"
                                                    className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded font-medium"
                                                    placeholder="Leistung..."
                                                    value={pos.title}
                                                    onChange={(e) => updatePosition(sIdx, pIdx, 'title', e.target.value)}
                                                />
                                            </td>
                                            <td className="py-2">
                                                <input
                                                    type="text"
                                                    className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded text-text-muted"
                                                    placeholder="Details..."
                                                    value={pos.description}
                                                    onChange={(e) => updatePosition(sIdx, pIdx, 'description', e.target.value)}
                                                />
                                            </td>
                                            <td className="py-2 text-right">
                                                <input
                                                    type="number"
                                                    className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded text-right tabular-nums"
                                                    value={pos.quantity}
                                                    onChange={(e) => updatePosition(sIdx, pIdx, 'quantity', parseFloat(e.target.value) || 0)}
                                                />
                                            </td>
                                            <td className="py-2 pl-2">
                                                <select
                                                    className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded text-xs"
                                                    value={pos.unit}
                                                    onChange={(e) => updatePosition(sIdx, pIdx, 'unit', e.target.value)}
                                                >
                                                    <option>Stunden</option>
                                                    <option>Tage</option>
                                                    <option>Pauschal</option>
                                                    <option>Stk.</option>
                                                </select>
                                            </td>
                                            {/* EK — only editable for Fremdleistungen */}
                                            <td className="py-2 text-right">
                                                {pos.isExternal ? (
                                                    <input
                                                        type="number"
                                                        className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded text-right tabular-nums"
                                                        value={pos.purchasePrice}
                                                        onChange={(e) => updatePosition(sIdx, pIdx, 'purchasePrice', parseFloat(e.target.value) || 0)}
                                                        placeholder="0"
                                                    />
                                                ) : (
                                                    <span className="text-text-placeholder/30 text-xs">—</span>
                                                )}
                                            </td>
                                            {/* VK */}
                                            <td className="py-2 text-right">
                                                <input
                                                    type="number"
                                                    className="w-full bg-transparent border-none p-1 focus:bg-surface focus:ring-1 focus:ring-accent rounded text-right tabular-nums"
                                                    value={pos.unitPrice}
                                                    onChange={(e) => updatePosition(sIdx, pIdx, 'unitPrice', parseFloat(e.target.value) || 0)}
                                                />
                                            </td>
                                            <td className="py-2 text-right font-medium text-text-primary">
                                                {(pos.quantity * pos.unitPrice).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                                            </td>
                                            <td className="py-2 px-1 text-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                                                <div className="flex items-center justify-center gap-1">
                                                    <button
                                                        onClick={() => {
                                                            setEditingPosition({ sIdx, pIdx, data: pos });
                                                            setIsPositionModalOpen(true);
                                                        }}
                                                        className="text-text-placeholder hover:text-accent"
                                                        title="Position bearbeiten"
                                                    >
                                                        <Edit2 size={13} />
                                                    </button>
                                                    <button
                                                        onClick={() => duplicatePosition(sIdx, pIdx)}
                                                        className="text-text-placeholder hover:text-accent"
                                                        title="Position duplizieren"
                                                    >
                                                        <Copy size={13} />
                                                    </button>
                                                    <button
                                                        onClick={() => removePosition(sIdx, pIdx)}
                                                        className="text-text-placeholder hover:text-danger"
                                                        title="Position löschen"
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <button
                                onClick={() => addPosition(sIdx)}
                                className="mt-2 text-[13px] text-text-muted hover:text-text-primary flex items-center gap-2 py-2 px-1 transition-colors"
                            >
                                <Plus size={12} /> Position hinzufügen
                            </button>
                        </div>
                    </div>
                ))}

                <button
                    onClick={addSection}
                    className="w-full py-4 border border-dashed border-strong rounded-2xl text-[13px] text-text-muted hover:text-text-primary transition-colors flex items-center justify-center gap-2"
                >
                    <Plus size={15} /> Neue Sektion hinzufügen
                </button>
            </div>

            {dirty && (
                <div className="sticky bottom-6 z-10 flex items-center justify-between gap-4 px-5 py-3 rounded-2xl" style={{ background: 'var(--ink-surface)', color: 'var(--ink-text)', boxShadow: 'var(--shadow-lg)' }}>
                    <span className="text-[13px]">Nicht gespeicherte Änderungen</span>
                    <button onClick={handleSave} disabled={saving} className="btn-create">
                        <Save size={15} /> {saving ? 'Speichert …' : 'Speichern'}
                    </button>
                </div>
            )}

            <PositionEditModal
                isOpen={isPositionModalOpen}
                onClose={() => {
                    setIsPositionModalOpen(false);
                    setEditingPosition(null);
                }}
                onSave={handleSavePosition}
                position={editingPosition?.data || null}
            />

            <CalculationImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onImport={handleImportCalculation}
                currentProjectId={projectId}
            />
        </div>
    );
}
