import React, { useState, useEffect, useRef } from 'react';
import { Project, AgencySettings, OrganizationTemplate, ClientContact } from '../../types';
import { supabase } from '../../supabaseClient';
import { fillPlaceholders, buildGreeting, applyGreeting } from '../../utils/placeholders';
import { useTranslation } from 'react-i18next';
import { Pencil, Eye, Trash2 } from 'lucide-react';
import { totalNet } from '../../utils/projectFinance';
import { ContactField, DocText, PdfPreview, SummaryCard, eur } from './documentTabShared';
import { PDFDownloadLink, PDFViewer } from '@react-pdf/renderer';
import ContractPDF from '../Contracts/ContractPDF';
import ContactModal from '../Modals/ContactModal';
import ConfirmModal from '../Modals/ConfirmModal';
import PDFValidationModal from '../Modals/PDFValidationModal';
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
    const { t, i18n } = useTranslation();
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
    const [offerHistory, setOfferHistory] = useState<any[]>([]);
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
        const { data } = await supabase.from('client_contacts').select('*').eq('client_id', project.client_id);
        if (data) setContacts(data);
    };

    const fetchHistory = async () => {
        const { data } = await supabase.from('project_offers').select('*').eq('project_id', project.id).order('created_at', { ascending: false });
        if (data) setOfferHistory(data);
    };

    const handleSaveContractText = async () => {
        setIsSaving(true);
        const ok = await onUpdateProject(project.id, {
            contract_intro: contractIntro,
            contract_outro: contractOutro,
            invoice_contact_id: selectedContactId || null
        });
        if (ok === false) { setIsSaving(false); return; } // Fehlermeldung kommt vom Aufrufer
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
        if (error) toast.error(`${t('offer.saveError')} ${error.message}`);
        else { toast.success(t('offer.saved', { version: nextVersion })); fetchHistory(); }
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

    const handleSaveNewContact = async (contactData: Partial<ClientContact>) => {
        if (!project.clients) return;
        const { data, error } = await supabase.from('client_contacts').insert([{
            ...contactData,
            client_id: project.client_id,
            organization_id: project.organization_id
        }]).select().single();
        if (error) {
            toast.error(`${t('clients.contactError')} ${error.message}`);
        } else if (data) {
            setContacts([...contacts, data]);
            setSelectedContactId(data.id);
            setIsAddingContact(false);
            await onUpdateProject(project.id, { invoice_contact_id: data.id });
        }
    };

    const [deleteOfferId, setDeleteOfferId] = useState<string | null>(null);

    const performDeleteOffer = async () => {
        if (!deleteOfferId) return;
        const { error } = await supabase.from('project_offers').delete().eq('id', deleteOfferId);
        if (error) toast.error(`${t('offer.deleteError')} ${error.message}`);
        else { fetchHistory(); }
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
    };

    const load = (h: any) => {
        setContractIntro(h.intro_text || '');
        setContractOutro(h.outro_text || '');
        setSelectedContactId(h.invoice_contact_id || '');
    };

    const net = totalNet(project.sections?.flatMap(x => x.positions || []) || project.positions || []);
    const taxPct = agencySettings?.default_tax_rate ?? 20;
    const document = <ContractPDF project={pdfProject} agency={agencySettings} client={project.clients || null} intro={contractIntro} outro={contractOutro} />;

    return (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
            <div className="space-y-6 min-w-0">
                <section className="card p-7 space-y-6 !overflow-visible">
                    <div className="max-w-sm">
                        <ContactField label={t('offer.contact')} contacts={contacts} value={selectedContactId} onChange={setSelectedContactId} onAdd={() => setIsAddingContact(true)} />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <DocText type="intro" label={t('docs.intro')} value={contractIntro} onChange={setContractIntro} templates={templates} onTemplate={c => applyTemplate('intro', c)} />
                        <DocText type="outro" label={t('docs.outro')} value={contractOutro} onChange={setContractOutro} templates={templates} onTemplate={c => applyTemplate('outro', c)} />
                    </div>
                </section>

                {offerHistory.length > 0 && (
                    <section className="card">
                        <h2 className="ds-title px-7 pt-6 pb-3">{t('offer.versions')}</h2>
                        <table className="w-full text-left text-[13px]">
                            <tbody>
                                {offerHistory.map((h, idx) => (
                                    <tr key={h.id} className="group h-14 border-t border-subtle">
                                        <td className="pl-7 pr-3">
                                            <span className="flex items-center gap-2.5 text-[14px] font-semibold text-text-primary whitespace-nowrap">{h.offer_number}{idx === 0 && <span className="badge badge-default">{t('offer.current')}</span>}</span>
                                        </td>
                                        <td className="px-3 text-text-muted">{contacts.find(c => c.id === h.invoice_contact_id)?.name}</td>
                                        <td className="px-3 text-text-muted tabular-nums whitespace-nowrap">{new Date(h.created_at).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td>
                                        <td className="pr-5">
                                            <span className="flex justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                <button type="button" onClick={() => load(h)} className="side-icon-btn !w-8 !h-8" title={t('offer.load')} aria-label={`${h.offer_number}: ${t('offer.load')}`}><Pencil size={14} /></button>
                                                <button type="button" onClick={() => { load(h); setShowPDFPreview(true); }} className="side-icon-btn !w-8 !h-8" title={t('docs.preview')} aria-label={`${h.offer_number}: ${t('docs.preview')}`}><Eye size={15} /></button>
                                                <button type="button" onClick={() => setDeleteOfferId(h.id)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={`${h.offer_number}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </section>
                )}
            </div>

            <SummaryCard
                title={t('offer.title')}
                badge={hasChanges && <span className="badge badge-warning">{t('docs.unsaved')}</span>}
                amount={net * (1 + taxPct / 100)}
                sub={t('docs.inclTax', { rate: taxPct })}
                facts={[[t('docs.net'), eur(net)], [t('docs.tax'), eur(net * taxPct / 100)]]}
            >
                <button type="button" onClick={openOfferPreview} className="btn-secondary w-full">{t('docs.preview')}</button>
                <button type="button" onClick={handleSaveContractText} disabled={isSaving} className="btn-dark w-full">{t('offer.save')}</button>
                {hasChanges && <button type="button" onClick={discardChanges} className="btn-ghost w-full min-h-[36px]">{t('docs.discard')}</button>}
            </SummaryCard>

            {showPDFPreview && (
                <PdfPreview
                    title={t('offer.title')} onClose={() => setShowPDFPreview(false)}
                    footer={
                        <PDFDownloadLink document={document} fileName={`Angebot_${project.job_number || 'Entwurf'}.pdf`} className="btn-dark">
                            {({ loading }) => <>{t(loading ? 'common.loading' : 'docs.download')}</>}
                        </PDFDownloadLink>
                    }
                >
                    <PDFViewer width="100%" height="100%" className="border-none">{document}</PDFViewer>
                </PdfPreview>
            )}
            <ContactModal isOpen={isAddingContact} onClose={() => setIsAddingContact(false)} onSave={handleSaveNewContact} />
            <ConfirmModal isOpen={!!deleteOfferId} title={t('offer.deleteTitle')} message={t('offer.deleteText')} onConfirm={performDeleteOffer} onCancel={() => setDeleteOfferId(null)} confirmText={t('common.delete')} />
            <PDFValidationModal
                isOpen={showValidationModal} docType="Angebot" issues={validationIssues}
                onIgnore={() => { setShowValidationModal(false); setShowPDFPreview(true); }}
                onCancel={() => setShowValidationModal(false)}
            />
        </div>
    );
}
