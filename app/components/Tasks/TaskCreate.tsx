import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarDays, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { CLOSED_STATUS } from '../../utils';
import { activeToken, dueLabel } from '../../utils/tasks';
import UserAvatar from '../UI/UserAvatar';

interface Option { id: string; label: string; hint?: string; leading?: React.ReactNode }

/**
 * Schnelle Eingabe: Titel tippen, Enter. „@" wählt die Person, „#" das Projekt.
 * Ohne Projekt wird es eine private Aufgabe, ohne Person die eigene.
 */
const TaskCreate = React.forwardRef<HTMLInputElement, { className?: string }>(function TaskCreate({ className = '' }, ref) {
    const { t, i18n } = useTranslation();
    const { currentUser, employees, projects, activeOrganizationId, fetchData } = useApp();
    const [text, setText] = useState('');
    const [personId, setPersonId] = useState<string | null>(null);
    const [projectId, setProjectId] = useState<string | null>(null);
    const [deadline, setDeadline] = useState('');
    const [index, setIndex] = useState(0);
    const [dismissed, setDismissed] = useState(false);
    const [saving, setSaving] = useState(false);

    const token = dismissed ? null : activeToken(text);
    const options = useMemo<Option[]>(() => {
        if (!token) return [];
        const list: Option[] = token.kind === '@'
            ? employees.map(e => ({ id: e.id, label: e.name, leading: <UserAvatar src={e.avatar_url} name={e.name} initials={e.initials} size="xs" /> }))
            : projects.filter(p => !CLOSED_STATUS.includes(p.status)).map(p => ({ id: p.id, label: p.title, hint: [p.job_number, p.clients?.name].filter(Boolean).join(' · ') }));
        return list.filter(o => `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(token.query)).slice(0, 6);
    }, [token?.kind, token?.query, employees, projects]);

    const choose = (o: Option) => {
        if (!token) return;
        if (token.kind === '@') setPersonId(o.id); else setProjectId(o.id);
        setText(text.slice(0, token.start));
        setIndex(0);
    };

    const save = async () => {
        const title = text.trim();
        if (!title || !currentUser || saving) return;
        const assignee = personId ?? currentUser.id;
        // Private Aufgaben sieht nur, wem sie gehören. Für andere braucht es darum ein Projekt.
        if (!projectId && assignee !== currentUser.id) { toast.info(t('tasks.needsProject')); return; }
        setSaving(true);
        const { error } = await supabase.from('todos').insert({
            title, project_id: projectId, assigned_to: assignee, deadline: deadline || null,
            organization_id: activeOrganizationId ?? currentUser.organization_id, is_done: false,
        });
        setSaving(false);
        if (error) { toast.error(t('tasks.createError')); return; }
        if (assignee !== currentUser.id) toast.success(t('tasks.createdFor', { name: employees.find(e => e.id === assignee)?.name }));
        setText(''); setPersonId(null); setDeadline('');
        fetchData();
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (options.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex(i => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
                return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(options[Math.min(index, options.length - 1)]); return; }
            if (e.key === 'Escape') { setDismissed(true); return; }
        }
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) save();
    };

    const person = employees.find(e => e.id === personId);
    const project = projects.find(p => p.id === projectId);
    const chip = (label: string, clear: () => void) => (
        <span className="inline-flex items-center gap-1 h-7 pl-3 pr-1 rounded-full text-[12px] bg-surface border border-default text-text-secondary shrink-0 max-w-[180px]">
            <span className="truncate">{label}</span>
            <button type="button" onClick={clear} aria-label={`${t('common.delete')}: ${label}`} className="p-1 rounded-full text-text-muted hover:text-text-primary"><X size={11} /></button>
        </span>
    );

    return (
        <div className={`relative ${className}`}>
            {options.length > 0 && (
                <ul role="listbox" className="absolute left-0 bottom-full mb-2 w-[340px] max-w-full z-40 p-1.5 rounded-2xl bg-surface border border-default shadow-lg">
                    {options.map((o, i) => (
                        <li key={o.id} role="option" aria-selected={i === index}>
                            <button
                                type="button" onMouseDown={e => e.preventDefault()} onClick={() => choose(o)} onMouseEnter={() => setIndex(i)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] text-text-primary ${i === index ? 'bg-hover' : ''}`}
                            >
                                {o.leading}
                                <span className="min-w-0">
                                    <span className="block truncate">{o.label}</span>
                                    {o.hint && <span className="block truncate text-[12px] text-text-muted">{o.hint}</span>}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 min-h-[48px] px-5 py-2 rounded-2xl bg-subtle border border-transparent focus-within:border-accent transition-colors">
                <input
                    ref={ref} value={text} onKeyDown={onKeyDown} aria-label={t('tasks.newTask')} placeholder={t('tasks.placeholder')}
                    onChange={e => { setText(e.target.value); setDismissed(false); setIndex(0); }}
                    className="flex-1 min-w-[160px] bg-transparent outline-none text-[14px] text-text-primary placeholder:text-text-placeholder"
                />
                {project && chip(project.title, () => setProjectId(null))}
                {person && chip(person.name, () => setPersonId(null))}
                {deadline && chip(dueLabel(deadline, new Date(), i18n.language, t), () => setDeadline(''))}
                <span className="relative side-icon-btn focus-within:text-text-primary" title={t('tasks.due')}>
                    <CalendarDays size={16} />
                    <input
                        type="date" value={deadline} onChange={e => setDeadline(e.target.value)} aria-label={t('tasks.due')}
                        onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* Eingabe per Tastatur bleibt möglich */ } }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                </span>
                {text.trim() && !token && <button type="button" onClick={save} disabled={saving} className="btn-dark h-8 px-4 text-[12px]">{t('common.save')}</button>}
            </div>
        </div>
    );
});
export default TaskCreate;
