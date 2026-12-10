import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Check, ChevronDown, ChevronLeft, Copy, FileText, Link as LinkIcon, MoreHorizontal, Pencil, Play, Star, Trash2, Upload } from 'lucide-react';
import { AgencySettings, Employee, OrganizationTemplate, Project, ProjectLog, ResourceAllocation, Todo } from '../../types';
import { STATUS_OPTIONS, getStatusDot, getStatusStyle } from '../../utils';
import { isoWeek } from '../../utils/date';
import { fetchAll } from '../../utils/fetchAll';
import { ProjectEntry } from '../../utils/projectFinance';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import { supabase } from '../../supabaseClient';
import { spaLinkClick } from '../../lib/navlink';
import { useApp } from '../../context/AppContext';
import ClientLogo from '../UI/ClientLogo';
import PopMenu, { PopMenuItem } from '../UI/PopMenu';
import ConfirmModal from '../Modals/ConfirmModal';
import DuplicateProjectModal from '../Modals/DuplicateProjectModal';
import TimeEntryModal from '../Modals/TimeEntryModal';
import TaskDetailSidebar from '../Tasks/TaskDetailSidebar';
import HourlyRatesSidebar from './HourlyRatesSidebar';
import Logbook from './Logbook';
import ProjectContractTab from './ProjectContractTab';
import ProjectDocumentsTab from './ProjectDocumentsTab';
import ProjectEditModal from './ProjectEditModal';
import ProjectInvoiceTab from './ProjectInvoiceTab';
import ProjectLeistungenTab from './ProjectLeistungenTab';
import ProjectOverviewTab from './ProjectOverviewTab';
import ProjectReportingTab from './ProjectReportingTab';
import TodoList from './TodoList';

const TABS = ['uebersicht', 'leistungen', 'angebot', 'rechnung', 'reporting', 'aufgaben', 'dokumente', 'protokolle'] as const;
type ProjectTab = typeof TABS[number];
// Alte Tab-Namen aus gespeicherten Links
const TAB_ALIASES: Record<string, ProjectTab> = {
    details: 'uebersicht', kalkulation: 'leistungen', contract: 'angebot', invoice: 'rechnung', documents: 'dokumente',
};

interface ProjectDetailProps {
    project: Project;
    employees: Employee[];
    onClose: () => void;
    onUpdateProject: (id: string, updates: Partial<Project>) => Promise<void | boolean>;
    onDeleteProject: () => void;
    currentEmployee?: Employee;
    /** Wohin der Zurück-Link führt, z.B. "Zurück zum Dashboard". */
    backLabel?: string;
}

export default function ProjectDetail({ project, employees, onClose, onUpdateProject, onDeleteProject, currentEmployee, backLabel }: ProjectDetailProps) {
    const { t } = useTranslation();
    const { clients, projects, projectTimer, startProjectTimer, openTimerBooking } = useApp();
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();

    const [todos, setTodos] = useState<Todo[]>([]);
    const [logs, setLogs] = useState<ProjectLog[]>([]);
    const [timeEntries, setTimeEntries] = useState<ProjectEntry[]>([]);
    const [sections, setSections] = useState<any[]>([]);
    const [allocations, setAllocations] = useState<ResourceAllocation[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [agencySettings, setAgencySettings] = useState<AgencySettings | null>(null);
    const [templates, setTemplates] = useState<OrganizationTemplate[]>([]);

    const [selectedTask, setSelectedTask] = useState<Todo | null>(null);
    const [showTimeModal, setShowTimeModal] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [showRatesSidebar, setShowRatesSidebar] = useState(false);
    const [showDuplicateModal, setShowDuplicateModal] = useState(false);
    const [uploadingPdf, setUploadingPdf] = useState(false);
    const pdfInputRef = useRef<HTMLInputElement>(null);
    const [confirmConfig, setConfirmConfig] = useState<{
        isOpen: boolean; title: string; message: string; onConfirm: () => void;
        type: 'danger' | 'info' | 'warning' | 'success'; confirmText?: string; showCancel?: boolean;
    }>({ isOpen: false, title: '', message: '', onConfirm: () => { }, type: 'danger' });

    const positions = useMemo(() => sections.flatMap(s => s.positions || []), [sections]);
    const projectWithPositions = useMemo(() => ({ ...project, sections, positions }), [project, sections, positions]);
    const saveFailed = () => toast.error(t('projects.saveError'));

    // ── Tabs: die URL ist die einzige Quelle ──────────────────
    const tabParam = searchParams.get('tab') ?? '';
    const activeTab: ProjectTab = TABS.find(x => x === tabParam) ?? TAB_ALIASES[tabParam]
        ?? (searchParams.get('highlight_task_id') ? 'aufgaben' : 'uebersicht');
    const openTab = (tab: ProjectTab) => {
        const params = new URLSearchParams(searchParams.toString());
        params.set('tab', tab);
        // replace statt push: sonst springt „Zurück" durch alte Tabs statt zum Modul.
        router.replace(`${pathname}?${params.toString()}`);
    };

    // ── Kopfzeile ─────────────────────────────────────────────
    const changeStatus = async (status: string) => {
        if (status === project.status) return;
        if (await onUpdateProject(project.id, { status }) === false) return;
        toast.success(t('project.statusChanged', { status: t(`projects.status.${status}`, status) }));
    };

    // Beauftragung — Rechtsgrund der späteren Rechnung. Bewusst ein eigener,
    // protokollierter Schritt (wer/wann), nicht Teil des Projekt-Status.
    const commissioned = !!project.is_commissioned;
    const changeCommission = async (value: boolean) => {
        if (commissioned === value) return;
        const ok = await onUpdateProject(project.id, {
            is_commissioned: value,
            commissioned_at: value ? new Date().toISOString() : null,
            commissioned_by: value ? (currentEmployee?.id ?? null) : null,
        });
        if (ok === false) return; // Fehler-Toast kommt vom Aufrufer
        toast.success(t(value ? 'project.commissionedOn' : 'project.commissionedOff'));
    };

    const favorites = currentEmployee?.dashboard_config?.favoriteProjectIds || [];
    const isFavorite = favorites.includes(project.id);
    const toggleFavorite = async () => {
        if (!currentEmployee) return;
        const { error } = await supabase.from('employees').update({
            dashboard_config: {
                ...currentEmployee.dashboard_config,
                widgets: currentEmployee.dashboard_config?.widgets || [],
                favoriteProjectIds: isFavorite ? favorites.filter(id => id !== project.id) : [...favorites, project.id],
            },
        }).eq('id', currentEmployee.id);
        if (error) saveFailed();
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(`${window.location.origin}/projekte/${project.id}`);
            toast.success(t('project.linkCopied'));
        } catch { toast.error(t('project.linkError')); }
    };

    // ── Daten ─────────────────────────────────────────────────
    useEffect(() => {
        fetchContractData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [project.id]);

    const fetchContractData = async () => {
        // 1. Get Agency Settings (based on Org)
        const { data: settings } = await supabase.from('agency_settings').select('*').eq('organization_id', project.organization_id).maybeSingle();
        if (settings) setAgencySettings(settings);

        // 2. Get Templates
        const { data: tmps } = await supabase.from('organization_templates').select('*').eq('organization_id', project.organization_id);
        if (tmps) setTemplates(tmps as any);
    };

    const fetchDetails = useCallback(async () => {
        const [todoRes, logRes, sectionRes, allocRes, entryRows] = await Promise.all([
            supabase.from('todos').select('*, employees(id, initials, name, email, phone, avatar_url)').eq('project_id', project.id).order('order_index', { ascending: true }),
            supabase.from('project_logs').select('*, employees(id, name, initials, avatar_url)').eq('project_id', project.id)
                .or(`is_public.eq.true${currentEmployee?.id ? `,employee_id.eq.${currentEmployee.id}` : ''}`)
                .order('entry_date', { ascending: false }),
            supabase.from('project_sections').select('*, positions:project_positions(*)').eq('project_id', project.id).order('order_index'),
            supabase.from('resource_allocations').select('*').eq('project_id', project.id).gte('year', isoWeek(new Date()).year),
            fetchAll<ProjectEntry>('time_entries',
                'id, project_id, employee_id, date, hours, description, employees(id, name, initials, hourly_rate, avatar_url), agency_positions(id, title, hourly_rate)',
                'project_id', project.id).catch(e => { console.error('[Projekt] Zeiten:', e.message); return null; }),
        ]);
        const failed = [todoRes, logRes, sectionRes, allocRes].filter(r => r.error);
        failed.forEach(r => console.error('[Projekt]', r.error!.message));
        // Mit fester ID zeigt auch wiederholtes Nachladen nur einen Hinweis.
        if (failed.length || !entryRows) toast.error(t('project.loadError'), { id: 'project-load' });

        if (todoRes.data) setTodos(todoRes.data as any);
        if (logRes.data) setLogs(logRes.data as any);
        if (sectionRes.data) setSections(sectionRes.data);
        if (allocRes.data) setAllocations(allocRes.data);
        if (entryRows) setTimeEntries(entryRows);
        setLoaded(true);
    }, [project.id, currentEmployee?.id, t]);

    useEffect(() => {
        fetchDetails();

        // Beim Speichern der Kalkulation kommen viele Ereignisse auf einmal.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const refresh = () => { clearTimeout(timer); timer = setTimeout(fetchDetails, 300); };
        const channel = supabase.channel(`project-details:${project.id}`);
        ['todos', 'project_logs', 'time_entries', 'project_sections', 'project_positions', 'resource_allocations'].forEach(table =>
            channel.on('postgres_changes' as any, { event: '*', schema: 'public', table, filter: `project_id=eq.${project.id}` }, refresh));
        channel.subscribe();

        return () => { clearTimeout(timer); supabase.removeChannel(channel); };
    }, [project.id, fetchDetails]);

    const handleAddTodo = async (title: string, assigneeId: string | null, deadline: string | null, orderIndex: number) => {
        const todoData = {
            project_id: project.id,
            organization_id: project.organization_id,
            title,
            assigned_to: assigneeId || null,
            deadline: deadline || null,
            is_done: false,
            order_index: orderIndex
        };

        const { data, error } = await supabase.from('todos').insert([todoData]).select(`*, employees(id, initials, name, avatar_url)`);

        if (error) {
            console.error('Error adding todo:', error);
            setConfirmConfig({
                isOpen: true,
                title: 'Fehler',
                message: 'Fehler beim Hinzufügen der Aufgabe: ' + error.message,
                onConfirm: () => setConfirmConfig(prev => ({ ...prev, isOpen: false })),
                type: 'danger',
                confirmText: 'Verstanden',
                showCancel: false
            });
            return;
        }

        if (data) {
            setTodos([...todos, data[0] as any]);
        }
    };
    const handleToggleTodo = async (id: string, currentStatus: boolean) => {
        const apply = (done: boolean) => setTodos(prev => prev.map(x => (x.id === id ? { ...x, is_done: done } : x)));
        apply(!currentStatus);
        const { error } = await supabase.from('todos').update({ is_done: !currentStatus }).eq('id', id);
        if (error) { apply(currentStatus); saveFailed(); }
    };
    const handleUpdateTodo = async (id: string, title: string, assigneeId: string | null, deadline: string | null) => {
        const { data, error } = await supabase.from('todos').update({ title, assigned_to: assigneeId || null, deadline: deadline || null }).eq('id', id).select(`*, employees(id, initials, name, avatar_url)`);
        if (error) saveFailed();
        else if (data) setTodos(prev => prev.map(t => t.id === id ? data[0] as any : t));
    };
    const handleDeleteTodo = async (id: string) => {
        setConfirmConfig({
            isOpen: true,
            title: 'Aufgabe löschen?',
            message: 'Möchtest du diese Aufgabe wirklich löschen?',
            onConfirm: async () => {
                const { error } = await supabase.from('todos').delete().eq('id', id);
                if (error) saveFailed();
                else setTodos(prev => prev.filter(t => t.id !== id));
                setConfirmConfig(prev => ({ ...prev, isOpen: false }));
            },
            type: 'danger',
            confirmText: 'Löschen'
        });
    };

    const handleReorderTodos = async (newSorted: Todo[]) => {
        // Optimistic update
        const updatedTodosWithIndices = newSorted.map((t, index) => ({
            ...t,
            order_index: index + 1
        }));

        setTodos(updatedTodosWithIndices);

        const results = await Promise.all(updatedTodosWithIndices.map(x =>
            supabase.from('todos').update({ order_index: x.order_index }).eq('id', x.id)));
        if (results.some(r => r.error)) { saveFailed(); fetchDetails(); }
    };

    const handleDuplicateProject = async (targetClientId: string) => {
        try {
            // 1. Fetch source details (sections and positions)
            const { data: sourceSections, error: secErr } = await supabase
                .from('project_sections')
                .select('*, project_positions(*)')
                .eq('project_id', project.id);

            if (secErr) throw secErr;

            // 2. Generate new job number
            const yearShort = new Date().getFullYear().toString().slice(-2);
            const prefix = `${yearShort}_`;

            const { data: latestProjectData } = await supabase
                .from('projects')
                .select('job_number')
                .ilike('job_number', `${prefix}%`)
                .order('job_number', { ascending: false })
                .limit(1)
                .maybeSingle();

            let nextNum = 1;
            if (latestProjectData && latestProjectData.job_number) {
                const parts = latestProjectData.job_number.split('_');
                if (parts.length === 2 && !isNaN(parseInt(parts[1]))) {
                    nextNum = parseInt(parts[1]) + 1;
                }
            }

            const nextJobNumber = `${prefix}${nextNum.toString().padStart(4, '0')}`;

            // 3. Create new project
            const { data: newProject, error: projErr } = await supabase
                .from('projects')
                .insert([{
                    title: `${project.title} (Kopie)`,
                    job_number: nextJobNumber,
                    client_id: targetClientId,
                    organization_id: project.organization_id,
                    project_manager_id: project.project_manager_id,
                    status: 'Bearbeitung',
                    deadline: project.deadline,
                    google_doc_url: project.google_doc_url,
                    contract_intro: project.contract_intro,
                    contract_outro: project.contract_outro,
                    invoice_contact_id: project.invoice_contact_id
                }])
                .select()
                .single();

            if (projErr) throw projErr;

            // 3. Duplicate sections and positions
            for (const section of (sourceSections || [])) {
                const { data: newSection, error: newSecErr } = await supabase
                    .from('project_sections')
                    .insert([{
                        project_id: newProject.id,
                        organization_id: project.organization_id,
                        title: section.title,
                        description: section.description,
                        order_index: section.order_index
                    }])
                    .select()
                    .single();

                if (newSecErr) throw newSecErr;

                if (section.project_positions && section.project_positions.length > 0) {
                    const newPositions = section.project_positions.map((p: any) => ({
                        project_id: newProject.id,
                        organization_id: project.organization_id,
                        section_id: newSection.id,
                        title: p.title,
                        description: p.description,
                        quantity: p.quantity,
                        unit: p.unit,
                        unit_price: p.unit_price,
                        order_index: p.order_index,
                        position_nr: p.position_nr,
                        is_external: p.is_external,
                        purchase_price: p.purchase_price
                    }));

                    const { error: newPosErr } = await supabase
                        .from('project_positions')
                        .insert(newPositions);

                    if (newPosErr) throw newPosErr;
                }
            }

            toast.success(`„${project.title}" wurde dupliziert.`);
            router.push(`/projekte/${newProject.id}`);
            setShowDuplicateModal(false);

        } catch (err: any) {
            console.error('Duplication error:', err);
            toast.error('Fehler beim Duplizieren: ' + err.message);
        }
    };

    const handleAddLog = async (title: string, content: string, date: string, images: string[], isPublic: boolean) => {
        const p = {
            project_id: project.id,
            title,
            content,
            image_url: images.length > 0 ? images[0] : null,
            image_urls: images,
            entry_date: date,
            employee_id: currentEmployee?.id || null,
            is_public: isPublic
        } as any;

        if (project.organization_id) {
            p.organization_id = project.organization_id;
        }

        const { error } = await supabase.from('project_logs').insert([p]);

        if (error) {
            console.error("Error adding log:", error, JSON.stringify(error, null, 2));
            setConfirmConfig({
                isOpen: true,
                title: 'Fehler',
                message: `Fehler beim Erstellen des Logbucheintrags:\n${error.message}\n${error.details}\n${error.hint}\nCode: ${error.code}`,
                onConfirm: () => setConfirmConfig(prev => ({ ...prev, isOpen: false })),
                type: 'danger',
                confirmText: 'OK',
                showCancel: false
            });
            return;
        }

        fetchDetails();
    };
    const handleUpdateLog = async (id: string, title: string, content: string, date: string, images: string[], isPublic: boolean) => {
        const { error } = await supabase.from('project_logs').update({
            title,
            content,
            entry_date: date,
            image_url: images.length > 0 ? images[0] : null,
            image_urls: images,
            is_public: isPublic
        }).eq('id', id);
        if (error) saveFailed();
        fetchDetails();
    };
    const handleDeleteLog = async (id: string) => {
        setConfirmConfig({
            isOpen: true,
            title: 'Eintrag löschen?',
            message: 'Möchtest du diesen Logbuch-Eintrag wirklich löschen?',
            onConfirm: async () => {
                const { error } = await supabase.from('project_logs').delete().eq('id', id);
                if (error) saveFailed();
                fetchDetails();
                setConfirmConfig(prev => ({ ...prev, isOpen: false }));
            },
            type: 'danger',
            confirmText: 'Löschen'
        });
    };

    const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingPdf(true);
        try {
            const url = await uploadFileToSupabase(file, 'documents');
            await onUpdateProject(project.id, { offer_pdf_url: url });
        } catch (err) { console.error(err); toast.error(t('project.uploadError')); }
        setUploadingPdf(false);
        e.target.value = '';
    };

    const timerHere = projectTimer?.project_id === project.id;
    const openTodos = todos.filter(x => !x.is_done).length;
    const client = clients.find(c => c.id === project.client_id) ?? project.clients;
    const pill = 'inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[12px] font-semibold whitespace-nowrap transition-all hover:brightness-95';

    return (
        <>
            <nav className="flex flex-wrap items-center gap-2 mb-6 text-[13px] text-text-muted">
                <button onClick={onClose} className="inline-flex items-center gap-1 hover:text-text-primary transition-colors"><ChevronLeft size={14} /> {backLabel ?? t('projects.title')}</button>
                {client && (
                    <>
                        <span className="text-text-placeholder">/</span>
                        <a href={`/clients/${client.id}`} onClick={e => spaLinkClick(e, () => router.push(`/clients/${client.id}`))} className="hover:text-text-primary transition-colors">{client.name}</a>
                    </>
                )}
                <span className="text-text-placeholder">/</span>
                <span className="tabular-nums">{project.job_number}</span>
            </nav>

            <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 mb-6">
                <div className="flex items-center gap-4 min-w-0 max-w-full">
                    <ClientLogo src={client?.logo_url} name={client?.name} size={52} rounded="rounded-xl" />
                    <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                            <h1 className="ds-display break-words min-w-0">{project.title}</h1>
                            <button onClick={toggleFavorite} aria-pressed={isFavorite} className="side-icon-btn" title={t(isFavorite ? 'project.unfavorite' : 'project.favorite')} aria-label={t(isFavorite ? 'project.unfavorite' : 'project.favorite')}>
                                <Star size={16} style={isFavorite ? { fill: 'var(--color-warning)', color: 'var(--color-warning)' } : undefined} />
                            </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                            <PopMenu
                                title={t('projects.statusLabel')} buttonClass={`${pill} ${getStatusStyle(project.status)}`}
                                button={<><span className={`w-1.5 h-1.5 rounded-full ${getStatusDot(project.status)}`} />{t(`projects.status.${project.status}`, project.status)}<ChevronDown size={12} className="opacity-60" /></>}
                            >
                                {STATUS_OPTIONS.map(s => (
                                    <PopMenuItem key={s} onClick={() => changeStatus(s)}>
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${getStatusDot(s)}`} />{t(`projects.status.${s}`, s)}
                                        {s === project.status && <Check size={14} className="ml-auto" />}
                                    </PopMenuItem>
                                ))}
                            </PopMenu>
                            <PopMenu
                                title={t('project.commission')} width={290}
                                buttonClass={`${pill} ${commissioned ? 'bg-success-subtle text-success-text' : 'bg-warning-subtle text-warning-text'}`}
                                button={<>{t(commissioned ? 'project.commissioned' : 'project.notCommissioned')}<ChevronDown size={12} className="opacity-60" /></>}
                            >
                                {[true, false].map(v => (
                                    <PopMenuItem key={String(v)} onClick={() => changeCommission(v)}>
                                        <span className="min-w-0">
                                            <span className="block">{t(v ? 'project.commissioned' : 'project.notCommissioned')}</span>
                                            <span className="block text-[12px] text-text-muted mt-0.5">{t(v ? 'project.commissionedHint' : 'project.notCommissionedHint')}</span>
                                        </span>
                                        {v === commissioned && <Check size={14} className="ml-auto shrink-0" />}
                                    </PopMenuItem>
                                ))}
                            </PopMenu>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {!timerHere && (
                        <button onClick={() => startProjectTimer(project.id)} className="btn-secondary bg-surface h-10 py-0"><Play size={14} /> {t('project.startTimer')}</button>
                    )}
                    <button onClick={() => (timerHere ? openTimerBooking() : setShowTimeModal(true))} className="btn-dark h-10">{t(timerHere ? 'project.bookTimer' : 'project.bookTime')}</button>
                    <PopMenu title={t('project.options')} align="right" buttonClass="btn-secondary bg-surface h-10 w-10 p-0" button={<MoreHorizontal size={16} />}>
                        <PopMenuItem onClick={() => setIsEditing(true)}><Pencil size={14} /> {t('project.editTitle')}</PopMenuItem>
                        <PopMenuItem onClick={copyLink}><LinkIcon size={14} /> {t('project.copyLink')}</PopMenuItem>
                        <PopMenuItem onClick={() => setShowDuplicateModal(true)}><Copy size={14} /> {t('project.duplicate')}</PopMenuItem>
                        <PopMenuItem danger onClick={onDeleteProject}><Trash2 size={14} /> {t('project.delete')}</PopMenuItem>
                    </PopMenu>
                </div>
            </header>

            <div role="tablist" className="flex gap-7 mb-8 overflow-x-auto overflow-y-hidden border-b border-default">
                {TABS.map(tab => (
                    <button key={tab} role="tab" aria-selected={activeTab === tab} onClick={() => openTab(tab)} className={`tab-line ${activeTab === tab ? 'active' : ''}`}>
                        {t(`project.tab.${tab}`)}
                        {tab === 'aufgaben' && openTodos > 0 && <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-hover text-[11px] tabular-nums">{openTodos}</span>}
                    </button>
                ))}
            </div>

            {/* Erst rendern, wenn die Daten da sind: sonst blitzt „kein Budget" auf. */}
            {!loaded ? <p className="py-16 text-center text-[13px] text-text-muted">{t('common.loading')}</p> : (
                <>
                    {activeTab === 'uebersicht' && (
                        <ProjectOverviewTab
                            project={project} client={client} employees={employees} positions={positions} entries={timeEntries} allocations={allocations}
                            todos={todos} logs={logs} onTab={openTab} onTask={setSelectedTask} onEdit={() => setIsEditing(true)}
                        />
                    )}

                    {activeTab === 'aufgaben' && (
                        <TodoList
                            todos={todos} employees={employees} onAdd={handleAddTodo} onToggle={handleToggleTodo} onUpdate={handleUpdateTodo}
                            onDelete={handleDeleteTodo} onReorder={handleReorderTodos} onTaskClick={setSelectedTask} highlightId={searchParams.get('highlight_task_id')}
                        />
                    )}

                    {activeTab === 'leistungen' && (
                        <>
                            <div className="flex justify-end mb-4"><button onClick={() => setShowRatesSidebar(true)} className="btn-ghost">{t('project.rates')}</button></div>
                            <ProjectLeistungenTab projectId={project.id} organizationId={project.organization_id} initialSections={sections} onSaved={fetchDetails} />
                        </>
                    )}

                    {activeTab === 'angebot' && (
                        <ProjectContractTab project={projectWithPositions} agencySettings={agencySettings} templates={templates} onUpdateProject={onUpdateProject} />
                    )}

                    {activeTab === 'rechnung' && (
                        <ProjectInvoiceTab project={projectWithPositions} agencySettings={agencySettings} templates={templates} employees={employees} onUpdateProject={onUpdateProject} />
                    )}

                    {activeTab === 'reporting' && (
                        <ProjectReportingTab
                            jobNumber={project.job_number} entries={timeEntries} positions={positions} allocations={allocations} employees={employees}
                            onOpenRatesSidebar={() => setShowRatesSidebar(true)}
                        />
                    )}

                    {activeTab === 'dokumente' && (
                        <div className="space-y-6">
                            <section className="card px-6 py-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px]">
                                <span className="flex items-center gap-2.5 text-text-primary"><FileText size={16} className="text-text-muted" /> {t('project.offerPdf')}</span>
                                <div className="flex flex-wrap items-center gap-2 ml-auto">
                                    {project.google_doc_url && <a href={project.google_doc_url} target="_blank" rel="noreferrer" className="btn-ghost">{t('project.googleDoc')}</a>}
                                    {project.offer_pdf_url && <a href={project.offer_pdf_url} target="_blank" rel="noreferrer" className="btn-ghost">{t('project.open')}</a>}
                                    <button onClick={() => pdfInputRef.current?.click()} disabled={uploadingPdf} className="btn-secondary bg-surface h-9 py-0">
                                        <Upload size={14} /> {t(uploadingPdf ? 'project.uploading' : project.offer_pdf_url ? 'project.replace' : 'project.upload')}
                                    </button>
                                </div>
                                <input type="file" accept="application/pdf" ref={pdfInputRef} className="hidden" onChange={handlePdfUpload} />
                            </section>
                            <ProjectDocumentsTab project={project} onUpdateProject={async (id, updates) => { await onUpdateProject(id, updates); }} />
                        </div>
                    )}

                    {activeTab === 'protokolle' && (
                        <Logbook
                            logs={logs} onAdd={handleAddLog} onUpdate={handleUpdateLog} onDelete={handleDeleteLog}
                            onUploadImage={f => uploadFileToSupabase(f, 'documents')} currentEmployeeId={currentEmployee?.id}
                        />
                    )}
                </>
            )}

            {isEditing && (
                <ProjectEditModal project={project} clients={clients} employees={employees} onSave={u => onUpdateProject(project.id, u)} onClose={() => setIsEditing(false)} />
            )}

            {currentEmployee && (
                <TimeEntryModal
                    isOpen={showTimeModal}
                    onClose={() => setShowTimeModal(false)}
                    currentUser={currentEmployee}
                    projects={[project]}
                    preselectedProject={project}
                    onEntryCreated={() => {
                        fetchDetails();
                        setShowTimeModal(false);
                    }}
                />
            )}

            {selectedTask && (
                <TaskDetailSidebar
                    task={selectedTask}
                    employees={employees}
                    projects={projects}
                    onClose={() => setSelectedTask(null)}
                    onTaskClick={(t) => setSelectedTask(t)}
                    onUpdate={async (id, updates) => {
                        const { data, error } = await supabase.from('todos').update(updates).eq('id', id).select(`*, employees(id, initials, name, avatar_url)`);
                        if (error) saveFailed();
                        if (data) {
                            setTodos(prev => prev.map(t => t.id === id ? { ...t, ...data[0] } : t));
                            setSelectedTask(prev => prev ? data[0] as any : null);
                        }
                    }}
                    onDelete={async (id) => {
                        setConfirmConfig({
                            isOpen: true,
                            title: 'Aufgabe löschen?',
                            message: 'Möchtest du diese Aufgabe wirklich löschen?',
                            onConfirm: async () => {
                                const { error } = await supabase.from('todos').delete().eq('id', id);
                                if (error) saveFailed();
                                else { setTodos(prev => prev.filter(x => x.id !== id)); setSelectedTask(null); }
                                setConfirmConfig(prev => ({ ...prev, isOpen: false }));
                            },
                            type: 'danger',
                            confirmText: 'Löschen'
                        });
                    }}
                    onRefresh={fetchDetails}
                />
            )}

            <ConfirmModal
                isOpen={confirmConfig.isOpen}
                title={confirmConfig.title}
                message={confirmConfig.message}
                onConfirm={confirmConfig.onConfirm}
                onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
                type={confirmConfig.type}
                confirmText={confirmConfig.confirmText}
                showCancel={confirmConfig.showCancel}
            />
            <DuplicateProjectModal
                isOpen={showDuplicateModal}
                onClose={() => setShowDuplicateModal(false)}
                onConfirm={handleDuplicateProject}
                clients={clients}
                currentClientId={project.client_id}
            />
            <HourlyRatesSidebar
                isOpen={showRatesSidebar}
                onClose={() => setShowRatesSidebar(false)}
                organizationId={project.organization_id}
            />
        </>
    );
}
