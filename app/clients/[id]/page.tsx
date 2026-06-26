'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../supabaseClient';
import { useApp } from '../../context/AppContext';
import { Client, ClientContact, ClientLog, Project, ProjectInvoice, ProjectLink, TimeEntry } from '../../types';
import { ArrowLeft, Phone, Mail, Globe, MapPin, Building, Trash, Edit2, Plus, User, Save, X, Briefcase, FileText, Send, Calendar, MoreHorizontal, TrendingUp, Receipt, Activity, Folder, Users as UsersIcon, ExternalLink, ArrowRight, AlertCircle, CheckCircle2, Clock, Info, Download, Search } from 'lucide-react';
import Checkbox from '../../components/UI/Checkbox';
import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import CollectivePDF from '../../components/Contracts/CollectivePDF';
import { validateCollectivePdf, PdfFieldIssue } from '../../lib/pdfValidation';
import ConfirmModal from '../../components/Modals/ConfirmModal';
import PDFValidationModal from '../../components/Modals/PDFValidationModal';
import ContactModal from '../../components/Modals/ContactModal';
import { usePageTitle } from '../../hooks/usePageTitle';
import { getStatusStyle } from '../../utils';
import { spaLinkClick } from '../../lib/navlink';
import RichTextEditor from '../../components/UI/RichTextEditor';
import RichTextDisplay from '../../components/UI/RichTextDisplay';
import { toast } from 'sonner';

type TabId = 'overview' | 'projects' | 'finances' | 'activity' | 'documents' | 'team';

const TABS: { id: TabId; label: string; icon: any }[] = [
    { id: 'overview', label: 'Übersicht', icon: Building },
    { id: 'projects', label: 'Projekte', icon: Briefcase },
    { id: 'finances', label: 'Finanzen', icon: Receipt },
    { id: 'activity', label: 'Aktivität', icon: Activity },
    { id: 'documents', label: 'Dokumente', icon: Folder },
    { id: 'team', label: 'Team', icon: UsersIcon }
];

function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount);
}

function formatDateTime(iso: string): string {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function relativeTime(iso: string): string {
    const diffMs = Date.now() - new Date(iso).getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'gerade eben';
    if (diffMin < 60) return `vor ${diffMin} Min.`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `vor ${diffH} Std.`;
    const diffD = Math.floor(diffH / 24);
    if (diffD < 7) return `vor ${diffD} Tagen`;
    return new Date(iso).toLocaleDateString('de-DE');
}

// Inline-editierbare Info-Zeile (Stammdaten): hovern → Stift → bearbeiten.
// Speichert direkt bei Enter/Verlassen des Feldes; Esc bricht ab.
function InlineInfoRow({ icon: Icon, label, value, displayValue, href, onSave, editable, placeholder }: {
    icon: any; label: string; value?: string | null; displayValue?: string | null;
    href?: string; onSave: (v: string) => Promise<void>; editable: boolean; placeholder?: string;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(value || '');
    const [saving, setSaving] = useState(false);
    useEffect(() => { if (!editing) setDraft(value || ''); }, [value, editing]);

    const hasValue = !!value && value.trim() !== '';
    const shown = displayValue ?? value;

    const commit = async () => {
        if (draft.trim() === (value || '').trim()) { setEditing(false); return; }
        setSaving(true);
        try { await onSave(draft); setEditing(false); }
        catch { /* Fehler-Toast kommt aus onSave */ }
        finally { setSaving(false); }
    };

    return (
        <div className="flex items-start gap-3 group/field">
            <div className="w-8 h-8 rounded-lg bg-subtle border border-default flex items-center justify-center text-text-muted shrink-0">
                <Icon size={14} />
            </div>
            <div className="min-w-0 flex-1">
                <div className="ds-caption text-text-placeholder mb-0.5">{label}</div>
                {editing ? (
                    <input
                        autoFocus
                        disabled={saving}
                        className="input-field !py-1.5 !text-[13px]"
                        value={draft}
                        onChange={e => setDraft(e.target.value)}
                        onBlur={commit}
                        onKeyDown={e => {
                            if (e.key === 'Enter') { e.preventDefault(); commit(); }
                            if (e.key === 'Escape') { setDraft(value || ''); setEditing(false); }
                        }}
                        placeholder={placeholder}
                    />
                ) : (
                    <div
                        className={`flex items-center justify-between gap-2 min-h-[22px] rounded-xl px-3 py-1 ${editable ? 'cursor-text hover:bg-hover transition-colors' : ''}`}
                        onClick={() => editable && !href && setEditing(true)}
                    >
                        {hasValue && href ? (
                            <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary hover:text-accent transition-colors break-words">{shown}</a>
                        ) : (
                            <span className={`flex-1 min-w-0 text-[13px] font-semibold break-words ${hasValue ? 'text-text-primary' : 'text-text-placeholder'}`}>{hasValue ? shown : '—'}</span>
                        )}
                        {editable && (
                            <button
                                onClick={(e) => { e.stopPropagation(); setEditing(true); }}
                                className="opacity-0 group-hover/field:opacity-100 transition-opacity p-1 rounded-md text-text-placeholder hover:text-accent hover:bg-hover shrink-0"
                                title={`${label} bearbeiten`}
                            >
                                <Edit2 size={12} />
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

// Inline-editierbarer Text (Kopfbereich: Anzeigename / Firmenwortlaut).
function InlineHeading({ value, onSave, editable, placeholder, textClass, required }: {
    value?: string | null; onSave: (v: string) => Promise<void>; editable: boolean;
    placeholder?: string; textClass: string; required?: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(value || '');
    const [saving, setSaving] = useState(false);
    useEffect(() => { if (!editing) setDraft(value || ''); }, [value, editing]);

    const hasValue = !!value && value.trim() !== '';

    const commit = async () => {
        if (required && draft.trim() === '') { setDraft(value || ''); setEditing(false); return; }
        if (draft.trim() === (value || '').trim()) { setEditing(false); return; }
        setSaving(true);
        try { await onSave(draft); setEditing(false); }
        catch { }
        finally { setSaving(false); }
    };

    if (editing) {
        return (
            <input
                autoFocus
                disabled={saving}
                className={`input-field ${textClass}`}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); commit(); }
                    if (e.key === 'Escape') { setDraft(value || ''); setEditing(false); }
                }}
                placeholder={placeholder}
            />
        );
    }

    return (
        <span className="inline-flex items-center gap-2 group/h max-w-full">
            <span className={`${textClass} ${!hasValue ? 'text-text-placeholder' : ''} truncate`}>{hasValue ? value : (placeholder || '—')}</span>
            {editable && (
                <button
                    onClick={() => setEditing(true)}
                    className="opacity-0 group-hover/h:opacity-100 transition-opacity p-1 rounded-md text-text-placeholder hover:text-accent hover:bg-hover shrink-0"
                    title="Bearbeiten"
                >
                    <Edit2 size={14} />
                </button>
            )}
        </span>
    );
}

export default function ClientDetailPage() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { session, currentUser, employees, agencySettings } = useApp();
    const clientId = params.id as string;

    const [client, setClient] = useState<Client | null>(null);
    usePageTitle(client?.name || 'Kunde');
    const [contacts, setContacts] = useState<ClientContact[]>([]);
    const [logs, setLogs] = useState<ClientLog[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [invoices, setInvoices] = useState<ProjectInvoice[]>([]);
    const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [isAdmin, setIsAdmin] = useState(false);
    const [activeTab, setActiveTab] = useState<TabId>('overview');

    // Sammelrechnung / Sammelangebot
    const [collectiveMode, setCollectiveMode] = useState(false);
    const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
    const [collectiveDocType, setCollectiveDocType] = useState<'invoice' | 'offer'>('invoice');
    const [projectFilter, setProjectFilter] = useState(''); // Suche in der Projektauswahl (Sammelabrechnung)
    const [collectiveProjects, setCollectiveProjects] = useState<Project[] | null>(null); // mit Positionen, fürs PDF
    const [collectiveBuilding, setCollectiveBuilding] = useState(false);
    const [showCollectivePreview, setShowCollectivePreview] = useState(false);
    const [collectiveIssues, setCollectiveIssues] = useState<PdfFieldIssue[]>([]);
    const [showCollectiveValidation, setShowCollectiveValidation] = useState(false);

    // Inline-Bearbeitung der Unternehmensbeschreibung (eigene kleine Card-Logik).
    const [editingDescription, setEditingDescription] = useState(false);
    const [descDraft, setDescDraft] = useState('');
    const [savingDescription, setSavingDescription] = useState(false);

    // Contact Management State
    const [isAddingContact, setIsAddingContact] = useState(false);
    const [editingContact, setEditingContact] = useState<ClientContact | null>(null);
    const [newContact, setNewContact] = useState<Partial<ClientContact>>({});

    // Logbook State
    const [newLog, setNewLog] = useState({ title: '', content: '' });
    const [logTitleError, setLogTitleError] = useState(false);
    const [isPostingLog, setIsPostingLog] = useState(false);
    const [editingLogId, setEditingLogId] = useState<string | null>(null);
    const [editLogData, setEditLogData] = useState({ title: '', content: '' });
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const [isUploading, setIsUploading] = useState(false);

    // Confirmation Modal
    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        action: () => void | Promise<void>;
        type: 'danger' | 'info' | 'warning' | 'success';
        confirmText?: string;
        cancelText?: string;
        showCancel?: boolean;
    }>({
        isOpen: false,
        title: '',
        message: '',
        action: async () => { },
        type: 'danger',
        showCancel: true
    });

    useEffect(() => {
        if (currentUser) {
            setIsAdmin(currentUser.role === 'admin');
        }
    }, [currentUser]);

    useEffect(() => {
        if (clientId && session) {
            fetchClientData();
        }
    }, [clientId, session]);

    // Deep-Link aus dem Dashboard: ?collective=invoice|offer → direkt in den
    // Sammel-Auswahlmodus auf dem Projekte-Tab springen.
    useEffect(() => {
        const c = searchParams.get('collective');
        if (c === 'invoice' || c === 'offer') {
            setActiveTab('projects');
            setCollectiveMode(true);
            setCollectiveDocType(c);
        }
    }, [searchParams]);

    const fetchClientData = async () => {
        setLoading(true);
        // 1. Fetch Client
        const { data: clientData, error: clientError } = await supabase.from('clients').select('*').eq('id', clientId).single();
        if (clientData) {
            setClient(clientData);
        }

        // 2. Fetch Contacts
        const { data: contactsData } = await supabase.from('client_contacts').select('*').eq('client_id', clientId);
        if (contactsData) setContacts(contactsData);

        // 3. Fetch Projects (with project_links for documents tab)
        const { data: projectsData } = await supabase.from('projects').select('*, clients(*)').eq('client_id', clientId).order('created_at', { ascending: false });
        const projectList = (projectsData || []) as any as Project[];
        setProjects(projectList);

        const projectIds = projectList.map(p => p.id);

        // 4. Fetch Logs (Logbook)
        const { data: logsData } = await supabase
            .from('client_logs')
            .select(`*, employees:author_id(id, name, initials)`)
            .eq('client_id', clientId)
            .order('created_at', { ascending: false });
        if (logsData) setLogs(logsData as any);

        // 5. Fetch Invoices for all projects of this client
        if (projectIds.length > 0) {
            const { data: invoiceData } = await supabase
                .from('project_invoices')
                .select('*')
                .in('project_id', projectIds)
                .order('invoice_date', { ascending: false });
            if (invoiceData) setInvoices(invoiceData as any);

            // 6. Fetch Time Entries
            const { data: timeData } = await supabase
                .from('time_entries')
                .select('*')
                .in('project_id', projectIds);
            if (timeData) setTimeEntries(timeData as any);
        } else {
            setInvoices([]);
            setTimeEntries([]);
        }

        setLoading(false);
    };

    // ─── Derived Data / KPIs ─────────────────────────────────────────
    const activeProjects = useMemo(
        () => projects.filter(p => p.status !== 'Erledigt' && p.status !== 'Abgebrochen'),
        [projects]
    );
    const completedProjects = useMemo(
        () => projects.filter(p => p.status === 'Erledigt'),
        [projects]
    );

    // „Festgeschrieben" = ausgestellt (final/sent/canceled). Storni (negative Beträge,
    // Status final) netten so die stornierten Originale korrekt aus dem Umsatz.
    const finalInvoices = useMemo(() => invoices.filter(i => i.status !== 'draft'), [invoices]);
    const openInvoices = useMemo(() => invoices.filter(i => i.status === 'draft'), [invoices]);

    const totalRevenue = useMemo(
        () => finalInvoices.reduce((sum, i) => sum + (Number(i.total_gross) || 0), 0),
        [finalInvoices]
    );
    const openInvoicesAmount = useMemo(
        () => openInvoices.reduce((sum, i) => sum + (Number(i.total_gross) || 0), 0),
        [openInvoices]
    );

    // Project value lookup (revenue per project from final invoices)
    const projectRevenueMap = useMemo(() => {
        const map: Record<string, number> = {};
        for (const inv of finalInvoices) {
            map[inv.project_id] = (map[inv.project_id] || 0) + (Number(inv.total_gross) || 0);
        }
        return map;
    }, [finalInvoices]);

    // Aggregated documents from all project_links
    const allDocuments = useMemo(() => {
        const docs: (ProjectLink & { project_id: string; project_title: string })[] = [];
        for (const p of projects) {
            for (const link of (p.project_links || [])) {
                docs.push({ ...link, project_id: p.id, project_title: p.title });
            }
        }
        return docs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }, [projects]);

    // Team aggregation: hours per employee
    const teamStats = useMemo(() => {
        const totals: Record<string, { hours: number; lastEntry: string }> = {};
        for (const t of timeEntries) {
            if (!t.employee_id) continue;
            const existing = totals[t.employee_id] || { hours: 0, lastEntry: '' };
            existing.hours += Number(t.hours) || 0;
            if (!existing.lastEntry || (t.date > existing.lastEntry)) existing.lastEntry = t.date;
            totals[t.employee_id] = existing;
        }
        return Object.entries(totals)
            .map(([empId, { hours, lastEntry }]) => {
                const emp = employees.find(e => e.id === empId);
                return { employee: emp, hours, lastEntry };
            })
            .filter(t => t.employee)
            .sort((a, b) => b.hours - a.hours);
    }, [timeEntries, employees]);

    const totalHours = useMemo(
        () => timeEntries.reduce((sum, t) => sum + (Number(t.hours) || 0), 0),
        [timeEntries]
    );

    // Upcoming deadlines (active projects with future deadlines)
    const upcomingDeadlines = useMemo(() => {
        const now = Date.now();
        return activeProjects
            .filter(p => p.deadline && new Date(p.deadline).getTime() >= now - 1000 * 60 * 60 * 24 * 3)
            .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
            .slice(0, 5);
    }, [activeProjects]);

    // Activity timeline: logs + derived events
    const activityTimeline = useMemo(() => {
        type ActivityEvent = {
            id: string;
            type: 'log' | 'project_created' | 'invoice_created' | 'invoice_finalized';
            date: string;
            title: string;
            description?: string;
            author?: string;
            meta?: any;
        };
        const events: ActivityEvent[] = [];

        for (const log of logs) {
            events.push({
                id: `log-${log.id}`,
                type: 'log',
                date: log.created_at,
                title: log.title,
                description: log.content,
                author: log.employees?.name
            });
        }

        for (const p of projects) {
            if (p.created_at) {
                events.push({
                    id: `proj-${p.id}`,
                    type: 'project_created',
                    date: p.created_at,
                    title: `Projekt angelegt: ${p.title}`,
                    description: p.job_number,
                    meta: { projectId: p.id }
                });
            }
        }

        for (const inv of invoices) {
            const projTitle = projects.find(p => p.id === inv.project_id)?.title || 'Unbekanntes Projekt';
            events.push({
                id: `inv-${inv.id}`,
                type: inv.status === 'final' ? 'invoice_finalized' : 'invoice_created',
                date: inv.created_at || inv.invoice_date,
                title: inv.status === 'final' ? `Rechnung finalisiert: ${inv.invoice_number}` : `Rechnung erstellt: ${inv.invoice_number}`,
                description: `${projTitle} • ${formatCurrency(Number(inv.total_gross) || 0)}`,
                meta: { projectId: inv.project_id }
            });
        }

        return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [logs, projects, invoices]);

    // Einzelnes Feld inline speichern (leerer String -> NULL, ausser bei Pflichtfeldern).
    const saveField = async (field: keyof Client, value: string) => {
        if (!client) return;
        const trimmed = value.trim();
        const payloadValue = trimmed === '' ? null : trimmed;
        const { error } = await supabase
            .from('clients')
            .update({ [field]: payloadValue })
            .eq('id', client.id);

        if (error) {
            toast.error('Speichern fehlgeschlagen: ' + error.message);
            throw error;
        }
        setClient({ ...client, [field]: payloadValue } as Client);
        toast.success('Gespeichert');
    };

    // Beschreibung (Rich-Text) inline speichern.
    const saveDescription = async () => {
        if (!client) return;
        setSavingDescription(true);
        const { error } = await supabase
            .from('clients')
            .update({ description: descDraft })
            .eq('id', client.id);
        setSavingDescription(false);
        if (error) {
            toast.error('Speichern fehlgeschlagen: ' + error.message);
            return;
        }
        setClient({ ...client, description: descDraft } as Client);
        setEditingDescription(false);
        toast.success('Gespeichert');
    };

    const handleDeleteClient = () => {
        setConfirmModal({
            isOpen: true,
            title: 'Kunden löschen',
            message: 'Möchten Sie diesen Kunden wirklich löschen?',
            confirmText: 'Löschen',
            type: 'danger',
            action: async () => {
                setTimeout(() => {
                    setConfirmModal({
                        isOpen: true,
                        title: 'WIRKLICH löschen?',
                        message: 'ACHTUNG: Alle Daten werden unwiderruflich gelöscht!',
                        confirmText: 'Endgültig löschen',
                        type: 'danger',
                        action: async () => {
                            await supabase.from('clients').delete().eq('id', clientId);
                            router.push('/dashboard');
                        }
                    });
                }, 200);
            }
        });
    };

    // --- LOGBOOK HANDLERS ---
    const handlePostLog = async () => {
        if (!client || !currentUser) {
            setConfirmModal({
                isOpen: true,
                title: 'Sitzung abgelaufen',
                message: 'Deine Sitzung ist ungültig. Bitte lade die Seite neu.',
                type: 'warning',
                action: async () => window.location.reload(),
                confirmText: 'Neu laden',
                showCancel: false
            });
            return;
        }
        if (!newLog.title.trim()) { setLogTitleError(true); toast.error('Bitte gib einen Titel für den Eintrag ein.'); return; }
        if (!newLog.content || !newLog.content.replace(/<[^>]*>/g, '').trim()) { toast.error('Bitte gib einen Text für den Eintrag ein.'); return; }
        setIsPostingLog(true);

        const { data, error } = await supabase.from('client_logs').insert([{
            client_id: client.id,
            author_id: currentUser.id,
            organization_id: currentUser.organization_id || client.organization_id, // Fallback if user org is missing? 
            title: newLog.title,
            content: newLog.content
        }]).select('*, employees:author_id(id, name, initials)').single();

        if (error) {
            console.error(error);
            toast.error(`Eintrag konnte nicht gespeichert werden: ${error.message}`);
        } else if (data) {
            setLogs([data as any, ...logs]);
            setNewLog({ title: '', content: '' });
        }
        setIsPostingLog(false);
    };

    const handleDeleteLog = async (logId: string) => {
        setConfirmModal({
            isOpen: true,
            title: 'Eintrag löschen?',
            message: 'Möchtest du diesen Logbuch-Eintrag wirklich löschen?',
            type: 'danger',
            confirmText: 'Löschen',
            showCancel: true,
            action: async () => {
                await supabase.from('client_logs').delete().eq('id', logId);
                setLogs(logs.filter((l: ClientLog) => l.id !== logId));
                setConfirmModal(prev => ({ ...prev, isOpen: false }));
            }
        });
    };

    const handleUpdateLog = async () => {
        if (!editingLogId) return;

        await supabase.from('client_logs').update({
            title: editLogData.title,
            content: editLogData.content
        }).eq('id', editingLogId);

        setLogs(logs.map((l: ClientLog) => l.id === editingLogId ? { ...l, title: editLogData.title, content: editLogData.content } : l));
        setEditingLogId(null);
    };


    // --- CONTACT HANDLERS ---
    const handleSaveContact = async (contactData: Partial<ClientContact>) => {
        if (!client) return;

        const orgId = currentUser?.organization_id || client.organization_id;

        if (!orgId) {
            setConfirmModal({
                isOpen: true,
                title: 'Konfigurationsfehler',
                message: 'Keine Organisations-ID gefunden. Bitte melde dich ab und erneut an.',
                type: 'danger',
                action: async () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
                confirmText: 'OK',
                showCancel: false
            });
            return;
        }

        const showContactError = (error: { message: string }) => {
            console.error("Save Contact Error:", error);
            setConfirmModal({
                isOpen: true,
                title: 'Fehler beim Kontakt',
                message: `Der Kontakt konnte nicht gespeichert werden: ${error.message}`,
                type: 'danger',
                action: async () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
                confirmText: 'OK',
                showCancel: false
            });
        };

        // Bearbeiten (vorhandener Kontakt) vs. Neu anlegen
        if (contactData.id) {
            const { data, error } = await supabase.from('client_contacts').update({
                name: contactData.name,
                salutation: contactData.salutation ?? null,
                role: contactData.role ?? null,
                email: contactData.email ?? null,
                phone: contactData.phone ?? null,
            }).eq('id', contactData.id).select().single();

            if (error) showContactError(error);
            else if (data) {
                setContacts(contacts.map(c => c.id === data.id ? data : c));
                setEditingContact(null);
            }
            return;
        }

        const { data, error } = await supabase.from('client_contacts').insert([{
            ...contactData,
            client_id: client.id,
            organization_id: orgId
        }]).select().single();

        if (error) {
            showContactError(error);
        } else if (data) {
            setContacts([...contacts, data]);
            setIsAddingContact(false); // Close modal
        }
    };

    const handleDeleteContact = async (id: string) => {
        setConfirmModal({
            isOpen: true,
            title: 'Kontakt löschen?',
            message: 'Möchtest du diesen Ansprechpartner wirklich entfernen?',
            type: 'danger',
            confirmText: 'Löschen',
            showCancel: true,
            action: async () => {
                await supabase.from('client_contacts').delete().eq('id', id);
                setContacts(contacts.filter((c: ClientContact) => c.id !== id));
                setConfirmModal(prev => ({ ...prev, isOpen: false }));
            }
        });
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !client) return;

        // Validierung
        if (!file.type.startsWith('image/')) {
            setConfirmModal({
                isOpen: true,
                title: 'Falsches Format',
                message: 'Bitte lade nur Bildformate hoch (PNG, JPG, WebP).',
                type: 'warning',
                action: async () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
                confirmText: 'OK',
                showCancel: false
            });
            return;
        }

        setIsUploading(true);
        const fileExt = file.name.split('.').pop();
        const fileName = `${client.id}-${Math.random().toString(36).substring(2)}.${fileExt}`;
        const filePath = fileName;

        try {
            const { error: uploadError } = await supabase.storage
                .from('client-logos')
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: true
                });

            if (uploadError) {
                console.error('Supabase Upload Error:', uploadError);
                throw uploadError;
            }

            // 2. Get Public URL
            const { data: { publicUrl } } = supabase.storage
                .from('client-logos')
                .getPublicUrl(filePath);

            // 3. Update Database (This step is no longer strictly necessary if upsert: true handles overwriting,
            // but we need to update the client record with the new URL if it's a new upload or changed)
            const { error: updateError } = await supabase
                .from('clients')
                .update({ logo_url: publicUrl })
                .eq('id', client.id);

            if (updateError) {
                console.error('Supabase Database Update Error:', updateError);
                throw updateError;
            }

            // 4. Update State
            if (client) {
                setClient({ ...client, logo_url: publicUrl });
            }

        } catch (error: any) {
            console.error('Full catch error:', error);
            setConfirmModal({
                isOpen: true,
                title: 'Upload fehlgeschlagen',
                message: `Fehler beim Upload: ${error.message || 'Unbekannter Fehler'}.`,
                type: 'danger',
                action: async () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
                confirmText: 'OK',
                showCancel: false
            });
        } finally {
            setIsUploading(false);
        }
    };

    const handleRemoveImage = async () => {
        if (!client || !client.logo_url) return;
        setConfirmModal({
            isOpen: true,
            title: 'Logo entfernen?',
            message: 'Möchtest du das aktuelle Firmenlogo wirklich entfernen?',
            type: 'warning',
            confirmText: 'Entfernen',
            showCancel: true,
            action: async () => {
                setConfirmModal(prev => ({ ...prev, isOpen: false }));
                await executeRemoveImage();
            }
        });
    };

    const executeRemoveImage = async () => {
        if (!client) return;
        try {
            const { error } = await supabase
                .from('clients')
                .update({ logo_url: null })
                .eq('id', client.id);

            if (error) throw error;

            if (client) {
                setClient({ ...client, logo_url: null });
            }
        } catch (error: any) {
            setConfirmModal({
                isOpen: true,
                title: 'Fehler',
                message: 'Das Logo konnte nicht entfernt werden.',
                type: 'danger',
                action: async () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
                confirmText: 'OK',
                showCancel: false
            });
        } finally {
            setIsUploading(false);
        }
    };


    // ─── Sammelrechnung / Sammelangebot ──────────────────────────────
    const toggleProjectSelected = (id: string) => {
        setSelectedProjectIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const exitCollectiveMode = () => {
        setCollectiveMode(false);
        setSelectedProjectIds([]);
    };

    // Positionen für die ausgewählten Projekte laden und PDF-Vorschau vorbereiten.
    const buildCollective = async (docType: 'invoice' | 'offer') => {
        if (selectedProjectIds.length === 0) { toast.error('Bitte mindestens ein Projekt auswählen.'); return; }
        setCollectiveDocType(docType);
        setCollectiveBuilding(true);
        try {
            const { data: sectionsData } = await supabase
                .from('project_sections')
                .select('*, positions:project_positions(*)')
                .in('project_id', selectedProjectIds)
                .order('order_index', { ascending: true });
            const { data: flatPositions } = await supabase
                .from('project_positions')
                .select('*')
                .in('project_id', selectedProjectIds)
                .order('order_index', { ascending: true });

            // Reihenfolge wie in der Projektliste beibehalten.
            const selected = projects.filter(p => selectedProjectIds.includes(p.id));
            const enriched: Project[] = selected.map(p => {
                const sections = (sectionsData || []).filter((s: any) => s.project_id === p.id);
                const positions = (flatPositions || []).filter((pos: any) => pos.project_id === p.id);
                return { ...p, sections, positions } as Project;
            });
            setCollectiveProjects(enriched);

            const issues = validateCollectivePdf({ docType, agency: agencySettings, client });
            if (issues.length > 0) {
                setCollectiveIssues(issues);
                setShowCollectiveValidation(true);
            } else {
                setShowCollectivePreview(true);
            }
        } catch (err: any) {
            toast.error('Positionen konnten nicht geladen werden: ' + (err?.message || 'Unbekannter Fehler'));
        } finally {
            setCollectiveBuilding(false);
        }
    };

    const collectiveDocNumber = collectiveDocType === 'invoice'
        ? `SR-${(client?.name || 'KD').substring(0, 3).toUpperCase()}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`
        : `SA-${(client?.name || 'KD').substring(0, 3).toUpperCase()}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

    if (loading) return <div className="p-8 text-text-placeholder">Lade Kundendaten...</div>;
    if (!client) return <div className="p-8 text-text-placeholder">Kunde nicht gefunden.</div>;

    // Helper Styles
    const inputStyle = "bg-surface border border-default text-text-primary rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-black placeholder-gray-400 transition shadow-sm w-full font-medium";
    const labelStyle = "text-[10px] font-bold text-text-placeholder uppercase tracking-widest mb-1.5 block";

    return (
        <div className="min-h-screen bg-subtle/50 p-6 lg:p-12 animate-in fade-in duration-500">
            <div className="max-w-7xl mx-auto space-y-6">

                {/* HEADER NAV */}
                <div className="flex items-center justify-between gap-4">
                    <button onClick={() => router.back()} className="btn-ghost gap-2">
                        <ArrowLeft size={16} /> Zurück
                    </button>
                    {isAdmin && (
                        <div className="flex items-center gap-3">
                            <span className="hidden md:inline text-[11px] text-text-placeholder">Felder per Hover bearbeiten</span>
                            <button onClick={handleDeleteClient} className="btn-danger gap-2">
                                <Trash size={15} /> <span className="hidden md:inline">Löschen</span>
                            </button>
                        </div>
                    )}
                </div>

                {/* IDENTITY HEADER CARD */}
                <div className="card">
                    <div className="card-body flex flex-col sm:flex-row items-start gap-5">
                        <input
                            type="file"
                            ref={fileInputRef}
                            className="hidden"
                            accept="image/*"
                            onChange={handleImageUpload}
                        />
                        {/* Logo with Upload Overlay */}
                        <div
                            className={`relative w-20 h-20 rounded-2xl flex items-center justify-center p-2 shrink-0 group/logo overflow-hidden border border-default ${isAdmin ? 'cursor-pointer' : ''}`}
                            style={{ background: client?.logo_url ? 'var(--bg-surface)' : 'var(--bg-subtle)' }}
                            onClick={() => isAdmin && fileInputRef.current?.click()}
                        >
                            {client?.logo_url ? (
                                <img src={client.logo_url} className="w-full h-full object-contain" alt="Logo" />
                            ) : (
                                <span className="text-xl font-bold text-text-placeholder">{client?.name.substring(0, 2).toUpperCase()}</span>
                            )}

                            {isAdmin && (
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/logo:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
                                    {isUploading ? (
                                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                    ) : (
                                        <>
                                            <div
                                                className="flex flex-col items-center justify-center gap-0.5 hover:scale-110 transition-transform"
                                                onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                                            >
                                                <Edit2 size={15} className="text-white" />
                                                <span className="text-[9px] text-white font-bold uppercase tracking-tight">Ändern</span>
                                            </div>
                                            {client.logo_url && (
                                                <div
                                                    className="mt-1.5 text-[8px] text-white/70 hover:text-white font-bold uppercase tracking-tighter"
                                                    onClick={(e) => { e.stopPropagation(); handleRemoveImage(); }}
                                                >
                                                    Entfernen
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex-1 min-w-0 w-full">
                            <div className="text-2xl md:text-3xl font-bold tracking-tight text-text-primary leading-tight">
                                <InlineHeading
                                    value={client.name}
                                    editable={isAdmin}
                                    required
                                    placeholder="Anzeigename"
                                    textClass="text-2xl md:text-3xl font-bold tracking-tight text-text-primary leading-tight"
                                    onSave={(v) => saveField('name', v)}
                                />
                            </div>
                            <div className="text-sm text-text-muted mt-1">
                                <InlineHeading
                                    value={client.full_name}
                                    editable={isAdmin}
                                    placeholder="Firmenwortlaut (offiziell) hinzufügen"
                                    textClass="text-sm text-text-muted"
                                    onSave={(v) => saveField('full_name', v)}
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-3">
                                <span className="badge badge-accent">{activeProjects.length} {activeProjects.length === 1 ? 'aktives Projekt' : 'aktive Projekte'}</span>
                                {client.uid_number
                                    ? <span className="badge badge-default">UID {client.uid_number}</span>
                                    : <span className="badge badge-warning">UID fehlt</span>}
                            </div>
                        </div>
                    </div>
                </div>

                {/* KPI COCKPIT */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Total Revenue */}
                    <div className="bg-surface rounded-2xl border border-default shadow-sm p-6 flex items-start gap-4">
                        <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success-text)' }}>
                            <TrendingUp size={22} strokeWidth={2.5} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest">Gesamt-Umsatz</div>
                            <div className="ds-display mt-1">{formatCurrency(totalRevenue)}</div>
                            <div className="text-[11px] text-text-muted mt-0.5">{finalInvoices.length} {finalInvoices.length === 1 ? 'Rechnung' : 'Rechnungen'} final</div>
                        </div>
                    </div>

                    {/* Open Invoices */}
                    <div className="bg-surface rounded-2xl border border-default shadow-sm p-6 flex items-start gap-4">
                        <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
                            style={openInvoices.length > 0
                                ? { background: 'var(--color-warning-subtle)', color: 'var(--color-warning-text)' }
                                : { background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                            <Receipt size={22} strokeWidth={2.5} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest">Offene Rechnungen</div>
                            <div className="ds-display mt-1">{formatCurrency(openInvoicesAmount)}</div>
                            <div className="text-[11px] text-text-muted mt-0.5">{openInvoices.length} im Entwurf</div>
                        </div>
                    </div>

                    {/* Projects */}
                    <div className="bg-surface rounded-2xl border border-default shadow-sm p-6 flex items-start gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-accent-subtle/30 text-accent flex items-center justify-center flex-shrink-0">
                            <Briefcase size={22} strokeWidth={2.5} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest">Projekte</div>
                            <div className="flex items-baseline gap-3 mt-1">
                                <span className="ds-display">{activeProjects.length}</span>
                                <span className="text-xs font-bold text-text-muted">aktiv</span>
                                <span className="text-text-placeholder">/</span>
                                <span className="text-lg font-bold text-text-muted">{completedProjects.length}</span>
                                <span className="text-xs font-bold text-text-muted">erledigt</span>
                            </div>
                            <div className="text-[11px] text-text-muted mt-0.5">{projects.length} gesamt</div>
                        </div>
                    </div>
                </div>

                {/* CONTENT GRID */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                    {/* LEFT COLUMN (2/3) - TABS */}
                    <div className="lg:col-span-2 space-y-6">
                        {/* TAB NAVIGATION */}
                        <div className="bg-surface rounded-2xl border border-default shadow-sm p-2 flex items-center gap-1 overflow-x-auto custom-scrollbar">
                            {TABS.map(tab => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap ${isActive
                                            ? 'bg-text-primary text-surface shadow-sm'
                                            : 'text-text-muted hover:text-text-primary hover:bg-hover'
                                            }`}
                                    >
                                        <Icon size={14} strokeWidth={2.5} />
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        {/* TAB CONTENT */}
                        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">

                            {/* ── OVERVIEW TAB ── */}
                            {activeTab === 'overview' && (
                                <div className="space-y-6">
                                    {/* About */}
                                    <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm group/about">
                                        <div className="flex items-center justify-between mb-6">
                                            <h3 className="ds-caption flex items-center gap-2">
                                                <Building size={16} className="text-text-placeholder" /> Über das Unternehmen
                                            </h3>
                                            {isAdmin && !editingDescription && (
                                                <button
                                                    onClick={() => { setDescDraft(client.description || ''); setEditingDescription(true); }}
                                                    className="opacity-0 group-hover/about:opacity-100 transition-opacity inline-flex items-center gap-1.5 text-[11px] font-bold text-text-muted hover:text-accent"
                                                    title="Beschreibung bearbeiten"
                                                >
                                                    <Edit2 size={13} /> Bearbeiten
                                                </button>
                                            )}
                                        </div>
                                        {editingDescription ? (
                                            <div>
                                                <RichTextEditor
                                                    value={descDraft}
                                                    onChange={(html) => setDescDraft(html)}
                                                    placeholder="Beschreibung des Unternehmens…"
                                                    minHeight={120}
                                                />
                                                <div className="flex justify-end gap-2 mt-3">
                                                    <button onClick={() => setEditingDescription(false)} className="btn-ghost px-4 py-2 rounded-xl text-[13px]" disabled={savingDescription}>Abbrechen</button>
                                                    <button onClick={saveDescription} className="btn-primary gap-2" disabled={savingDescription}>
                                                        <Save size={15} /> Speichern
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <RichTextDisplay
                                                html={client.description}
                                                className="leading-relaxed"
                                                fallback={<span className="text-text-placeholder italic">Keine Beschreibung hinterlegt.</span>}
                                            />
                                        )}
                                    </div>

                                    {/* Upcoming Deadlines */}
                                    <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                        <h3 className="ds-caption mb-6 flex items-center gap-2">
                                            <Calendar size={16} className="text-text-placeholder" /> Anstehende Deadlines
                                        </h3>
                                        {upcomingDeadlines.length === 0 ? (
                                            <p className="text-text-placeholder text-sm italic">Keine anstehenden Deadlines.</p>
                                        ) : (
                                            <div className="space-y-2">
                                                {upcomingDeadlines.map(p => {
                                                    const isOverdue = new Date(p.deadline!) < new Date();
                                                    return (
                                                        <a
                                                            key={p.id}
                                                            href={`/projekte/${p.id}`}
                                                            onClick={(e) => spaLinkClick(e, () => router.push(`/projekte/${p.id}`))}
                                                            className="group w-full flex items-center gap-3 p-3 rounded-xl bg-subtle hover:bg-hover hover:shadow-sm border border-default hover:border-accent transition-all text-left"
                                                        >
                                                            <span className="text-sm font-bold text-text-primary flex-1 truncate group-hover:text-accent transition-colors">{p.title}</span>
                                                            <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusStyle(p.status)}`}>{p.status}</span>
                                                            <span className="text-xs font-bold shrink-0" style={{ color: isOverdue ? 'var(--color-danger)' : 'var(--text-muted)' }}>{new Date(p.deadline!).toLocaleDateString('de-DE')}</span>
                                                            <ArrowRight size={14} className="text-text-placeholder opacity-0 group-hover:opacity-100 transition-opacity" />
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Latest Logs Preview */}
                                    <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                        <div className="flex items-center justify-between mb-6">
                                            <h3 className="ds-caption flex items-center gap-2">
                                                <FileText size={16} className="text-text-placeholder" /> Letzte Notizen
                                            </h3>
                                            {logs.length > 3 && (
                                                <button onClick={() => setActiveTab('activity')} className="text-[10px] font-bold text-accent uppercase tracking-widest hover:underline">Alle anzeigen →</button>
                                            )}
                                        </div>
                                        {logs.length === 0 ? (
                                            <p className="text-text-placeholder text-sm italic">Noch keine Notizen. Wechsle zu "Aktivität" um den ersten Eintrag zu erstellen.</p>
                                        ) : (
                                            <div className="space-y-4">
                                                {logs.slice(0, 3).map(log => (
                                                    <div key={log.id} className="p-4 rounded-xl bg-subtle border border-default">
                                                        <div className="flex items-center justify-between mb-1.5">
                                                            <h4 className="font-bold text-text-primary text-sm">{log.title}</h4>
                                                            <span className="text-[10px] text-text-placeholder">{relativeTime(log.created_at)}</span>
                                                        </div>
                                                        <RichTextDisplay html={log.content} lineClamp={2} className="text-xs" />
                                                        <div className="text-[10px] text-text-muted mt-2 font-medium">{log.employees?.name || 'Unbekannt'}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* ── PROJECTS TAB ── */}
                            {activeTab === 'projects' && (
                                <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                    <div className="flex items-center justify-between mb-6 gap-3">
                                        <h3 className="ds-caption flex items-center gap-2">
                                            <Briefcase size={16} className="text-text-placeholder" /> Alle Projekte ({projects.length})
                                        </h3>
                                        {projects.length > 0 && (
                                            collectiveMode ? (
                                                <button onClick={exitCollectiveMode} className="text-[11px] font-bold text-text-muted hover:text-text-primary transition inline-flex items-center gap-1.5">
                                                    <X size={13} /> Auswahl beenden
                                                </button>
                                            ) : (
                                                <button onClick={() => setCollectiveMode(true)} className="btn-secondary gap-2 !py-1.5 !px-3 !text-[12px]">
                                                    <Receipt size={14} /> Sammelabrechnung
                                                </button>
                                            )
                                        )}
                                    </div>

                                    {collectiveMode && (
                                        <>
                                            <div className="mb-3 p-3 rounded-xl bg-accent-subtle/40 border border-accent/20 text-[12px] text-text-secondary flex items-center gap-2">
                                                <Info size={14} className="text-accent shrink-0" />
                                                Wähle die Projekte aus, die gemeinsam abgerechnet bzw. angeboten werden sollen.
                                            </div>
                                            <div className="relative mb-4">
                                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-placeholder pointer-events-none" />
                                                <input
                                                    value={projectFilter}
                                                    onChange={e => setProjectFilter(e.target.value)}
                                                    placeholder="Projekt suchen (Titel oder Job-Nr.)…"
                                                    className="input-field !pl-9"
                                                />
                                            </div>
                                        </>
                                    )}

                                    {projects.length === 0 ? (
                                        <div className="text-center py-12 text-text-placeholder">
                                            <Briefcase size={32} className="mx-auto mb-3 opacity-40" />
                                            <p className="text-sm">Noch keine Projekte für diesen Kunden.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {(collectiveMode && projectFilter.trim()
                                                ? projects.filter(p => `${p.title} ${p.job_number}`.toLowerCase().includes(projectFilter.toLowerCase()))
                                                : projects
                                            ).map(p => {
                                                const revenue = projectRevenueMap[p.id] || 0;
                                                const todos = (p as any).todos as { is_done?: boolean }[] | undefined;
                                                const todoCount = todos?.length || 0;
                                                const doneCount = todos?.filter(t => t.is_done).length || 0;
                                                const isSelected = selectedProjectIds.includes(p.id);

                                                const rowInner = (
                                                    <>
                                                        {collectiveMode && <Checkbox checked={isSelected} />}
                                                        <div className="flex-1 min-w-0">
                                                            <div className="text-sm font-bold text-text-primary truncate group-hover:text-accent transition-colors mb-0.5">{p.title}</div>
                                                            <div className="flex items-center gap-3 text-[10px] text-text-muted font-medium">
                                                                <span className="font-mono">{p.job_number}</span>
                                                                {p.deadline && (
                                                                    <span className="flex items-center gap-1">
                                                                        <Calendar size={10} />
                                                                        {new Date(p.deadline).toLocaleDateString('de-DE')}
                                                                    </span>
                                                                )}
                                                                {todoCount > 0 && (
                                                                    <span className="flex items-center gap-1">
                                                                        <CheckCircle2 size={10} />
                                                                        {doneCount}/{todoCount}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full border ${getStatusStyle(p.status)}`}>{p.status}</span>
                                                        {revenue > 0 && (
                                                            <div className="text-right shrink-0 w-20">
                                                                <div className="text-xs font-black text-text-primary">{formatCurrency(revenue)}</div>
                                                                <div className="text-[9px] text-text-muted uppercase tracking-widest font-bold">Umsatz</div>
                                                            </div>
                                                        )}
                                                        {!collectiveMode && <ArrowRight size={14} className="text-text-placeholder opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />}
                                                    </>
                                                );

                                                return collectiveMode ? (
                                                    <button
                                                        key={p.id}
                                                        onClick={() => toggleProjectSelected(p.id)}
                                                        className={`group w-full flex items-center gap-4 p-4 rounded-xl border transition-all text-left ${isSelected ? 'bg-accent-subtle border-accent' : 'bg-subtle hover:bg-hover border-default hover:border-accent'}`}
                                                    >
                                                        {rowInner}
                                                    </button>
                                                ) : (
                                                    <a
                                                        key={p.id}
                                                        href={`/projekte/${p.id}`}
                                                        onClick={(e) => spaLinkClick(e, () => router.push(`/projekte/${p.id}`))}
                                                        className="group w-full flex items-center gap-4 p-4 rounded-xl bg-subtle hover:bg-hover hover:shadow-sm border border-default hover:border-accent transition-all text-left"
                                                    >
                                                        {rowInner}
                                                    </a>
                                                );
                                            })}
                                            {collectiveMode && projectFilter.trim() && projects.filter(p => `${p.title} ${p.job_number}`.toLowerCase().includes(projectFilter.toLowerCase())).length === 0 && (
                                                <div className="text-center py-8 text-[13px] text-text-placeholder">Keine Projekte für „{projectFilter}".</div>
                                            )}
                                        </div>
                                    )}

                                    {/* Aktionsleiste im Auswahlmodus */}
                                    {collectiveMode && (
                                        <div className="sticky bottom-4 mt-5 p-3 rounded-2xl bg-surface border border-default shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3">
                                            <div className="text-[13px] font-semibold text-text-primary">
                                                {selectedProjectIds.length} {selectedProjectIds.length === 1 ? 'Projekt' : 'Projekte'} ausgewählt
                                            </div>
                                            <div className="flex items-center gap-2 w-full sm:w-auto">
                                                <button
                                                    onClick={() => buildCollective('offer')}
                                                    disabled={selectedProjectIds.length === 0 || collectiveBuilding}
                                                    className="btn-secondary gap-2 flex-1 sm:flex-none disabled:opacity-50"
                                                >
                                                    <FileText size={15} /> Sammelangebot
                                                </button>
                                                <button
                                                    onClick={() => buildCollective('invoice')}
                                                    disabled={selectedProjectIds.length === 0 || collectiveBuilding}
                                                    className="btn-primary gap-2 flex-1 sm:flex-none disabled:opacity-50"
                                                >
                                                    <Receipt size={15} /> {collectiveBuilding ? 'Lädt…' : 'Sammelrechnung'}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ── FINANCES TAB ── */}
                            {activeTab === 'finances' && (
                                <div className="space-y-6">
                                    {/* Summary cards */}
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest mb-1">Anzahl Rechnungen</div>
                                            <div className="ds-display">{invoices.length}</div>
                                            <div className="text-[11px] text-text-muted mt-0.5">{finalInvoices.length} final · {openInvoices.length} Entwurf</div>
                                        </div>
                                        <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest mb-1">Ø Rechnungswert</div>
                                            <div className="ds-display">{formatCurrency(finalInvoices.length > 0 ? totalRevenue / finalInvoices.length : 0)}</div>
                                            <div className="text-[11px] text-text-muted mt-0.5">über finalisierte Rechnungen</div>
                                        </div>
                                    </div>

                                    {/* Invoice List */}
                                    <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                        <h3 className="ds-caption mb-6 flex items-center gap-2">
                                            <Receipt size={16} className="text-text-placeholder" /> Rechnungs-Historie
                                        </h3>
                                        {invoices.length === 0 ? (
                                            <div className="text-center py-12 text-text-placeholder">
                                                <Receipt size={32} className="mx-auto mb-3 opacity-40" />
                                                <p className="text-sm">Noch keine Rechnungen.</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                {invoices.map(inv => {
                                                    const proj = projects.find(p => p.id === inv.project_id);
                                                    const isDraft = inv.status === 'draft';
                                                    const sm = inv.status === 'draft' ? { label: 'Entwurf', bg: 'var(--color-warning-subtle)', fg: 'var(--color-warning-text)', pill: 'bg-warning-subtle text-warning-text' }
                                                        : inv.status === 'sent' ? { label: 'Gesendet', bg: 'var(--color-success-subtle)', fg: 'var(--color-success-text)', pill: 'bg-success-subtle text-success-text' }
                                                        : inv.status === 'canceled' ? { label: 'Storniert', bg: 'var(--color-danger-subtle)', fg: 'var(--color-danger-text)', pill: 'bg-danger-subtle text-danger-text' }
                                                        : { label: 'Festgeschrieben', bg: 'var(--color-info-subtle)', fg: 'var(--color-info-text)', pill: 'bg-info-subtle text-info-text' };
                                                    return (
                                                        <a
                                                            key={inv.id}
                                                            href={`/projekte/${inv.project_id}`}
                                                            onClick={(e) => spaLinkClick(e, () => router.push(`/projekte/${inv.project_id}`))}
                                                            className="group w-full flex items-center gap-4 p-4 rounded-xl bg-subtle hover:bg-hover hover:shadow-sm border border-default hover:border-accent transition-all text-left"
                                                        >
                                                            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                                                                style={{ background: sm.bg, color: sm.fg }}>
                                                                {isDraft ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-2 mb-0.5">
                                                                    <span className="text-sm font-bold text-text-primary truncate group-hover:text-accent transition-colors">{inv.sequential_number || inv.invoice_number}</span>
                                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${sm.pill}`}>
                                                                        {sm.label}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-2 text-[10px] text-text-muted font-medium">
                                                                    <span className="truncate">{proj?.title || 'Unbekanntes Projekt'}</span>
                                                                    <span>·</span>
                                                                    <span>{new Date(inv.invoice_date).toLocaleDateString('de-DE')}</span>
                                                                </div>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <div className="text-sm font-black text-text-primary">{formatCurrency(Number(inv.total_gross) || 0)}</div>
                                                                <div className="text-[9px] text-text-muted uppercase tracking-widest font-bold">Brutto</div>
                                                            </div>
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* ── ACTIVITY TAB ── */}
                            {activeTab === 'activity' && (
                                <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                    <h3 className="ds-caption mb-6 flex items-center gap-2">
                                        <Activity size={16} className="text-text-placeholder" /> Aktivitäten & Logbuch
                                    </h3>

                                    {/* Create Log */}
                                    <div className="bg-subtle/50 p-4 rounded-xl border border-default mb-8">
                                        <input
                                            className="w-full bg-surface border rounded-lg px-4 py-2 text-sm font-bold text-text-primary placeholder-gray-400 focus:ring-2 focus:ring-accent outline-none mb-2"
                                            style={{ borderColor: logTitleError ? 'var(--color-danger)' : 'var(--border-default)' }}
                                            placeholder="Titel des Eintrags (z.B. Meeting Notiz)"
                                            value={newLog.title}
                                            onChange={e => { setNewLog({ ...newLog, title: e.target.value }); setLogTitleError(false); }}
                                        />
                                        <div className="mb-3">
                                            <RichTextEditor
                                                value={newLog.content}
                                                onChange={(html) => setNewLog({ ...newLog, content: html })}
                                                placeholder="Was gibt es Neues?"
                                                minHeight={90}
                                            />
                                        </div>
                                        <div className="flex justify-end">
                                            <button
                                                onClick={handlePostLog}
                                                disabled={isPostingLog}
                                                className="bg-text-primary text-surface px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 hover:brightness-110 transition disabled:opacity-50"
                                            >
                                                <Send size={14} /> Eintrag speichern
                                            </button>
                                        </div>
                                    </div>

                                    {/* Timeline */}
                                    {activityTimeline.length === 0 ? (
                                        <div className="text-center py-12 text-text-placeholder">
                                            <Activity size={32} className="mx-auto mb-3 opacity-40" />
                                            <p className="text-sm">Noch keine Aktivität.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-5">
                                            {activityTimeline.map(event => {
                                                const eventIcon = event.type === 'log' ? FileText : event.type === 'project_created' ? Briefcase : event.type === 'invoice_finalized' ? CheckCircle2 : Receipt;
                                                const Icon = eventIcon;
                                                const iconStyle: React.CSSProperties = event.type === 'log'
                                                    ? { background: 'var(--color-info-subtle)', color: 'var(--color-info-text)' }
                                                    : event.type === 'project_created'
                                                        ? { background: 'var(--accent-subtle)', color: 'var(--accent)' }
                                                        : event.type === 'invoice_finalized'
                                                            ? { background: 'var(--color-success-subtle)', color: 'var(--color-success-text)' }
                                                            : { background: 'var(--color-warning-subtle)', color: 'var(--color-warning-text)' };
                                                const isLog = event.type === 'log';
                                                const logRef = isLog ? logs.find(l => `log-${l.id}` === event.id) : null;
                                                const isEditingThis = logRef && editingLogId === logRef.id;

                                                return (
                                                    <div key={event.id} className="group relative pl-12">
                                                        <div className="absolute left-0 top-0 w-8 h-8 rounded-xl flex items-center justify-center" style={iconStyle}>
                                                            <Icon size={14} />
                                                        </div>
                                                        <div className="flex items-start justify-between mb-1">
                                                            <div className="min-w-0 flex-1">
                                                                <h4 className="font-bold text-text-primary text-sm">{isEditingThis ? 'Eintrag bearbeiten' : event.title}</h4>
                                                                <div className="text-[11px] text-text-placeholder flex items-center gap-2 mt-0.5">
                                                                    {event.author && <span className="font-medium text-text-muted">{event.author}</span>}
                                                                    {event.author && <span>·</span>}
                                                                    <span>{relativeTime(event.date)}</span>
                                                                </div>
                                                            </div>
                                                            {isLog && logRef && (isAdmin || currentUser?.id === logRef.author_id) && !editingLogId && (
                                                                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition">
                                                                    <button onClick={() => { setEditingLogId(logRef.id); setEditLogData({ title: logRef.title, content: logRef.content }) }} className="p-1 text-text-placeholder hover:text-text-primary"><Edit2 size={12} /></button>
                                                                    <button onClick={() => handleDeleteLog(logRef.id)} className="p-1 text-text-placeholder hover:text-[color:var(--color-danger)]"><Trash size={12} /></button>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {isEditingThis && logRef ? (
                                                            <div className="mt-2 space-y-2">
                                                                <input
                                                                    className="w-full border-b border-default py-2 font-bold text-sm outline-none bg-transparent"
                                                                    value={editLogData.title}
                                                                    onChange={e => setEditLogData({ ...editLogData, title: e.target.value })}
                                                                />
                                                                <RichTextEditor
                                                                    value={editLogData.content}
                                                                    onChange={(html) => setEditLogData({ ...editLogData, content: html })}
                                                                    placeholder="Inhalt"
                                                                    minHeight={90}
                                                                />
                                                                <div className="flex justify-end gap-2">
                                                                    <button onClick={() => setEditingLogId(null)} className="text-xs text-text-placeholder font-bold px-2 py-1 hover:bg-hover rounded">Abbrechen</button>
                                                                    <button onClick={handleUpdateLog} className="text-xs bg-text-primary text-surface px-3 py-1 rounded font-bold">Update</button>
                                                                </div>
                                                            </div>
                                                        ) : event.description ? (
                                                            <div className={`mt-2 ${isLog ? 'bg-subtle p-3 rounded-xl border border-default/50' : 'text-text-muted text-sm'}`}>
                                                                {isLog ? (
                                                                    <RichTextDisplay html={event.description} />
                                                                ) : (
                                                                    <a
                                                                        href={event.meta?.projectId ? `/projekte/${event.meta.projectId}` : undefined}
                                                                        onClick={(e) => spaLinkClick(e, () => { if (event.meta?.projectId) router.push(`/projekte/${event.meta.projectId}`); })}
                                                                        className="hover:text-accent transition-colors cursor-pointer"
                                                                    >
                                                                        {event.description}
                                                                    </a>
                                                                )}
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ── DOCUMENTS TAB ── */}
                            {activeTab === 'documents' && (
                                <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                    <h3 className="ds-caption mb-6 flex items-center gap-2">
                                        <Folder size={16} className="text-text-placeholder" /> Dokumente & Links ({allDocuments.length})
                                    </h3>
                                    {allDocuments.length === 0 ? (
                                        <div className="text-center py-12 text-text-placeholder">
                                            <Folder size={32} className="mx-auto mb-3 opacity-40" />
                                            <p className="text-sm">Keine Dokumente in den Projekten dieses Kunden.</p>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {allDocuments.map(doc => (
                                                <a
                                                    key={doc.id}
                                                    href={doc.url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="group flex items-start gap-3 p-4 rounded-xl bg-subtle hover:bg-hover hover:shadow-sm border border-default hover:border-accent transition-all"
                                                >
                                                    <div className="w-10 h-10 rounded-xl bg-surface border border-default flex items-center justify-center text-text-muted flex-shrink-0 group-hover:text-accent group-hover:border-accent transition-colors">
                                                        <FileText size={16} />
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="text-sm font-bold text-text-primary truncate group-hover:text-accent transition-colors">{doc.name}</div>
                                                        <div className="text-[10px] text-text-muted truncate uppercase tracking-widest font-bold mt-0.5">{doc.type} · {doc.project_title}</div>
                                                    </div>
                                                    <ExternalLink size={12} className="text-text-placeholder opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 mt-1" />
                                                </a>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ── TEAM TAB ── */}
                            {activeTab === 'team' && (
                                <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                                    <div className="flex items-center justify-between mb-6">
                                        <h3 className="ds-caption flex items-center gap-2">
                                            <UsersIcon size={16} className="text-text-placeholder" /> Team-Beteiligung
                                        </h3>
                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-text-muted">
                                            <Clock size={11} />
                                            {totalHours.toFixed(1)}h gesamt
                                        </div>
                                    </div>
                                    {teamStats.length === 0 ? (
                                        <div className="text-center py-12 text-text-placeholder">
                                            <UsersIcon size={32} className="mx-auto mb-3 opacity-40" />
                                            <p className="text-sm">Noch keine Zeit auf Projekten dieses Kunden erfasst.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {teamStats.map(({ employee, hours, lastEntry }) => {
                                                if (!employee) return null;
                                                const percentage = totalHours > 0 ? (hours / totalHours) * 100 : 0;
                                                return (
                                                    <div key={employee.id} className="p-4 rounded-xl bg-subtle border border-default">
                                                        <div className="flex items-center gap-3 mb-2">
                                                            {employee.avatar_url ? (
                                                                <img src={employee.avatar_url} className="w-10 h-10 rounded-full object-cover flex-shrink-0" alt={employee.name} />
                                                            ) : (
                                                                <div className="w-10 h-10 rounded-full bg-surface border border-default flex items-center justify-center text-xs font-bold text-text-primary flex-shrink-0">
                                                                    {employee.initials || employee.name.substring(0, 2).toUpperCase()}
                                                                </div>
                                                            )}
                                                            <div className="flex-1 min-w-0">
                                                                <div className="text-sm font-bold text-text-primary truncate">{employee.name}</div>
                                                                <div className="text-[10px] text-text-muted">
                                                                    {employee.job_title || 'Mitarbeiter'} · Zuletzt erfasst {lastEntry ? new Date(lastEntry).toLocaleDateString('de-DE') : '—'}
                                                                </div>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <div className="text-sm font-black text-text-primary">{hours.toFixed(1)}h</div>
                                                                <div className="text-[9px] text-text-muted uppercase tracking-widest font-bold">{percentage.toFixed(0)}%</div>
                                                            </div>
                                                        </div>
                                                        <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                                                            <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${percentage}%` }} />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT COLUMN (1/3) — STAMMDATEN + CONTACTS */}
                    <div className="space-y-6">

                        {/* STAMMDATEN */}
                        <div className="card">
                            <div className="card-header px-6">
                                <div className="card-header-title">
                                    <span className="card-header-icon"><Building size={15} /></span>
                                    <span className="text-[13px] font-semibold text-text-primary">Stammdaten</span>
                                </div>
                            </div>
                            <div className="card-body space-y-4 px-6">
                                <InlineInfoRow icon={FileText} label="UID-Nummer" value={client.uid_number} editable={isAdmin} placeholder="z.B. ATU12345678" onSave={(v) => saveField('uid_number', v)} />
                                <InlineInfoRow icon={Building} label="Firmenwortlaut" value={client.full_name} editable={isAdmin} placeholder="z.B. Muster GmbH" onSave={(v) => saveField('full_name', v)} />
                                <InlineInfoRow
                                    icon={Globe}
                                    label="Website"
                                    value={client.website}
                                    displayValue={client.website ? client.website.replace(/^https?:\/\//, '') : ''}
                                    href={client.website ? (client.website.startsWith('http') ? client.website : `https://${client.website}`) : undefined}
                                    editable={isAdmin}
                                    placeholder="https://…"
                                    onSave={(v) => saveField('website', v)}
                                />
                                <InlineInfoRow icon={Mail} label="E-Mail" value={client.general_email} href={client.general_email ? `mailto:${client.general_email}` : undefined} editable={isAdmin} placeholder="office@firma.at" onSave={(v) => saveField('general_email', v)} />
                                <InlineInfoRow icon={Phone} label="Telefon" value={client.general_phone} href={client.general_phone ? `tel:${client.general_phone}` : undefined} editable={isAdmin} placeholder="+43 …" onSave={(v) => saveField('general_phone', v)} />
                                <InlineInfoRow icon={MapPin} label="Adresse" value={client.address} editable={isAdmin} placeholder="Straße, PLZ Ort" onSave={(v) => saveField('address', v)} />
                            </div>
                        </div>

                        <div className="bg-surface p-6 rounded-2xl border border-default shadow-sm">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="ds-caption">Ansprechpartner ({contacts.length})</h3>
                                {(!isAddingContact) && (
                                    <button onClick={() => setIsAddingContact(true)} className="p-2 bg-subtle hover:bg-hover rounded-lg transition text-text-muted hover:text-text-primary" title="Kontakt hinzufügen">
                                        <Plus size={18} />
                                    </button>
                                )}
                            </div>

                            <div className="space-y-4">
                                {contacts.map(contact => (
                                    <div key={contact.id} className="group bg-subtle/50 p-4 rounded-xl border border-default hover:border-accent/40 hover:shadow-sm transition relative">
                                        <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                                            <button onClick={() => setEditingContact(contact)} className="p-1.5 text-text-placeholder hover:text-accent transition" title="Kontakt bearbeiten">
                                                <Edit2 size={14} />
                                            </button>
                                            {(isAdmin || currentUser?.role === 'admin') && (
                                                <button onClick={() => handleDeleteContact(contact.id)} className="p-1.5 text-text-placeholder hover:text-[color:var(--color-danger)] transition" title="Kontakt löschen">
                                                    <Trash size={14} />
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-10 h-10 rounded-full bg-surface border border-default flex items-center justify-center text-text-placeholder font-bold shadow-sm">
                                                {contact.name.charAt(0)}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-bold text-text-primary text-sm truncate">
                                                    {contact.salutation === 'herr' ? 'Herr ' : contact.salutation === 'frau' ? 'Frau ' : ''}{contact.name}
                                                </div>
                                                <div className="text-xs text-text-muted truncate">{contact.role || 'Mitarbeiter'}</div>
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            {contact.email && (
                                                <a href={`mailto:${contact.email}`} className="flex items-center gap-2 text-xs text-text-secondary hover:text-accent transition group/link">
                                                    <Mail size={12} className="text-text-placeholder group-hover/link:text-accent" />
                                                    <span className="truncate">{contact.email}</span>
                                                </a>
                                            )}
                                            {contact.phone && (
                                                <a href={`tel:${contact.phone}`} className="flex items-center gap-2 text-xs text-text-secondary hover:text-[color:var(--color-success)] transition group/link">
                                                    <Phone size={12} className="text-text-placeholder group-hover/link:text-[color:var(--color-success)]" />
                                                    <span className="truncate">{contact.phone}</span>
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ))}

                                {contacts.length === 0 && (
                                    <div className="text-center py-12 px-4 rounded-xl border-2 border-dashed border-default text-text-placeholder text-sm">
                                        Keine Ansprechpartner.
                                        <br />
                                        <button onClick={() => setIsAddingContact(true)} className="text-accent font-bold hover:underline mt-2">Jetzt hinzufügen</button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                </div>

                <ConfirmModal
                    isOpen={confirmModal.isOpen}
                    onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
                    onConfirm={confirmModal.action}
                    title={confirmModal.title}
                    message={confirmModal.message}
                    type={confirmModal.type}
                    confirmText={confirmModal.confirmText}
                    cancelText={confirmModal.cancelText}
                    showCancel={confirmModal.showCancel}
                />

                <ContactModal
                    isOpen={isAddingContact || !!editingContact}
                    contact={editingContact}
                    onClose={() => { setIsAddingContact(false); setEditingContact(null); }}
                    onSave={handleSaveContact}
                />

                {/* Validierung vor der Sammel-Vorschau */}
                <PDFValidationModal
                    isOpen={showCollectiveValidation}
                    docType={collectiveDocType === 'invoice' ? 'Rechnung' : 'Angebot'}
                    issues={collectiveIssues}
                    onIgnore={() => { setShowCollectiveValidation(false); setShowCollectivePreview(true); }}
                    onCancel={() => setShowCollectiveValidation(false)}
                />

                {/* Sammel-PDF-Vorschau */}
                {showCollectivePreview && collectiveProjects && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-0 lg:p-4 animate-in fade-in duration-200">
                        <div className="bg-surface lg:rounded-2xl w-full max-w-6xl h-full lg:h-[94vh] flex flex-col shadow-2xl overflow-hidden border border-default">
                            <div className="p-4 border-b border-default flex justify-between items-center bg-surface">
                                <div className="flex items-center gap-2">
                                    <Receipt size={18} className="text-accent" />
                                    <h2 className="font-bold text-text-primary">
                                        {collectiveDocType === 'invoice' ? 'Sammelrechnung' : 'Sammelangebot'}-Vorschau · {collectiveProjects.length} Projekte
                                    </h2>
                                </div>
                                <button onClick={() => setShowCollectivePreview(false)} className="p-2 hover:bg-hover rounded-xl transition">
                                    <X size={18} className="text-text-muted" />
                                </button>
                            </div>
                            <div className="flex-1 bg-gray-500 overflow-hidden">
                                <PDFViewer width="100%" height="100%" className="border-none">
                                    <CollectivePDF
                                        docType={collectiveDocType}
                                        projects={collectiveProjects}
                                        agency={agencySettings}
                                        client={client}
                                        docNumber={collectiveDocNumber}
                                        docDate={new Date().toISOString()}
                                    />
                                </PDFViewer>
                            </div>
                            <div className="p-4 border-t border-default flex justify-end gap-3 bg-surface">
                                <button onClick={() => setShowCollectivePreview(false)} className="px-5 py-2 border border-default rounded-xl text-sm font-bold text-text-primary hover:bg-hover transition">
                                    Schließen
                                </button>
                                <PDFDownloadLink
                                    document={
                                        <CollectivePDF
                                            docType={collectiveDocType}
                                            projects={collectiveProjects}
                                            agency={agencySettings}
                                            client={client}
                                            docNumber={collectiveDocNumber}
                                            docDate={new Date().toISOString()}
                                        />
                                    }
                                    fileName={`${collectiveDocType === 'invoice' ? 'Sammelrechnung' : 'Sammelangebot'}_${(client?.name || 'Kunde').replace(/\s+/g, '-')}.pdf`}
                                    className="px-5 py-2 bg-accent text-surface rounded-xl text-sm font-bold hover:brightness-110 shadow-lg shadow-accent/20 inline-flex items-center gap-2"
                                >
                                    {({ loading }) => (<><Download size={15} /> {loading ? 'Generiert…' : 'PDF herunterladen'}</>)}
                                </PDFDownloadLink>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
