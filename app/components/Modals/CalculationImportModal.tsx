import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Search } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Project } from '../../types';
import { eur } from '../Projects/documentTabShared';
import Checkbox from '../UI/Checkbox';
import Dialog from '../UI/Dialog';

interface CalculationImportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onImport: (items: any[]) => void;
    currentProjectId?: string;
}

export default function CalculationImportModal({ isOpen, onClose, onImport, currentProjectId }: CalculationImportModalProps) {
    const { t } = useTranslation();
    const [projects, setProjects] = useState<Project[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(false);
    const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
    const [sourceData, setSourceData] = useState<any[]>([]);
    const [selectedItems, setSelectedItems] = useState<{ type: 'section' | 'position', id: string }[]>([]);

    useEffect(() => {
        if (isOpen) {
            fetchProjects();
            setSelectedProjectId(null); setSourceData([]); setSelectedItems([]); setSearchTerm('');
        }
    }, [isOpen]);

    const fetchProjects = async () => {
        setLoading(true);
        const { data } = await supabase
            .from('projects')
            .select('*, clients(name)')
            .neq('id', currentProjectId || '')
            .order('created_at', { ascending: false });
        if (data) setProjects(data);
        setLoading(false);
    };

    const fetchProjectDetails = async (projectId: string) => {
        setLoading(true);
        setSelectedProjectId(projectId);
        setSelectedItems([]);
        setSourceData([]);
        const { data, error } = await supabase
            .from('project_sections')
            .select('*, positions:project_positions(*)')
            .eq('project_id', projectId)
            .order('order_index', { ascending: true });
        if (error) toast.error(t('calc.loadError'));
        if (data) setSourceData(data.map(s => ({ ...s, positions: [...(s.positions || [])].sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0)) })));
        setLoading(false);
    };

    const toggleItem = (type: 'section' | 'position', id: string, section?: any) => {
        if (type === 'section') {
            const isSelected = selectedItems.some(i => i.id === id && i.type === 'section');
            if (isSelected) {
                // Deselect section and all its positions
                const posIds = section.positions?.map((p: any) => p.id) || [];
                setSelectedItems(prev => prev.filter(i => i.id !== id && !posIds.includes(i.id)));
            } else {
                // Select section and all its positions
                const newItems: { type: 'section' | 'position', id: string }[] = [{ type: 'section' as const, id }];
                section.positions?.forEach((p: any) => {
                    if (!selectedItems.some(si => si.id === p.id)) {
                        newItems.push({ type: 'position' as const, id: p.id });
                    }
                });
                setSelectedItems(prev => [...prev, ...newItems]);
            }
        } else {
            const isSelected = selectedItems.some(i => i.id === id && i.type === 'position');
            if (isSelected) {
                setSelectedItems(prev => prev.filter(i => i.id !== id));
            } else {
                setSelectedItems(prev => [...prev, { type: 'position', id }]);
            }
        }
    };

    const handleImport = () => {
        const itemsToImport: any[] = [];

        sourceData.forEach(section => {
            const sectionSelected = selectedItems.some(i => i.id === section.id && i.type === 'section');
            const selectedPosIds = selectedItems.filter(i => i.type === 'position').map(i => i.id);
            const selectedPositions = section.positions?.filter((p: any) => selectedPosIds.includes(p.id)) || [];

            if (sectionSelected || selectedPositions.length > 0) {
                itemsToImport.push({
                    ...section,
                    positions: selectedPositions,
                    isFullSection: sectionSelected
                });
            }
        });

        onImport(itemsToImport);
        onClose();
    };

    if (!isOpen) return null;

    const query = searchTerm.trim().toLowerCase();
    const found = projects.filter(p => [p.title, p.clients?.name, p.job_number].some(x => x?.toLowerCase().includes(query)));
    const has = (id: string) => selectedItems.some(i => i.id === id);
    const count = selectedItems.filter(i => i.type === 'position').length;

    return (
        <Dialog
            title={t('calc.importTitle')} onClose={onClose} onSubmit={() => { if (selectedItems.length) handleImport(); }} width={860} className="!px-0 !pb-0 !overflow-hidden flex"
            footer={<>
                <button type="button" onClick={onClose} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={!selectedItems.length} className="btn-dark disabled:opacity-40">{count ? t('calc.importCount', { count }) : t('calc.import')}</button>
            </>}
        >
            <div className="w-[300px] h-[58vh] shrink-0 flex flex-col border-r border-default">
                <div className="relative px-5 pb-4">
                    <Search size={15} className="absolute left-8 top-[11px] text-text-muted pointer-events-none" />
                    <input autoFocus className="input-field !pl-9" placeholder={t('calc.searchProject')} aria-label={t('calc.searchProject')} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                </div>
                <div className="flex-1 overflow-y-auto px-3 pb-4">
                    {found.map(p => (
                        <button key={p.id} type="button" onClick={() => fetchProjectDetails(p.id)} aria-pressed={selectedProjectId === p.id} className={`w-full px-3 py-2.5 rounded-sm text-left transition-colors ${selectedProjectId === p.id ? 'bg-hover' : 'hover:bg-hover'}`}>
                            <span className="block truncate text-[14px] font-medium text-text-primary">{p.title}</span>
                            <span className="block truncate text-[12px] text-text-muted">{[p.clients?.name, p.job_number].filter(Boolean).join(' · ')}</span>
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex-1 min-w-0 h-[58vh] overflow-y-auto px-5 pb-5">
                {!sourceData.length && <p className="py-20 text-center text-[13px] text-text-muted">{t(loading ? 'common.loading' : selectedProjectId ? 'calc.importEmpty' : 'calc.importChoose')}</p>}
                {sourceData.map(section => (
                    <div key={section.id} className="mb-5">
                        <button type="button" role="checkbox" aria-checked={has(section.id)} onClick={() => toggleItem('section', section.id, section)} className="w-full flex items-center gap-3 min-h-[44px] px-2 rounded-sm text-left hover:bg-hover">
                            <Checkbox checked={has(section.id)} /><span className="text-[14px] font-semibold text-text-primary">{section.title || t('calc.untitled')}</span>
                        </button>
                        {section.positions.map((pos: any) => (
                            <button key={pos.id} type="button" role="checkbox" aria-checked={has(pos.id)} onClick={() => toggleItem('position', pos.id)} className="w-full flex items-center gap-3 min-h-[40px] pl-9 pr-2 rounded-sm text-left text-[13px] hover:bg-hover">
                                <Checkbox checked={has(pos.id)} />
                                <span className="flex-1 min-w-0 truncate text-text-primary">{pos.title || t('calc.untitled')}</span>
                                <span className="tabular-nums text-text-muted">{eur((pos.quantity || 0) * (pos.unit_price || 0))}</span>
                            </button>
                        ))}
                    </div>
                ))}
            </div>
        </Dialog>
    );
}
