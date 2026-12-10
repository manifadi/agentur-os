import React, { useState, useEffect } from 'react';
import { Department } from '../../types';
import { supabase } from '../../supabaseClient';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmModal from '../Modals/ConfirmModal';
import { SettingsSection } from './settingsUi';

interface Props {
    departments: Department[];
    organizationId: string;
    onUpdate: () => void;
}

// Eine Abteilungs-Zeile mit Inline-Umbenennung (speichert bei Blur/Enter).
function DeptRow({ dept, onRename, onDelete }: {
    dept: Department;
    onRename: (id: string, name: string) => Promise<void>;
    onDelete: (dept: Department) => void;
}) {
    const { t } = useTranslation();
    const [name, setName] = useState(dept.name);
    const [saving, setSaving] = useState(false);

    useEffect(() => { setName(dept.name); }, [dept.name]);

    const commit = async () => {
        const trimmed = name.trim();
        if (!trimmed || trimmed === dept.name) { setName(dept.name); return; }
        setSaving(true);
        await onRename(dept.id, trimmed);
        setSaving(false);
    };

    return (
        <div className="group flex items-center gap-2 min-h-[52px] border-t border-subtle first:border-0">
            <input
                className="input-field flex-1 -ml-3 !border-transparent hover:!border-strong focus:!border-strong"
                aria-label={t('settings.department')}
                value={name}
                disabled={saving}
                onChange={e => setName(e.target.value)}
                onBlur={commit}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
            <button type="button" onClick={() => onDelete(dept)} className="side-icon-btn !w-8 !h-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" title={t('common.delete')} aria-label={`${dept.name}: ${t('common.delete')}`}><Trash2 size={15} /></button>
        </div>
    );
}

export default function AdminDepartmentManagement({ departments, organizationId, onUpdate }: Props) {
    const { t } = useTranslation();
    const [newName, setNewName] = useState('');
    const [adding, setAdding] = useState(false);
    const [toDelete, setToDelete] = useState<Department | null>(null);

    const sorted = [...departments].sort((a, b) => a.name.localeCompare(b.name, 'de'));

    const handleAdd = async () => {
        const name = newName.trim();
        if (!name) return;
        if (sorted.some(d => d.name.toLowerCase() === name.toLowerCase())) {
            toast.warning(t('settings.dept.exists'));
            return;
        }
        setAdding(true);
        const { error } = await supabase.from('departments').insert([{ name, organization_id: organizationId }]);
        setAdding(false);
        if (error) { toast.error(t('settings.saveError')); return; }
        setNewName('');
        onUpdate();
    };

    const handleRename = async (id: string, name: string) => {
        const { error } = await supabase.from('departments').update({ name }).eq('id', id);
        if (error) { toast.error(t('settings.saveError')); return; }
        onUpdate();
    };

    const handleDelete = async () => {
        if (!toDelete) return;
        const dept = toDelete;
        setToDelete(null);
        // Zuweisungen lösen, damit kein FK-Konflikt entsteht.
        await supabase.from('employees').update({ department_id: null }).eq('department_id', dept.id);
        const { error } = await supabase.from('departments').delete().eq('id', dept.id);
        if (error) { toast.error(t('settings.saveError')); return; }
        toast.success(t('settings.dept.deleted', { name: dept.name }));
        onUpdate();
    };

    return (
        <SettingsSection title={t('settings.departments')}>
            {sorted.map(d => <DeptRow key={d.id} dept={d} onRename={handleRename} onDelete={setToDelete} />)}
            <form onSubmit={e => { e.preventDefault(); handleAdd(); }} className="flex gap-2 mt-5">
                <input className="input-field flex-1" value={newName} onChange={e => setNewName(e.target.value)} placeholder={t('settings.dept.new')} aria-label={t('settings.dept.new')} />
                <button type="submit" disabled={!newName.trim() || adding} className="btn-dark shrink-0">{t('common.add')}</button>
            </form>

            {toDelete && (
                <ConfirmModal
                    isOpen={true}
                    title={t('settings.dept.deleteTitle', { name: toDelete.name })}
                    message={t('settings.dept.deleteText')}
                    onConfirm={handleDelete}
                    onCancel={() => setToDelete(null)}
                    type="danger"
                    confirmText={t('common.delete')}
                />
            )}
        </SettingsSection>
    );
}
