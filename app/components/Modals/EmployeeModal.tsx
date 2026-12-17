import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Trash2 } from 'lucide-react';
import { Employee } from '../../types';

interface EmployeeModalProps {
    isOpen: boolean;
    employee: Employee | null;
    onClose: () => void;
    onSave: (name: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}

export default function EmployeeModal({ isOpen, employee, onClose, onSave, onDelete }: EmployeeModalProps) {
    const { t } = useTranslation();
    const [name, setName] = useState('');

    useEffect(() => {
        if (isOpen) {
            setName(employee ? employee.name : '');
        }
    }, [isOpen, employee]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/40 z-[80] flex items-center justify-center p-4">
            <div className="bg-surface border border-default rounded-2xl w-full max-w-sm p-6 shadow-lg animate-in zoom-in-95 duration-200">
                <div className="flex justify-between items-center mb-6"><h2 className="text-[20px] font-semibold text-text-primary">{employee ? 'Mitarbeiter bearbeiten' : 'Neuer Mitarbeiter'}</h2><button aria-label={t('common.close')} onClick={onClose}><X size={20} className="text-text-muted hover:text-text-primary" /></button></div>
                <div className="space-y-4">
                    <div><label className="text-xs font-semibold text-text-secondary uppercase">Name</label><input autoFocus type="text" className="input-field mt-1" value={name} onChange={(e) => setName(e.target.value)} /></div>
                    <div className="pt-2 flex gap-3">{employee && <button aria-label={t('common.delete')} onClick={() => onDelete(employee.id)} className="p-2.5 rounded-sm border border-danger-border text-danger-text hover:bg-danger-subtle dark:border-danger-border dark:hover:bg-danger-subtle"><Trash2 size={16} /></button>}<button onClick={() => onSave(name)} className="flex-1 py-2.5 rounded-2xl bg-action text-action-text text-sm font-medium hover:opacity-90 shadow-lg">Speichern</button></div>
                </div>
            </div>
        </div>
    );
}
