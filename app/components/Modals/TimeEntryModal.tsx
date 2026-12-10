import React, { useState, useEffect, useMemo } from 'react';
import { X, Calendar, Search, Check, AlertCircle, AlertTriangle } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Project, Employee, TimeEntry } from '../../types';
import ConfirmModal from './ConfirmModal';
import { isoLocal } from '../../utils/date';
import { toast } from 'sonner';
import { celebrateTimeLogged } from '../../lib/celebrateTimeLogged';

interface TimeEntryModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: Employee;
    projects: Project[];
    preselectedProject?: Project;
    entryToEdit?: TimeEntry | null; // NEW
    defaultDate?: Date; // NEW
    onEntryCreated: () => void;
    /** Vorgeschlagene Stunden, z.B. aus dem Projekt-Timer. */
    prefillHours?: number;
    /** Vorgeschlagene Beschreibung, z.B. der Titel eines Termins. */
    prefillDescription?: string;
    /** Zusätzliche Aktion im Fuß, z.B. Timer verwerfen. */
    secondaryAction?: { label: string; onClick: () => void };
}

export default function TimeEntryModal({ isOpen, onClose, currentUser, projects, preselectedProject, onEntryCreated, entryToEdit, defaultDate, prefillHours, prefillDescription, secondaryAction }: TimeEntryModalProps) {
    const [projectId, setProjectId] = useState('');
    const [agencyPositionId, setAgencyPositionId] = useState<string | null>(null); // NEW: Agency Position ID
    const [agencyPositionTitle, setAgencyPositionTitle] = useState<string>(''); // For debug display
    const [description, setDescription] = useState('');
    const [descError, setDescError] = useState(false);
    const [hours, setHours] = useState('');
    const [date, setDate] = useState(isoLocal(new Date()));
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [confirmConfig, setConfirmConfig] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        type: 'danger' | 'info' | 'warning' | 'success';
    }>({
        isOpen: false,
        title: '',
        message: '',
        type: 'danger'
    });

    // Search State
    const [searchTerm, setSearchTerm] = useState('');
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setDescError(false);
            // EDIT MODE
            if (entryToEdit) {
                setProjectId(entryToEdit.project_id);
                setSearchTerm(entryToEdit.projects ? `${entryToEdit.projects.job_number} • ${entryToEdit.projects.title}` : '');
                setAgencyPositionId(entryToEdit.agency_position_id || null);
                // We don't have position title in entryToEdit usually unless joined, but we can fetch or just leave empty for now?
                // Actually the page query joins positions (contract not agency).
                // Agency position lookup might be needed if we want to show it correctly.
                // For now, let's keep it simple: assume user role is enough or just re-fetch if needed.
                // But wait, if editing, we shouldn't change agency position logic unless user changes it?
                // The current logic fetches based on USER job title.
                // Let's stick to user job title logic for now, or use what's in DB if we had it joined.
                // The page fetches `positions` (contract) but not `agency_positions` joined?
                // The page query: `projects ( title, job_number, clients ( name ) ), positions ( title )` -> positions is contract position.
                // We should probably rely on User Job Title for now as the modal does.

                setDescription(entryToEdit.description || '');
                setHours(String(entryToEdit.hours));
                setDate(entryToEdit.date);
            }
            // PRESELECT PROJECT MODE
            else if (preselectedProject) {
                setProjectId(preselectedProject.id);
                setSearchTerm(`${preselectedProject.job_number} • ${preselectedProject.title}`);
                resetForm();
            }
            // DEFAULT NEW MODE
            else {
                setProjectId('');
                setSearchTerm('');
                resetForm();
            }

            // Always check user position (or should we respect saved pos if editing?)
            // If editing, ideally we prefer the saved one. But we don't have it joined easily.
            // Let's assume the user is the same.
            if (currentUser.job_title) {
                fetchAndSetAgencyPosition(currentUser.job_title);
            }
        }
    }, [isOpen, preselectedProject, currentUser, entryToEdit, defaultDate]);

    const resetForm = () => {
        setAgencyPositionId(null);
        setAgencyPositionTitle('');
        setDescription(prefillDescription ?? '');
        setHours(prefillHours ? String(prefillHours) : '');
        setDate(defaultDate ? isoLocal(defaultDate) : isoLocal(new Date()));
    };

    // Helper to find the agency position ID based on user title
    const fetchAndSetAgencyPosition = async (title: string) => {
        // ... (Keep existing logic)
        try {
            const { data, error } = await supabase
                .from('agency_positions')
                .select('id, title')
                .ilike('title', title)
                .maybeSingle();

            if (data) {
                setAgencyPositionId(data.id);
                setAgencyPositionTitle(data.title);
            }
        } catch (err) { console.error(err); }
    };

    const filteredProjects = useMemo(() => {
        if (!searchTerm) return projects.slice(0, 10);
        const lower = searchTerm.toLowerCase();
        return projects
            .filter(p =>
                p.title.toLowerCase().includes(lower) ||
                p.job_number.toLowerCase().includes(lower) ||
                p.clients?.name?.toLowerCase().includes(lower) // Added Client Search
            )
            .slice(0, 10);
    }, [projects, searchTerm]);

    const handleSave = async () => {
        if (!currentUser) { toast.error('Sitzung ungültig. Bitte lade die Seite neu.'); return; }
        if (!projectId) { toast.error('Bitte wähle ein Projekt aus.'); return; }
        if (!hours) { toast.error('Bitte gib die Stundenanzahl ein.'); return; }
        if (!description.trim()) { setDescError(true); toast.error('Bitte gib eine Beschreibung ein.'); return; }
        setIsSubmitting(true);

        const payload = {
            project_id: projectId,
            position_id: null,
            agency_position_id: agencyPositionId || null,
            employee_id: currentUser.id,
            date: date,
            hours: Number(hours),
            description: description
        } as any;

        const project = projects.find(p => p.id === projectId);
        if (project?.organization_id) {
            payload.organization_id = project.organization_id;
        }

        let result;
        if (entryToEdit) {
            result = await supabase.from('time_entries').update(payload).eq('id', entryToEdit.id);
        } else {
            result = await supabase.from('time_entries').insert([payload]);
        }

        if (!result.error) {
            // Nur beim Neu-Erfassen feiern, nicht beim Bearbeiten.
            if (!entryToEdit) {
                celebrateTimeLogged(Number(hours));
            }
            onEntryCreated();
            onClose();
        } else {
            console.error('[TimeEntryModal] Error saving time entry:', result.error);
            setConfirmConfig({
                isOpen: true,
                title: 'Fehler beim Speichern',
                message: result.error.message || 'Ein unbekannter Fehler ist aufgetreten.',
                type: 'danger'
            });
        }
        setIsSubmitting(false);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
            <div className="bg-surface border border-default rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="px-5 py-4 border-b border-default flex justify-between items-center" style={{ background: 'var(--bg-subtle)' }}>
                    <h3 className="text-[17px] font-semibold" style={{ color: 'var(--text-primary)' }}>{entryToEdit ? 'Eintrag bearbeiten' : 'Stunden erfassen'}</h3>
                    <button onClick={onClose} className="btn-ghost">
                        <X size={18} />
                    </button>
                </div>

                <div className="p-6 space-y-5 overflow-y-auto">
                    {/* Project Search */}
                    <div className="relative">
                        <label className="section-header-label mb-2 block">Projekt</label>
                        <div className="relative">
                            <input
                                type="text"
                                className="w-full p-3 pl-10 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                placeholder="Projekt suchen (Nr oder Name)..."
                                value={searchTerm}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setIsDropdownOpen(true);
                                    if (!e.target.value) setProjectId('');
                                }}
                                onFocus={() => setIsDropdownOpen(true)}
                            />
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        </div>

                        {/* Dropdown Results */}
                        {isDropdownOpen && searchTerm && !projectId && (
                            <div className="absolute top-full left-0 right-0 mt-2 bg-surface rounded-xl shadow-xl border border-default max-h-60 overflow-y-auto z-50 divide-y divide-border-subtle">
                                {filteredProjects.length > 0 ? (
                                    filteredProjects.map(p => (
                                        <button
                                            key={p.id}
                                            onClick={() => {
                                                setProjectId(p.id);
                                                setSearchTerm(`${p.job_number} • ${p.title}`);
                                                setIsDropdownOpen(false);
                                            }}
                                            className="w-full text-left p-3 hover:bg-hover transition flex flex-col"
                                        >
                                            <span className="font-bold text-sm text-text-primary">{p.title}</span>
                                            <span className="text-xs text-text-secondary">{p.job_number} | {p.clients?.name}</span>
                                        </button>
                                    ))
                                ) : (
                                    <div className="p-4 text-center text-sm text-text-muted">Kein Projekt gefunden</div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Show Current User Position (Agency Position) - and Match Status */}
                    <div>
                        <label className="section-header-label mb-2 block">Meine Position (Intern)</label>
                        <div
                            className="p-3 border rounded-xl text-sm font-semibold flex justify-between items-center"
                            style={agencyPositionId ? {
                                background: 'var(--color-success-subtle)',
                                borderColor: 'var(--color-success-border)',
                                color: 'var(--color-success-text)'
                            } : {
                                background: 'var(--color-warning-subtle)',
                                borderColor: 'var(--color-warning-border)',
                                color: 'var(--color-warning-text)'
                            }}
                        >
                            <div className="flex flex-col">
                                <span>{currentUser.job_title || 'Keine Job-Bezeichnung im Profil'}</span>
                                {agencyPositionId && agencyPositionTitle !== currentUser.job_title && (
                                    <span className="text-[10px] font-normal opacity-70">Gematcht als: {agencyPositionTitle}</span>
                                )}
                            </div>
                            {agencyPositionId ? (
                                <span className="badge badge-success flex items-center gap-1">
                                    <Check size={10} /> ID gefunden
                                </span>
                            ) : (
                                <span className="badge badge-warning flex items-center gap-1">
                                    <AlertCircle size={10} /> Keine ID
                                </span>
                            )}
                        </div>
                        {!agencyPositionId && currentUser.job_title && (
                            <p className="text-[11px] mt-1.5 pl-1 flex items-start gap-1.5" style={{ color: 'var(--color-warning-text)' }}>
                                <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                                <span>"{currentUser.job_title}" wurde nicht in den Agentur-Positionen gefunden.</span>
                            </p>
                        )}
                    </div>

                    {/* Date & Hours */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="section-header-label mb-2 block">Datum</label>
                            <div className="relative">
                                <input
                                    type="date"
                                    className="w-full p-3 pl-10 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                />
                                <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                            </div>
                        </div>
                        <div>
                            <label className="section-header-label mb-2 block">Stunden</label>
                            <input
                                type="number"
                                step="0.25"
                                className="w-full p-3 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition"
                                placeholder="0.00"
                                value={hours}
                                onChange={(e) => setHours(e.target.value)}
                            />
                        </div>
                    </div>

                    {/* Description */}
                    <div>
                        <label className="section-header-label mb-2 block">Beschreibung <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                        <textarea
                            className="w-full p-3 bg-subtle border border-default text-text-primary rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent-subtle focus:border-accent transition min-h-[100px] resize-none"
                            style={{ borderColor: descError ? 'var(--color-danger)' : undefined }}
                            placeholder="Was hast du gemacht?"
                            value={description}
                            onChange={(e) => { setDescription(e.target.value); if (descError) setDescError(false); }}
                        />
                        {descError && <p className="text-xs mt-1.5 font-medium" style={{ color: 'var(--color-danger)' }}>Bitte gib eine Beschreibung ein.</p>}
                    </div>

                    <button
                        onClick={handleSave}
                        disabled={isSubmitting}
                        className="btn-primary w-full py-3 justify-center"
                    >
                        {isSubmitting
                            ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            : <Check size={16} />}
                        {isSubmitting ? 'Speichert...' : 'Eintrag speichern'}
                    </button>
                    {secondaryAction && (
                        <button onClick={secondaryAction.onClick} disabled={isSubmitting} className="btn-ghost w-full">
                            {secondaryAction.label}
                        </button>
                    )}
                </div>
            </div>

            <ConfirmModal
                isOpen={confirmConfig.isOpen}
                title={confirmConfig.title}
                message={confirmConfig.message}
                onConfirm={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                showCancel={false}
                type={confirmConfig.type}
                confirmText="OK"
            />
        </div>
    );
}
