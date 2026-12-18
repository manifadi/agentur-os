import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../supabaseClient';
import { Project, Employee, TimeEntry } from '../../types';
import ClientLogo from '../UI/ClientLogo';
import Dialog, { Field } from '../UI/Dialog';
import SearchableSelect from '../UI/SearchableSelect';
import { isoLocal } from '../../utils/date';
import { toast } from 'sonner';
import { celebrateTimeLogged } from '../../lib/celebrateTimeLogged';

interface TimeEntryModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: Employee;
    projects: Project[];
    preselectedProject?: Project;
    entryToEdit?: TimeEntry | null;
    defaultDate?: Date;
    onEntryCreated: () => void;
    /** Vorgeschlagene Stunden, z.B. aus dem Projekt-Timer. */
    prefillHours?: number;
    /** Vorgeschlagene Beschreibung, z.B. der Titel eines Termins. */
    prefillDescription?: string;
    /** Zusätzliche Aktion im Fuß, z.B. Timer verwerfen. */
    secondaryAction?: { label: string; onClick: () => void };
}

export default function TimeEntryModal({ isOpen, onClose, currentUser, projects, preselectedProject, onEntryCreated, entryToEdit, defaultDate, prefillHours, prefillDescription, secondaryAction }: TimeEntryModalProps) {
    const { t } = useTranslation();
    const [projectId, setProjectId] = useState('');
    const [agencyPositionId, setAgencyPositionId] = useState<string | null>(null);
    const [positionMissing, setPositionMissing] = useState(false);
    const [description, setDescription] = useState('');
    const [descError, setDescError] = useState(false);
    const [hours, setHours] = useState('');
    const [date, setDate] = useState(isoLocal(new Date()));
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setDescError(false);
        setPositionMissing(false);
        if (entryToEdit) {
            setProjectId(entryToEdit.project_id);
            setAgencyPositionId(entryToEdit.agency_position_id || null);
            setDescription(entryToEdit.description || '');
            setHours(String(entryToEdit.hours));
            setDate(entryToEdit.date);
        } else {
            setProjectId(preselectedProject?.id ?? '');
            setAgencyPositionId(null);
            setDescription(prefillDescription ?? '');
            setHours(prefillHours ? String(prefillHours) : '');
            setDate(isoLocal(defaultDate ?? new Date()));
        }
        matchPosition(currentUser.job_title);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, preselectedProject, currentUser, entryToEdit, defaultDate]);

    // Der Stundensatz hängt an der Position: sie wird über die Berufsbezeichnung gefunden.
    const matchPosition = async (title?: string | null) => {
        if (!title) { setPositionMissing(true); return; }
        const { data, error } = await supabase.from('agency_positions').select('id').ilike('title', title).maybeSingle();
        if (data) setAgencyPositionId(data.id);
        else if (!error) setPositionMissing(true);
    };

    const options = useMemo(() => {
        const saved = entryToEdit?.projects;
        const list = projects.map(p => ({
            value: p.id, label: p.title, sublabel: [p.clients?.name, p.job_number].filter(Boolean).join(' · '),
            searchText: `${p.title} ${p.job_number} ${p.clients?.name ?? ''}`.toLowerCase(), leading: <ClientLogo src={p.clients?.logo_url} name={p.clients?.name} size={22} />,
        }));
        // Abgeschlossene Projekte fehlen in der Auswahl, das gebuchte bleibt trotzdem sichtbar.
        if (saved && !list.some(o => o.value === entryToEdit!.project_id)) list.unshift({ value: entryToEdit!.project_id, label: saved.title, sublabel: saved.job_number, searchText: saved.title.toLowerCase(), leading: <ClientLogo name={saved.clients?.name} size={22} /> });
        return list;
    }, [projects, entryToEdit]);

    const handleSave = async () => {
        if (!currentUser) { toast.error(t('time.entry.session')); return; }
        if (!projectId) { toast.error(t('time.entry.needProject')); return; }
        if (!hours) { toast.error(t('time.entry.needHours')); return; }
        if (!description.trim()) { setDescError(true); return; }
        setIsSubmitting(true);

        const payload = {
            project_id: projectId,
            ...(entryToEdit && projectId === entryToEdit.project_id ? {} : { position_id: null }),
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
            result = await supabase.from('time_entries').update(payload).eq('id', entryToEdit.id).eq('employee_id', currentUser.id).select('id').single();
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
            toast.error(`${t('time.entry.saveError')} ${result.error.message ?? ''}`);
        }
        setIsSubmitting(false);
    };

    if (!isOpen) return null;

    return (
        <Dialog
            title={t(entryToEdit ? 'time.entry.edit' : 'time.entry.new')} onClose={onClose} onSubmit={handleSave} dismissable={!isSubmitting} className="space-y-5"
            footer={<>
                {secondaryAction && <button type="button" onClick={secondaryAction.onClick} disabled={isSubmitting} className="btn-ghost px-4 mr-auto">{secondaryAction.label}</button>}
                <button type="button" onClick={onClose} disabled={isSubmitting} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={isSubmitting} className="btn-dark">{t('common.save')}</button>
            </>}
        >
            <div>
                <span className="block mb-2 text-[12px] font-medium text-text-muted">{t('time.entry.project')}</span>
                <SearchableSelect value={projectId} onChange={setProjectId} options={options} placeholder={t('time.entry.chooseProject')} emptyText={t('time.entry.noProject')} />
            </div>
            <div className="grid grid-cols-2 gap-5">
                <Field label={t('time.entry.hours')}><input type="number" step="0.25" min="0" autoFocus={!!projectId || !!preselectedProject} className="input-field tabular-nums" placeholder="0,00" value={hours} onChange={e => setHours(e.target.value)} /></Field>
                <Field label={t('time.entry.date')}><input type="date" className="input-field" value={date} onChange={e => setDate(e.target.value)} /></Field>
            </div>
            <Field label={t('time.entry.description')} hint={descError && <span role="alert" className="text-danger-text">{t('time.entry.needDescription')}</span>}>
                <textarea
                    className="input-field h-24 resize-y" aria-invalid={descError} style={descError ? { borderColor: 'var(--color-danger)' } : undefined}
                    placeholder={t('time.entry.descriptionPlaceholder')} value={description} onChange={e => { setDescription(e.target.value); setDescError(false); }}
                />
            </Field>
            {positionMissing && !agencyPositionId && <p className="text-[12px] text-warning-text">{currentUser.job_title ? t('time.entry.noRate', { title: currentUser.job_title }) : t('time.entry.noJobTitle')}</p>}
        </Dialog>
    );
}
