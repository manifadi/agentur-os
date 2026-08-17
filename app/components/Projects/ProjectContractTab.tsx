import React, { useState, useEffect, useRef } from 'react';
import { Project, AgencySettings, OrganizationTemplate, ClientContact, Client } from '../../types';
import { supabase } from '../../supabaseClient';
import { fillPlaceholders, buildGreeting, applyGreeting, PLACEHOLDER_HINT } from '../../utils/placeholders';
import { FileText, Eye, X, Plus, User, History, Edit3, Trash2, Send, Download } from 'lucide-react';
import { SelectRow } from './documentTabShared';
import { PDFDownloadLink, PDFViewer } from '@react-pdf/renderer';
import ContractPDF from '../Contracts/ContractPDF';
import ContactModal from '../Modals/ContactModal';
import ConfirmModal from '../Modals/ConfirmModal';
import PDFValidationModal from '../Modals/PDFValidationModal';
import TemplateSelect from '../UI/TemplateSelect';
import { validateOfferPdf, PdfFieldIssue } from '../../lib/pdfValidation';
import { toast } from 'sonner';

interface ProjectContractTabProps {
    project: Project;
    agencySettings: AgencySettings | null;
    templates: OrganizationTemplate[];
    onUpdateProject: (id: string, updates: Partial<Project>) => Promise<void | boolean>;
}

// ── Entwurf-Persistenz ──────────────────────────────────────────────────────
// Der Tab wird beim Tab-Wechsel komplett ausgehängt (ProjectDetail rendert ihn
// bedingt), damit ginge ungespeicherter Text verloren. Deshalb liegt ein
// Entwurf im localStorage — er existiert nur, solange es ungespeicherte
// Änderungen gibt, und wird beim Speichern automatisch wieder entfernt.
const DRAFT_PREFIX = 'vela:offer-draft:';

interface OfferDraft { intro: string; outro: string; contactId: string }

function readDraft(projectId: string): OfferDraft | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(DRAFT_PREFIX + projectId);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (typeof parsed?.intro !== 'string') return null;
        return parsed as OfferDraft;
    } catch {
        return null;
    }
}

export default function ProjectContractTab({ project, agencySettings, templates, onUpdateProject }: ProjectContractTabProps) {
    const [contractIntro, setContractIntro] = useState(() => readDraft(project.id)?.intro ?? (project.contract_intro || ''));
    const [contractOutro, setContractOutro] = useState(() => readDraft(project.id)?.outro ?? (project.contract_outro || ''));
    const [showPDFPreview, setShowPDFPreview] = useState(false);
    const [validationIssues, setValidationIssues] = useState<PdfFieldIssue[]>([]);
    const [showValidationModal, setShowValidationModal] = useState(false);

    // Vor der Vorschau/dem Export auf Best-Practice-Pflichtangaben prüfen.
    const openOfferPreview = () => {
        const issues = validateOfferPdf({
            agency: agencySettings,
            client: project.clients || null,
        });
        if (issues.length > 0) {
            setValidationIssues(issues);
            setShowValidationModal(true);
        } else {
            setShowPDFPreview(true);
        }
    };

    // Contact Logic
    const [contacts, setContacts] = useState<ClientContact[]>([]);
    const [selectedContactId, setSelectedContactId] = useState<string>(() => readDraft(project.id)?.contactId ?? (project.invoice_contact_id || ''));
    const [isAddingContact, setIsAddingContact] = useState(false);
    const [loadingContacts, setLoadingContacts] = useState(false);
    const [offerHistory, setOfferHistory] = useState<any[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (project.client_id) {
            fetchContacts();
            fetchHistory();
        }
    }, [project.client_id, project.id]);

    // Nur beim Wechsel auf ein ANDERES Projekt zurücksetzen.
    // Vorher hing dieser Effect an [project] — ProjectDetail reicht das Projekt
    // aber als frisch gespreadetes Objekt herein, also war die Identität bei
    // jedem Render neu und der Effect hat laufend die Eingaben überschrieben
    // (z.B. bei Realtime-Refetch oder Token-Refresh beim Fensterwechsel).
    const syncedProjectIdRef = useRef(project.id);
    useEffect(() => {
        if (syncedProjectIdRef.current === project.id) return;
        syncedProjectIdRef.current = project.id;
        const draft = readDraft(project.id);
        setContractIntro(draft?.intro ?? (project.contract_intro || ''));
        setContractOutro(draft?.outro ?? (project.contract_outro || ''));
        setSelectedContactId(draft?.contactId ?? (project.invoice_contact_id || ''));
        greetingInitRef.current = false;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [project.id]);

    const fetchContacts = async () => {
        setLoadingContacts(true);
        const { data } = await supabase.from('client_contacts').select('*').eq('client_id', project.client_id);
        if (data) setContacts(data);
        setLoadingContacts(false);
    };

    const fetchHistory = async () => {
        setLoadingHistory(true);
        const { data } = await supabase.from('project_offers').select('*').eq('project_id', project.id).order('created_at', { ascending: false });
        if (data) setOfferHistory(data);
        setLoadingHistory(false);
    };

    const handleSaveContractText = async () => {
        setIsSaving(true);
        await onUpdateProject(project.id, {
            contract_intro: contractIntro,
            contract_outro: contractOutro,
            invoice_contact_id: selectedContactId || null
        });
        const nextVersion = (offerHistory[0]?.version || 0) + 1;
        const { error } = await supabase.from('project_offers').insert([{
            project_id: project.id,
            organization_id: project.organization_id,
            offer_number: `${project.job_number}-${nextVersion}`,
            intro_text: contractIntro,
            outro_text: contractOutro,
            invoice_contact_id: selectedContactId || null,
            version: nextVersion
        }]);
        if (!error) fetchHistory();
        setIsSaving(false);
    };

    const selectedContactForFill = contacts.find(c => c.id === selectedContactId) || null;

    const applyTemplate = (type: 'intro' | 'outro', content: string) => {
        const filled = fillPlaceholders(content, selectedContactForFill, project.clients || null);
        if (type === 'intro') setContractIntro(filled);
        else setContractOutro(filled);
    };

    // Grußformel trigger-basiert an die Ansprechperson koppeln:
    // - Erstbefüllung (sobald Kontakte geladen): leeres Feld bekommt die Grußformel.
    // - Danach: wird die Person gewechselt, wird NUR die Anrede-Zeile ersetzt,
    //   der restliche Text bleibt erhalten.
    const greetingInitRef = useRef(false);
    const prevContactRef = useRef<string | null>(null);
    useEffect(() => {
        const contact = contacts.find(c => c.id === selectedContactId) || null;
        const greeting = buildGreeting(contact);
        if (!greetingInitRef.current) {
            if (selectedContactId && contacts.length === 0) return; // auf Kontakte warten
            greetingInitRef.current = true;
            prevContactRef.current = selectedContactId;
            setContractIntro(prev => (prev.trim() === '' ? greeting : prev));
            return;
        }
        if (prevContactRef.current !== selectedContactId) {
            prevContactRef.current = selectedContactId;
            setContractIntro(prev => applyGreeting(prev, greeting));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedContactId, contacts]);

    const handleContactChange = async (contactId: string) => {
        setSelectedContactId(contactId);
    };

    const handleSaveNewContact = async (contactData: Partial<ClientContact>) => {
        if (!project.clients) return;
        const { data, error } = await supabase.from('client_contacts').insert([{
            ...contactData,
            client_id: project.client_id,
            organization_id: project.organization_id
        }]).select().single();
        if (error) {
            toast.error('Fehler beim Erstellen des Kontakts: ' + error.message);
        } else if (data) {
            setContacts([...contacts, data]);
            setSelectedContactId(data.id);
            setIsAddingContact(false);
            await onUpdateProject(project.id, { invoice_contact_id: data.id });
        }
    };

    const [deleteOfferId, setDeleteOfferId] = useState<string | null>(null);

    const handleDeleteOffer = (id: string) => {
        setDeleteOfferId(id);
    };

    const performDeleteOffer = async () => {
        if (!deleteOfferId) return;
        const { error } = await supabase.from('project_offers').delete().eq('id', deleteOfferId);
        if (error) toast.error('Fehler beim Löschen: ' + error.message);
        else { toast.success('Angebot-Entwurf gelöscht.'); fetchHistory(); }
        setDeleteOfferId(null);
    };

    const selectedContact = contacts.find(c => c.id === selectedContactId) || null;
    const pdfProject = {
        ...project,
        invoice_contact: selectedContact || undefined
    };

    const hasChanges = contractIntro !== (project.contract_intro || '') ||
        contractOutro !== (project.contract_outro || '') ||
        selectedContactId !== (project.invoice_contact_id || '');

    // Entwurf spiegeln, solange er vom gespeicherten Stand abweicht — dadurch
    // übersteht ungespeicherte Arbeit Tab-Wechsel, Fensterwechsel und Reload.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const key = DRAFT_PREFIX + project.id;
        try {
            if (hasChanges) {
                window.localStorage.setItem(key, JSON.stringify({
                    intro: contractIntro, outro: contractOutro, contactId: selectedContactId,
                }));
            } else {
                window.localStorage.removeItem(key);
            }
        } catch { /* z.B. Private Mode / Quota — Entwurf ist nur Komfort */ }
    }, [project.id, hasChanges, contractIntro, contractOutro, selectedContactId]);

    // Ungespeicherte Änderungen verwerfen und auf den gespeicherten Stand zurück.
    const discardChanges = () => {
        setContractIntro(project.contract_intro || '');
        setContractOutro(project.contract_outro || '');
        setSelectedContactId(project.invoice_contact_id || '');
        toast.success('Änderungen verworfen.');
    };

    return (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-5 pb-16">

            {/* ─ Angebot bearbeiten ──────────────────────────────── */}
            <div className="card">
                <div className="card-header">
                    <div className="card-header-title">
                        <span className="card-header-icon"><FileText size={15} /></span>
                        <h3 className="text-[14px] font-semibold text-text-primary">Angebot</h3>
                        {hasChanges && <span className="badge badge-warning">Ungespeichert</span>}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="w-56 max-w-[50vw]">
                            <SelectRow
                                icon={User}
                                label="Ansprechpartner"
                                value={selectedContactId}
                                onChange={handleContactChange}
                                placeholder="Standard (Kundendaten)"
                                options={contacts.map(c => ({ value: c.id, label: c.name }))}
                            />
                        </div>
                        <button
                            onClick={() => setIsAddingContact(true)}
                            title="Neuen Empfänger anlegen"
                            className="w-9 h-9 rounded-xl border border-dashed border-default bg-subtle text-text-muted hover:text-accent hover:border-accent hover:bg-accent-subtle/40 transition-all flex items-center justify-center shrink-0"
                        >
                            <Plus size={16} />
                        </button>
                    </div>
                </div>

                <div className="card-body grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Intro */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Einleitungstext</label>
                            <TemplateSelect
                                templates={templates.filter(t => t.type === 'intro')}
                                onSelect={(content) => applyTemplate('intro', content)}
                                emptyHint="Noch keine Einleitungs-Vorlagen"
                            />
                        </div>
                        <textarea
                            value={contractIntro}
                            onChange={(e) => setContractIntro(e.target.value)}
                            placeholder="Z.B. Sehr geehrter Herr Muster, anbei sende ich Ihnen unser Angebot…"
                            className="input-field h-44 resize-none leading-relaxed"
                        />
                        <div className="flex items-center justify-between gap-3 mt-1.5">
                            <span className="text-[11px] text-text-muted truncate" title={`Platzhalter werden mit den Empfänger-Daten gefüllt: ${PLACEHOLDER_HINT}`}>
                                Platzhalter: <span className="font-mono">{PLACEHOLDER_HINT}</span>
                            </span>
                            <span className="text-[11px] text-text-muted shrink-0">{contractIntro.length}</span>
                        </div>
                    </div>
                    {/* Outro */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Schlusstext / AGB</label>
                            <TemplateSelect
                                templates={templates.filter(t => t.type === 'outro')}
                                onSelect={(content) => applyTemplate('outro', content)}
                                emptyHint="Noch keine Schlusstexte / Abbinder"
                            />
                        </div>
                        <textarea
                            value={contractOutro}
                            onChange={(e) => setContractOutro(e.target.value)}
                            placeholder="Z.B. Wir freuen uns auf eine gute Zusammenarbeit…"
                            className="input-field h-44 resize-none leading-relaxed"
                        />
                        <div className="flex items-center justify-between gap-3 mt-1.5">
                            <span className="text-[11px] text-text-muted truncate">
                                Vorlagen pflegen: <span className="font-semibold text-text-secondary">Einstellungen → Vorlagen</span>
                            </span>
                            <span className="text-[11px] text-text-muted shrink-0">{contractOutro.length}</span>
                        </div>
                    </div>
                </div>

                <div className="card-footer">
                    {hasChanges && (
                        <button
                            onClick={discardChanges}
                            className="btn-ghost px-3 py-2 rounded-xl text-[13px] mr-auto"
                        >
                            Änderungen verwerfen
                        </button>
                    )}
                    <button
                        onClick={openOfferPreview}
                        className="btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13px]"
                    >
                        <Eye size={14} /> Vorschau
                    </button>
                    <button
                        onClick={handleSaveContractText}
                        disabled={isSaving}
                        className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13px] disabled:opacity-60"
                    >
                        <Send size={13} />
                        {isSaving ? 'Speichert…' : 'Angebot speichern'}
                    </button>
                </div>
            </div>

            {/* ─ Angebots-Historie ─────────────────────────────────── */}
            <div className="card">
                <div className="card-header">
                    <div className="card-header-title">
                        <History size={15} className="text-text-muted" />
                        <h3 className="text-[14px] font-semibold text-text-primary">Versionen</h3>
                    </div>
                    {offerHistory.length > 0 && (
                        <span className="badge badge-default">{offerHistory.length}</span>
                    )}
                </div>

                {offerHistory.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon"><FileText size={20} /></div>
                        <p className="empty-state-title">Noch keine Versionen</p>
                        <p className="empty-state-subtitle">Wenn du ein Angebot speicherst, erscheint es hier mit Versionsverlauf.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-default">
                        {offerHistory.map((h, idx) => {
                            const contact = contacts.find(c => c.id === h.invoice_contact_id);
                            const isLatest = idx === 0;
                            return (
                                <div key={h.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-hover transition-colors group">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isLatest ? 'bg-accent-subtle text-accent' : 'bg-subtle text-text-muted'}`}>
                                            <FileText size={16} />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 mb-0.5">
                                                <span className="list-item-title">{h.offer_number}</span>
                                                {isLatest && <span className="badge badge-accent">Aktuell</span>}
                                            </div>
                                            <div className="list-item-subtitle">
                                                {new Date(h.created_at).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                {' · '}Version {h.version}
                                                {contact && <> · {contact.name}</>}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => {
                                                setContractIntro(h.intro_text || '');
                                                setContractOutro(h.outro_text || '');
                                                setSelectedContactId(h.invoice_contact_id || '');
                                            }}
                                            className="p-2 text-accent hover:bg-accent/10 rounded-lg transition-colors"
                                            title="Laden & bearbeiten"
                                        >
                                            <Edit3 size={15} />
                                        </button>
                                        <button
                                            onClick={() => {
                                                setContractIntro(h.intro_text || '');
                                                setContractOutro(h.outro_text || '');
                                                setSelectedContactId(h.invoice_contact_id || '');
                                                setShowPDFPreview(true);
                                            }}
                                            className="p-2 text-text-muted hover:text-text-primary hover:bg-hover rounded-lg transition-colors"
                                            title="Vorschau"
                                        >
                                            <Eye size={15} />
                                        </button>
                                        <button
                                            onClick={() => handleDeleteOffer(h.id)}
                                            className="p-2 text-text-muted hover:text-danger hover:bg-danger-subtle rounded-lg transition-colors"
                                            title="Löschen"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* PDF Preview Modal */}
            {showPDFPreview && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-0 lg:p-4 animate-in fade-in duration-200 !mt-0">
                    <div className="bg-surface lg:rounded-2xl w-full max-w-6xl h-full lg:h-[94vh] flex flex-col shadow-2xl overflow-hidden border border-default">
                        <div className="p-4 border-b border-default flex justify-between items-center bg-surface">
                            <div className="flex items-center gap-2">
                                <FileText size={18} className="text-accent" />
                                <h2 className="font-bold text-text-primary">Vorschau – Vertrag & Angebot</h2>
                            </div>
                            <button onClick={() => setShowPDFPreview(false)} className="p-2 hover:bg-hover rounded-xl transition">
                                <X size={18} className="text-text-muted" />
                            </button>
                        </div>
                        <div className="flex-1 bg-gray-500 overflow-hidden">
                            <PDFViewer width="100%" height="100%" className="border-none">
                                <ContractPDF
                                    project={pdfProject}
                                    agency={agencySettings}
                                    client={project.clients || null}
                                    intro={contractIntro}
                                    outro={contractOutro}
                                />
                            </PDFViewer>
                        </div>
                        <div className="p-4 border-t border-default flex justify-end gap-3 bg-surface">
                            <button onClick={() => setShowPDFPreview(false)} className="px-5 py-2 border border-default rounded-xl text-sm font-bold text-text-primary hover:bg-hover transition">
                                Schließen
                            </button>
                            <PDFDownloadLink
                                document={
                                    <ContractPDF
                                        project={pdfProject}
                                        agency={agencySettings}
                                        client={project.clients || null}
                                        intro={contractIntro}
                                        outro={contractOutro}
                                    />
                                }
                                fileName={`Angebot_${project.job_number || 'Entwurf'}.pdf`}
                                className="px-5 py-2 bg-accent text-surface rounded-xl text-sm font-bold hover:brightness-110 shadow-lg shadow-accent/20 flex items-center gap-2"
                            >
                                {({ loading }) => (
                                    <>
                                        <Download size={14} />
                                        {loading ? 'Generiert...' : 'PDF Herunterladen'}
                                    </>
                                )}
                            </PDFDownloadLink>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Contact Modal */}
            <ContactModal
                isOpen={isAddingContact}
                onClose={() => setIsAddingContact(false)}
                onSave={handleSaveNewContact}
            />

            <ConfirmModal
                isOpen={!!deleteOfferId}
                title="Angebot-Entwurf löschen?"
                message="Der Entwurf wird unwiderruflich entfernt. Bereits versendete Angebote bleiben davon unberührt."
                onConfirm={performDeleteOffer}
                onCancel={() => setDeleteOfferId(null)}
                type="danger"
                confirmText="Löschen"
            />

            <PDFValidationModal
                isOpen={showValidationModal}
                docType="Angebot"
                issues={validationIssues}
                onIgnore={() => { setShowValidationModal(false); setShowPDFPreview(true); }}
                onCancel={() => setShowValidationModal(false)}
            />
        </div>
    );
}
