import React, { useState, useEffect, useRef } from 'react';
import { Project, AgencySettings, OrganizationTemplate, ClientContact, ProjectInvoice, ProjectPosition, Employee } from '../../types';
import { supabase } from '../../supabaseClient';
import { fillPlaceholders, buildGreeting, applyGreeting, PLACEHOLDER_HINT } from '../../utils/placeholders';
import { FileText, Eye, X, Plus, User, History, Download, Trash2, AlertCircle, Receipt, Edit3, Lock, Send, RotateCcw, ShieldCheck } from 'lucide-react';
import { PDFDownloadLink, PDFViewer, pdf } from '@react-pdf/renderer';
import InvoicePDF from '../Contracts/InvoicePDF';
import ContactModal from '../Modals/ContactModal';
import ConfirmModal from '../Modals/ConfirmModal';
import PDFValidationModal from '../Modals/PDFValidationModal';
import TemplateSelect from '../UI/TemplateSelect';
import { validateInvoicePdf, PdfFieldIssue } from '../../lib/pdfValidation';
import { SelectRow, Field, SectionDivider, Disclosure, Segmented } from './documentTabShared';
import { toast } from 'sonner';

interface ProjectInvoiceTabProps {
    project: Project;
    agencySettings: AgencySettings | null;
    templates: OrganizationTemplate[];
    employees: Employee[];
    // Rückgabe optional: false = Speichern fehlgeschlagen (siehe /projekte/[id]).
    onUpdateProject: (id: string, updates: Partial<Project>) => Promise<void | boolean>;
}

// ── Entwurf-Persistenz ──────────────────────────────────────────────────────
// Wie im Angebots-Tab: ProjectDetail hängt den Tab beim Wechsel aus, wodurch
// ein halbfertiges Rechnungs-Formular verloren ginge. Der Entwurf liegt daher
// im localStorage und wird entfernt, sobald das Formular wieder leer ist.
const INVOICE_DRAFT_PREFIX = 'vela:invoice-draft:';

interface InvoiceDraft {
    billingType: 'full' | 'fraction' | 'positions';
    billingFraction: number;
    customPercentage: string;
    selectedPositions: { position_id: string; percentage: number }[];
    introText: string;
    outroText: string;
    purchaseOrderNumber: string;
    documentDate: string;
    serviceDateFrom: string;
    serviceDateTo: string;
    invoiceContactId: string;
    signerEmployeeId: string;
}

function readInvoiceDraft(projectId: string): Partial<InvoiceDraft> | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(INVOICE_DRAFT_PREFIX + projectId);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed as Partial<InvoiceDraft> : null;
    } catch {
        return null;
    }
}

export default function ProjectInvoiceTab({ project, agencySettings, templates, employees, onUpdateProject }: ProjectInvoiceTabProps) {
    // Einmalig beim Mounten lesen (lazy Initializer), nicht bei jedem Render.
    const [initialDraft] = useState(() => readInvoiceDraft(project.id));
    const [invoices, setInvoices] = useState<ProjectInvoice[]>([]);
    const [loading, setLoading] = useState(true);
    const [showPDFPreview, setShowPDFPreview] = useState(false);
    const [validationIssues, setValidationIssues] = useState<PdfFieldIssue[]>([]);
    const [showValidationModal, setShowValidationModal] = useState(false);
    const [activeInvoice, setActiveInvoice] = useState<Partial<ProjectInvoice> | null>(null);
    const [invoiceToDelete, setInvoiceToDelete] = useState<string | null>(null);
    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null); // läuft gerade Festschreiben/Storno
    const [stornoTarget, setStornoTarget] = useState<ProjectInvoice | null>(null);
    // Beauftragungs-Sperre: ohne Auftrag darf keine Rechnung entstehen.
    const [commissionPrompt, setCommissionPrompt] = useState<null | 'create' | 'finalize'>(null);
    const [commissionBusy, setCommissionBusy] = useState(false);
    // Rechnung, die gerade festgeschrieben werden soll, aber Pflichtangaben vermissen lässt
    const [finalizeTarget, setFinalizeTarget] = useState<ProjectInvoice | null>(null);
    // Das Formular ist bewusst eingeklappt, sobald es schon Rechnungen gibt —
    // der Tab soll zuerst zeigen, was existiert, statt ein langes Formular.
    // Bei wiederhergestelltem Entwurf direkt offen — sonst läge die angefangene
    // Rechnung unsichtbar hinter einem zugeklappten Formular.
    const [showForm, setShowForm] = useState(!!initialDraft);

    const isCommissioned = !!project.is_commissioned;

    // Steuersatz aus den Agentur-Einstellungen (§ 11 UStG verlangt Satz UND Betrag —
    // beides muss zum tatsächlich gerechneten Wert passen, daher nicht hartkodiert).
    const taxRatePct = agencySettings?.default_tax_rate ?? 20;
    const taxRate = taxRatePct / 100;

    // Draft State — Startwerte kommen aus dem gespeicherten Entwurf, sofern vorhanden.
    const [billingType, setBillingType] = useState<'full' | 'fraction' | 'positions'>(initialDraft?.billingType ?? 'full');
    const [billingFraction, setBillingFraction] = useState<number>(initialDraft?.billingFraction ?? 1);
    const [customPercentage, setCustomPercentage] = useState<string>(initialDraft?.customPercentage ?? '');
    const [selectedPositions, setSelectedPositions] = useState<{ position_id: string, percentage: number }[]>(initialDraft?.selectedPositions ?? []);
    const [introText, setIntroText] = useState(initialDraft?.introText ?? '');
    const [outroText, setOutroText] = useState(initialDraft?.outroText ?? '');
    const [purchaseOrderNumber, setPurchaseOrderNumber] = useState(initialDraft?.purchaseOrderNumber ?? '');
    const [documentDate, setDocumentDate] = useState(initialDraft?.documentDate ?? ''); // Belegdatum (optional)
    const [serviceDateFrom, setServiceDateFrom] = useState(initialDraft?.serviceDateFrom ?? ''); // Leistungsdatum von
    const [serviceDateTo, setServiceDateTo] = useState(initialDraft?.serviceDateTo ?? ''); // Leistungsdatum bis
    const [invoiceContactId, setInvoiceContactId] = useState(initialDraft?.invoiceContactId ?? (project.invoice_contact_id || ''));
    // Unterzeichner / Ansprechperson im PDF — default: Projektleiter.
    const defaultSignerId = project.project_manager_id || project.employees?.id || '';
    const [signerEmployeeId, setSignerEmployeeId] = useState(initialDraft?.signerEmployeeId ?? defaultSignerId);
    const signer = employees.find(e => e.id === signerEmployeeId) || null;

    const [contacts, setContacts] = useState<ClientContact[]>([]);
    const recipientContact = contacts.find(c => c.id === invoiceContactId) || null;
    const [isAddingContact, setIsAddingContact] = useState(false);
    const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
    const [currentVersion, setCurrentVersion] = useState(1);

    useEffect(() => {
        fetchInvoices();
        if (project.client_id) fetchContacts();
    }, [project.id, project.client_id]);

    // Grußformel trigger-basiert an den Rechnungsempfänger koppeln (s. Angebot):
    // Erstbefüllung bei leerem Feld, danach beim Wechsel nur die Anrede-Zeile ersetzen.
    const greetingInitRef = useRef(false);
    const prevContactRef = useRef<string | null>(null);
    useEffect(() => {
        const contact = contacts.find(c => c.id === invoiceContactId) || null;
        const greeting = buildGreeting(contact);
        if (!greetingInitRef.current) {
            if (invoiceContactId && contacts.length === 0) return; // auf Kontakte warten
            greetingInitRef.current = true;
            prevContactRef.current = invoiceContactId;
            setIntroText(prev => (prev.trim() === '' ? greeting : prev));
            return;
        }
        if (prevContactRef.current !== invoiceContactId) {
            prevContactRef.current = invoiceContactId;
            setIntroText(prev => applyGreeting(prev, greeting));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [invoiceContactId, contacts]);

    const fetchInvoices = async () => {
        setLoading(true);
        const { data } = await supabase
            .from('project_invoices')
            .select('*')
            .eq('project_id', project.id)
            .order('created_at', { ascending: false });
        if (data) setInvoices(data);
        // Ohne bestehende Rechnung ist „neu anlegen" die einzig sinnvolle Aktion.
        if (!data || data.length === 0) setShowForm(true);
        setLoading(false);
    };

    const fetchContacts = async () => {
        const { data } = await supabase.from('client_contacts').select('*').eq('client_id', project.client_id);
        if (data) setContacts(data);
    };

    const getAlreadyBilledPercentage = (positionId: string) => {
        return invoices.reduce((acc, inv) => {
            if (inv.billing_type === 'full') return acc + 100;
            if (inv.billing_type === 'fraction') return acc + ((inv.billing_fraction || 0) * 100);
            if (inv.billing_type === 'positions') {
                const item = inv.billed_data.items?.find(i => i.position_id === positionId);
                return acc + (item?.percentage || 0);
            }
            return acc;
        }, 0);
    };

    const calculateProjectStats = () => {
        const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
        const totalNet = allPositions.reduce((sum, p) => sum + (p.unit_price * p.quantity), 0);
        const billedNet = allPositions.reduce((sum, p) => {
            const alreadyBilled = getAlreadyBilledPercentage(p.id);
            return sum + (p.unit_price * p.quantity * (alreadyBilled / 100));
        }, 0);
        const remainingNet = Math.max(0, totalNet - billedNet);
        return {
            totalNet, totalGross: totalNet * (1 + taxRate),
            billedNet, billedGross: billedNet * (1 + taxRate),
            remainingNet, remainingGross: remainingNet * (1 + taxRate)
        };
    };

    const calculateTotals = () => {
        let net = 0;
        const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
        if (billingType === 'full') {
            net = allPositions.reduce((sum, p) => {
                const alreadyBilled = getAlreadyBilledPercentage(p.id);
                const remainingPercent = Math.max(0, 100 - alreadyBilled);
                return sum + (p.unit_price * p.quantity * (remainingPercent / 100));
            }, 0);
        } else if (billingType === 'fraction') {
            const fraction = customPercentage ? (parseFloat(customPercentage) / 100) : billingFraction;
            net = allPositions.reduce((sum, p) => {
                const alreadyBilled = getAlreadyBilledPercentage(p.id);
                const remainingPercent = Math.max(0, 100 - alreadyBilled);
                const toBillPercent = remainingPercent * fraction;
                return sum + (p.unit_price * p.quantity * (toBillPercent / 100));
            }, 0);
        } else if (billingType === 'positions') {
            net = selectedPositions.reduce((sum, sp) => {
                const pos = allPositions.find(p => p.id === sp.position_id);
                if (!pos) return sum;
                return sum + (pos.unit_price * pos.quantity * (sp.percentage / 100));
            }, 0);
        }
        const tax = net * taxRate;
        return { net, tax, gross: net + tax };
    };

    const handleSaveInvoice = async (status: 'draft' | 'final' = 'draft') => {
        // Sicherungsautomatismus: ohne erteilten Auftrag entsteht keine Rechnung.
        // Der Dialog stellt nur die Beauftragung um — angelegt wird bewusst nichts.
        if (!isCommissioned) { setCommissionPrompt('create'); return; }
        // Leistungszeitraum: von darf nicht nach bis liegen.
        if (serviceDateFrom && serviceDateTo && serviceDateFrom > serviceDateTo) {
            toast.error('Das Leistungsdatum „von" darf nicht nach „bis" liegen.');
            return;
        }
        const totals = calculateTotals();
        const fraction = customPercentage ? (parseFloat(customPercentage) / 100) : billingFraction;
        const invoiceData: any = {
            project_id: project.id,
            organization_id: project.organization_id,
            invoice_number: project.job_number,
            billing_type: billingType,
            billing_fraction: billingType === 'fraction' ? fraction : undefined,
            billed_data: {
                items: billingType === 'positions' ? selectedPositions.map(sp => {
                    const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
                    const pos = allPositions.find(p => p.id === sp.position_id);
                    return { ...sp, amount: pos ? (pos.unit_price * pos.quantity * (sp.percentage / 100)) : 0 };
                }) : undefined,
                title: billingType === 'full' ? 'Gesamtabrechnung' : (billingType === 'fraction' ? `Teilabrechnung (${Math.round(fraction * 100)}% vom Rest)` : 'Einzelaufstellung')
            },
            total_net: totals.net,
            total_tax: totals.tax,
            total_gross: totals.gross,
            intro_text: introText,
            outro_text: outroText,
            purchase_order_number: purchaseOrderNumber.trim() || null,
            document_date: documentDate || null,
            service_date_from: serviceDateFrom || null,
            service_date_to: serviceDateTo || null,
            invoice_contact_id: invoiceContactId || null,
            signer_employee_id: signerEmployeeId || null,
            status,
            version: currentVersion
        };

        let result;
        if (editingInvoiceId && status === 'draft') {
            result = await supabase.from('project_invoices').update(invoiceData).eq('id', editingInvoiceId);
        } else {
            result = await supabase.from('project_invoices').insert([invoiceData]);
        }

        if (result?.error) {
            toast.error('Fehler beim Speichern: ' + result.error.message);
        } else {
            fetchInvoices();
            resetDraft();
            // Nach dem Speichern zurück zur Liste — die neue Rechnung ist dort
            // sofort sichtbar, statt hinter dem noch offenen Formular zu liegen.
            setShowForm(false);
            toast.success(status === 'final' ? 'Rechnung finalisiert.' : 'Rechnung gespeichert.');
        }
    };

    // Vor der Vorschau/dem Export auf Pflichtangaben (§ 11 UStG) prüfen.
    const openInvoicePreview = () => {
        const t = calculateTotals();
        const issues = validateInvoicePdf({
            agency: agencySettings,
            client: project.clients || null,
            invoice: {
                total_net: t.net,
                total_tax: t.tax,
                total_gross: t.gross,
                service_date_from: serviceDateFrom || null,
                service_date_to: serviceDateTo || null,
                outro_text: outroText,
                billed_data: {
                    title: billingType === 'full'
                        ? 'Gesamtabrechnung'
                        : billingType === 'fraction' ? 'Teilabrechnung' : 'Einzelaufstellung',
                },
            },
            signer,
        });
        if (issues.length > 0) {
            setValidationIssues(issues);
            setShowValidationModal(true);
        } else {
            setShowPDFPreview(true);
        }
    };

    // Entwurf spiegeln, solange das Formular nicht dem Ausgangszustand entspricht
    // (identisch zu dem, was resetDraft() herstellt). Dadurch übersteht eine
    // halbfertige Rechnung Tab-Wechsel, Fensterwechsel und Reload.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const key = INVOICE_DRAFT_PREFIX + project.id;
        const isPristine =
            billingType === 'full' &&
            billingFraction === 1 &&
            customPercentage === '' &&
            selectedPositions.length === 0 &&
            introText === '' &&
            outroText === '' &&
            purchaseOrderNumber === '' &&
            documentDate === '' &&
            serviceDateFrom === '' &&
            serviceDateTo === '' &&
            invoiceContactId === (project.invoice_contact_id || '') &&
            signerEmployeeId === defaultSignerId;
        try {
            if (isPristine) {
                window.localStorage.removeItem(key);
            } else {
                window.localStorage.setItem(key, JSON.stringify({
                    billingType, billingFraction, customPercentage, selectedPositions,
                    introText, outroText, purchaseOrderNumber, documentDate,
                    serviceDateFrom, serviceDateTo, invoiceContactId, signerEmployeeId,
                }));
            }
        } catch { /* z.B. Private Mode / Quota — Entwurf ist nur Komfort */ }
    }, [
        project.id, project.invoice_contact_id, defaultSignerId,
        billingType, billingFraction, customPercentage, selectedPositions,
        introText, outroText, purchaseOrderNumber, documentDate,
        serviceDateFrom, serviceDateTo, invoiceContactId, signerEmployeeId,
    ]);

    const resetDraft = () => {
        setBillingType('full');
        setBillingFraction(1);
        setCustomPercentage('');
        setSelectedPositions([]);
        setIntroText('');
        setOutroText('');
        setPurchaseOrderNumber('');
        setDocumentDate('');
        setServiceDateFrom('');
        setServiceDateTo('');
        setInvoiceContactId(project.invoice_contact_id || '');
        setSignerEmployeeId(defaultSignerId);
        setEditingInvoiceId(null);
        setCurrentVersion(1);
    };

    const handleEditInvoice = (inv: ProjectInvoice) => {
        setShowForm(true);
        setBillingType(inv.billing_type);
        if (inv.billing_fraction) {
            const standardFractions = [1, 0.5, 0.33, 0.25];
            if (standardFractions.includes(inv.billing_fraction)) {
                setBillingFraction(inv.billing_fraction);
                setCustomPercentage('');
            } else {
                setBillingFraction(0);
                setCustomPercentage((inv.billing_fraction * 100).toString());
            }
        }
        setSelectedPositions(inv.billed_data.items?.map(i => ({ position_id: i.position_id, percentage: i.percentage })) || []);
        setIntroText(inv.intro_text || '');
        setOutroText(inv.outro_text || '');
        setPurchaseOrderNumber(inv.purchase_order_number || '');
        setDocumentDate(inv.document_date || '');
        setServiceDateFrom(inv.service_date_from || '');
        setServiceDateTo(inv.service_date_to || '');
        setInvoiceContactId(inv.invoice_contact_id || '');
        setSignerEmployeeId(inv.signer_employee_id || defaultSignerId);
        if (inv.status === 'draft') {
            setEditingInvoiceId(inv.id);
            setCurrentVersion(inv.version);
        } else {
            setEditingInvoiceId(null);
            setCurrentVersion(inv.version + 1);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDeleteInvoice = async (id: string) => {
        setInvoiceToDelete(id);
        setIsConfirmingDelete(true);
    };

    const confirmDeleteInvoice = async () => {
        if (!invoiceToDelete) return;
        const { error } = await supabase.from('project_invoices').delete().eq('id', invoiceToDelete);
        if (error) toast.error('Fehler beim Löschen: ' + error.message);
        else { toast.success('Rechnung gelöscht.'); fetchInvoices(); }
        setIsConfirmingDelete(false);
        setInvoiceToDelete(null);
    };

    // ── Compliance-Lebenszyklus (GoBD/BAO) ──────────────────────────────────
    const renderInvoiceBlob = async (inv: ProjectInvoice) => {
        const signer = employees.find(e => e.id === inv.signer_employee_id) || null;
        return await pdf(
            <InvoicePDF project={project} invoice={inv} agency={agencySettings} client={project.clients || null} signer={signer} />
        ).toBlob();
    };

    // Entwurf festschreiben: RPC vergibt zuerst die lückenlose Nummer + sperrt,
    // danach wird das PDF MIT dieser Nummer gerendert, ins Archiv geladen und der
    // Pfad nachgetragen (eingefrorenes WORM-PDF).
    const finalizeInvoice = async (inv: ProjectInvoice, skipValidation = false) => {
        if (busyId) return;
        // Festschreiben vergibt die lückenlose Nummer — das ist der Moment, in dem
        // die Rechnung rechtlich entsteht. Ohne Auftrag bleibt der Schritt gesperrt.
        if (!isCommissioned) { setCommissionPrompt('finalize'); return; }

        // Letzter Pflichtangaben-Check vor dem Festschreiben: danach ist die
        // Rechnung unveränderbar und nur noch per Storno korrigierbar.
        if (!skipValidation) {
            const issues = validateInvoicePdf({
                agency: agencySettings,
                client: project.clients || null,
                invoice: inv,
                signer: employees.find(e => e.id === inv.signer_employee_id) || null,
            }).filter(i => i.severity === 'pflicht');
            if (issues.length > 0) {
                setFinalizeTarget(inv);
                setValidationIssues(issues);
                return;
            }
        }

        setBusyId(inv.id);
        try {
            const { data, error } = await supabase.rpc('finalize_invoice', { p_invoice_id: inv.id, p_pdf_url: null });
            if (error) { toast.error('Festschreiben fehlgeschlagen: ' + error.message); return; }
            const finalized = (data as ProjectInvoice) || inv;

            let archived = false;
            try {
                const blob = await renderInvoiceBlob(finalized);
                const path = `${project.organization_id}/${inv.id}.pdf`;
                const up = await supabase.storage.from('invoices').upload(path, blob, { upsert: true, contentType: 'application/pdf' });
                if (!up.error) {
                    const { error: pdfErr } = await supabase.rpc('set_invoice_pdf', { p_invoice_id: inv.id, p_pdf_url: path });
                    archived = !pdfErr;
                }
            } catch { /* PDF-Archiv optional — Festschreiben gilt trotzdem */ }

            toast.success(archived
                ? `Festgeschrieben als ${finalized.sequential_number} & archiviert.`
                : `Festgeschrieben als ${finalized.sequential_number} (PDF-Archiv übersprungen).`);
            fetchInvoices();
        } finally { setBusyId(null); }
    };

    const markSent = async (inv: ProjectInvoice) => {
        const { error } = await supabase.rpc('mark_invoice_sent', { p_invoice_id: inv.id });
        if (error) { toast.error('Fehler: ' + error.message); return; }
        toast.success('Als gesendet markiert.'); fetchInvoices();
    };

    const performStorno = async () => {
        const inv = stornoTarget; if (!inv) return;
        setStornoTarget(null); setBusyId(inv.id);
        try {
            const { error } = await supabase.rpc('cancel_invoice', { p_invoice_id: inv.id, p_pdf_url: null });
            if (error) { toast.error('Storno fehlgeschlagen: ' + error.message); return; }
            toast.success('Storniert — Stornorechnung erstellt.'); fetchInvoices();
        } finally { setBusyId(null); }
    };

    const openFrozenPdf = async (inv: ProjectInvoice) => {
        if (!inv.pdf_url) { toast.error('Kein archiviertes PDF vorhanden.'); return; }
        const { data, error } = await supabase.storage.from('invoices').createSignedUrl(inv.pdf_url, 3600);
        if (error || !data?.signedUrl) { toast.error('PDF konnte nicht geöffnet werden.'); return; }
        window.open(data.signedUrl, '_blank');
    };

    // „Ja, ist beauftragt" — stellt ausschließlich das Projekt um. Die Rechnung
    // wird bewusst NICHT miterstellt: der Nutzer soll den Beleg danach nochmals
    // bewusst auslösen (Vier-Augen-Gedanke bei einer rechtsverbindlichen Forderung).
    const confirmCommissioned = async () => {
        setCommissionBusy(true);
        try {
            const ok = await onUpdateProject(project.id, {
                is_commissioned: true,
                commissioned_at: new Date().toISOString(),
            });
            if (ok === false) return; // Fehler-Toast kommt vom Aufrufer
            setCommissionPrompt(null);
            toast.success('Projekt ist jetzt beauftragt — Rechnung kann nun erstellt werden.');
        } finally {
            setCommissionBusy(false);
        }
    };

    const INVOICE_STATUS_META: Record<string, { label: string; cls: string }> = {
        draft:    { label: 'Entwurf',         cls: 'bg-warning-subtle text-warning-text' },
        final:    { label: 'Festgeschrieben',  cls: 'bg-info-subtle text-info-text' },
        sent:     { label: 'Gesendet',         cls: 'bg-success-subtle text-success-text' },
        canceled: { label: 'Storniert',        cls: 'bg-danger-subtle text-danger-text' },
    };

    const stats = calculateProjectStats();
    const totals = calculateTotals();
    const billedPct = stats.totalGross > 0 ? Math.round((stats.billedGross / stats.totalGross) * 100) : 0;

    return (
        <div className="space-y-5 pb-16 animate-in fade-in slide-in-from-bottom-2 duration-300">

            {/* ─ Beauftragungs-Sperre ─────────────────────────────── */}
            {!isCommissioned && (
                <div className="rounded-2xl border border-warning-border bg-warning-subtle px-4 py-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <AlertCircle size={16} className="text-warning-text shrink-0" />
                    <div className="min-w-0 flex-1">
                        <span className="text-[13px] font-bold text-warning-text">Projekt ist nicht beauftragt.</span>{' '}
                        <span className="text-[13px] text-warning-text/85">
                            Ohne Auftrag fehlt der Rechnung der Rechtsgrund — Erstellen und Festschreiben sind gesperrt.
                        </span>
                    </div>
                    <button
                        onClick={() => setCommissionPrompt('create')}
                        className="inline-flex items-center gap-1.5 bg-surface border border-warning-border text-warning-text px-3 py-1.5 rounded-lg text-[12px] font-bold hover:brightness-95 transition shrink-0"
                    >
                        <ShieldCheck size={13} /> Beauftragung bestätigen
                    </button>
                </div>
            )}

            {/* ─ Finanz-Strip ─────────────────────────────────────── */}
            <div className="card">
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-default)]">
                    <div className="px-5 py-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1.5">Gesamtvolumen</div>
                        <div className="text-[20px] font-bold text-text-primary leading-none tabular-nums">
                            {stats.totalGross.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €
                        </div>
                        <div className="text-[11px] text-text-muted mt-1">{stats.totalNet.toLocaleString('de-DE', { maximumFractionDigits: 0 })} € netto</div>
                    </div>
                    <div className="px-5 py-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1.5">Abgerechnet</div>
                        <div className="text-[20px] font-bold text-success leading-none tabular-nums">
                            {stats.billedGross.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                            <div className="flex-1 h-1 bg-subtle rounded-full overflow-hidden">
                                <div className="h-full bg-success rounded-full transition-all duration-700" style={{ width: `${billedPct}%` }} />
                            </div>
                            <span className="text-[10px] font-bold text-text-muted tabular-nums">{billedPct}%</span>
                        </div>
                    </div>
                    <div className="px-5 py-4">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1.5">Offen</div>
                        <div className="text-[20px] font-bold text-accent leading-none tabular-nums">
                            {stats.remainingGross.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €
                        </div>
                        <div className="text-[11px] text-text-muted mt-1">{stats.remainingNet.toLocaleString('de-DE', { maximumFractionDigits: 0 })} € netto</div>
                    </div>
                </div>
            </div>

            {/* ─ Neue Rechnung ─────────────────────────────────────── */}
            {showForm && (
            <div className="card">
                <div className="card-header">
                    <div className="card-header-title">
                        <span className="card-header-icon"><Receipt size={15} /></span>
                        <h3 className="text-[14px] font-semibold text-text-primary">
                            {editingInvoiceId ? 'Entwurf bearbeiten' : 'Neue Rechnung'}
                        </h3>
                    </div>
                    <button
                        onClick={() => { resetDraft(); if (invoices.length > 0) setShowForm(false); }}
                        className="btn-ghost px-3 py-1.5 rounded-lg text-[12px]"
                    >
                        {editingInvoiceId ? 'Bearbeitung abbrechen' : 'Schließen'}
                    </button>
                </div>

                <div className="card-body space-y-5">
                    {/* Empfänger & Unterzeichner */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="flex items-end gap-2">
                            <div className="flex-1 min-w-0">
                                <SelectRow
                                    icon={User}
                                    label="Rechnungsempfänger"
                                    value={invoiceContactId}
                                    onChange={setInvoiceContactId}
                                    placeholder="Standard (Kundendaten)"
                                    options={contacts.map(c => ({ value: c.id, label: c.name }))}
                                />
                            </div>
                            <button
                                onClick={() => setIsAddingContact(true)}
                                title="Neuen Empfänger anlegen"
                                className="w-[46px] h-[46px] rounded-xl border border-dashed border-default bg-subtle text-text-muted hover:text-accent hover:border-accent hover:bg-accent-subtle/40 transition-all flex items-center justify-center shrink-0"
                            >
                                <Plus size={16} />
                            </button>
                        </div>
                        <div>
                            <SelectRow
                                icon={User}
                                label="Unterzeichner (im PDF)"
                                value={signerEmployeeId}
                                onChange={setSignerEmployeeId}
                                placeholder="Keine Ansprechperson"
                                options={employees.map(e => ({ value: e.id, label: e.name }))}
                            />
                            {signer && (
                                <div className="text-[11px] text-text-muted mt-1.5 truncate px-1">
                                    {signer.email || 'Keine E-Mail'} · {signer.phone || 'Kein Telefon'}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Leistungszeitraum — Pflichtangabe nach § 11 UStG */}
                    <Field
                        label="Leistungszeitraum"
                        hint="Pflichtangabe nach § 11 UStG — auch wenn er dem Rechnungsdatum entspricht."
                    >
                        <div className="flex items-center gap-2">
                            <input
                                type="date"
                                value={serviceDateFrom}
                                max={serviceDateTo || undefined}
                                onChange={(e) => setServiceDateFrom(e.target.value)}
                                aria-label="Leistungsdatum von"
                                className="input-field"
                            />
                            <span className="text-text-muted text-[13px] shrink-0">bis</span>
                            <input
                                type="date"
                                value={serviceDateTo}
                                min={serviceDateFrom || undefined}
                                onChange={(e) => setServiceDateTo(e.target.value)}
                                aria-label="Leistungsdatum bis"
                                className="input-field"
                            />
                        </div>
                    </Field>

                    {/* Selten gebrauchte Felder ausgeblendet halten */}
                    <Disclosure label="Weitere Angaben (Bestellnummer, Belegdatum)">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                            <Field label="Bestellnummer" optional hint="Erscheint im PDF-Kopf nur, wenn ausgefüllt.">
                                <input
                                    type="text"
                                    value={purchaseOrderNumber}
                                    onChange={(e) => setPurchaseOrderNumber(e.target.value)}
                                    placeholder="z.B. PO-Nr. des Kunden"
                                    className="input-field"
                                />
                            </Field>
                            <Field label="Belegdatum" optional hint="Überschreibt das automatische Erstellungsdatum.">
                                <input
                                    type="date"
                                    value={documentDate}
                                    onChange={(e) => setDocumentDate(e.target.value)}
                                    className="input-field"
                                />
                            </Field>
                        </div>
                    </Disclosure>

                    {/* Abrechnung */}
                    <SectionDivider label="Abrechnung" />
                    <Segmented
                        value={billingType}
                        onChange={(v) => {
                            setBillingType(v);
                            if (v !== 'fraction') setBillingFraction(1);
                            if (v !== 'positions') setSelectedPositions([]);
                        }}
                        options={[
                            { value: 'full', label: 'Gesamt', hint: '100% des verbleibenden Volumens.' },
                            { value: 'fraction', label: 'Teilbetrag', hint: 'Einen Bruchteil des Restbetrags abrechnen.' },
                            { value: 'positions', label: 'Positionen', hint: 'Einzelne Leistungen gezielt abrechnen.' },
                        ]}
                    />

                    {/* Fraction options */}
                    {billingType === 'fraction' && (
                        <div className="animate-in fade-in slide-in-from-top-1 duration-150 flex flex-wrap items-center gap-2">
                            {[1, 0.5, 0.33, 0.25].map(f => (
                                <button
                                    key={f}
                                    onClick={() => { setBillingFraction(f); setCustomPercentage(''); }}
                                    className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold border transition-all ${billingFraction === f && !customPercentage
                                        ? 'bg-accent text-surface border-accent'
                                        : 'bg-subtle text-text-secondary border-default hover:bg-hover'
                                        }`}
                                >
                                    {f === 1 ? '100%' : (f === 0.5 ? '50%' : (f === 0.33 ? '33%' : '25%'))}
                                </button>
                            ))}
                            <div className="relative">
                                <input
                                    type="number"
                                    placeholder="Eigener"
                                    value={customPercentage}
                                    onChange={(e) => { setCustomPercentage(e.target.value); setBillingFraction(0); }}
                                    className={`input-field w-28 pr-7 ${customPercentage ? 'border-accent' : ''}`}
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted text-[11px] font-bold pointer-events-none">%</span>
                            </div>
                            <span className="text-[11px] text-text-muted">vom Restbetrag</span>
                        </div>
                    )}

                    {/* Positions table */}
                    {billingType === 'positions' && (
                        <div className="animate-in fade-in slide-in-from-top-1 duration-150">
                            <div className="border border-default rounded-xl overflow-hidden overflow-x-auto">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-subtle">
                                        <tr>
                                            <th className="px-4 py-2.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">Position</th>
                                            <th className="px-4 py-2.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">Gesamt</th>
                                            <th className="px-4 py-2.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">Abgerechnet</th>
                                            <th className="px-4 py-2.5 text-[10px] font-bold text-text-muted uppercase tracking-wider w-28">Anteil %</th>
                                            <th className="px-4 py-2.5 text-[10px] font-bold text-text-muted uppercase tracking-wider text-right">Betrag</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-default bg-surface">
                                        {(project.sections?.flatMap(s => s.positions || []) || project.positions || []).map(pos => {
                                            const alreadyBilledPercent = getAlreadyBilledPercentage(pos.id);
                                            const selection = selectedPositions.find(sp => sp.position_id === pos.id);
                                            const currentPercent = selection?.percentage || 0;
                                            const totalAmount = pos.unit_price * pos.quantity;
                                            const currentAmount = totalAmount * (currentPercent / 100);
                                            return (
                                                <tr key={pos.id} className="hover:bg-hover transition-colors">
                                                    <td className="px-4 py-3">
                                                        <div className="font-semibold text-text-primary">{pos.title}</div>
                                                        <div className="text-xs text-text-muted mt-0.5">{pos.quantity} {pos.unit} × {pos.unit_price.toLocaleString('de-DE')} €</div>
                                                    </td>
                                                    <td className="px-4 py-3 font-medium text-text-primary">{totalAmount.toLocaleString('de-DE')} €</td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-2">
                                                            <div className="flex-1 h-1.5 bg-subtle rounded-full overflow-hidden">
                                                                <div className="h-full bg-accent rounded-full" style={{ width: `${Math.min(100, alreadyBilledPercent)}%` }} />
                                                            </div>
                                                            <span className="text-xs font-bold text-text-muted w-8">{alreadyBilledPercent}%</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-1.5">
                                                            <input
                                                                type="number" min="0" max={100 - alreadyBilledPercent}
                                                                value={currentPercent}
                                                                onChange={(e) => {
                                                                    const val = Math.min(100 - alreadyBilledPercent, Math.max(0, parseInt(e.target.value) || 0));
                                                                    setSelectedPositions(prev => {
                                                                        const existing = prev.find(p => p.position_id === pos.id);
                                                                        if (existing) return prev.map(p => p.position_id === pos.id ? { ...p, percentage: val } : p);
                                                                        return [...prev, { position_id: pos.id, percentage: val }];
                                                                    });
                                                                }}
                                                                className="w-14 p-1.5 border border-default bg-subtle text-text-primary rounded-lg text-center font-bold focus:ring-2 focus:ring-accent/20 outline-none"
                                                            />
                                                            <span className="text-text-muted text-xs">%</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-bold text-text-primary">
                                                        {currentAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Texte */}
                    <SectionDivider label="Texte" />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Einleitungstext</label>
                                <TemplateSelect
                                    templates={templates}
                                    onSelect={(content) => setIntroText(fillPlaceholders(content, recipientContact, project.clients || null))}
                                />
                            </div>
                            <textarea
                                value={introText}
                                onChange={(e) => setIntroText(e.target.value)}
                                placeholder="Z.B. Sehr geehrte Damen und Herren, anbei erhalten Sie die Rechnung…"
                                className="input-field h-28 resize-none leading-relaxed"
                            />
                            <div className="text-[11px] text-text-muted mt-1.5 truncate" title={`Platzhalter werden mit den Empfänger-Daten gefüllt: ${PLACEHOLDER_HINT}`}>
                                Platzhalter: <span className="font-mono">{PLACEHOLDER_HINT}</span>
                            </div>
                        </div>
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Schlusstext</label>
                                <TemplateSelect
                                    templates={templates}
                                    onSelect={(content) => setOutroText(fillPlaceholders(content, recipientContact, project.clients || null))}
                                />
                            </div>
                            <textarea
                                value={outroText}
                                onChange={(e) => setOutroText(e.target.value)}
                                placeholder="Z.B. Wir bitten um Überweisung innerhalb von 14 Tagen…"
                                className="input-field h-28 resize-none leading-relaxed"
                            />
                            <div className="text-[11px] text-text-muted mt-1.5 truncate">
                                Zahlungsziel hier angeben — sonst gerät der Kunde nicht in Verzug.
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer / Action bar */}
                <div className="card-footer !justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                            <span className="text-[18px] font-bold text-text-primary tabular-nums">{totals.gross.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</span>
                            <span className="text-[11px] text-text-muted">inkl. {taxRatePct}% USt.</span>
                        </div>
                        <div className="text-[11px] text-text-muted mt-0.5">
                            Danach offen: {Math.max(0, stats.remainingGross - totals.gross).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €
                        </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        <button
                            onClick={openInvoicePreview}
                            className="btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13px]"
                        >
                            <Eye size={14} /> Vorschau
                        </button>
                        <button
                            onClick={() => handleSaveInvoice('draft')}
                            title={isCommissioned ? undefined : 'Projekt ist nicht beauftragt — Beauftragung zuerst bestätigen.'}
                            className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-[13px] font-semibold transition ${
                                isCommissioned
                                    ? 'btn-primary'
                                    : 'bg-[var(--bg-subtle)] border border-default text-text-muted hover:bg-hover'
                            }`}
                        >
                            {isCommissioned ? <Receipt size={14} /> : <Lock size={14} />} Rechnung erstellen
                        </button>
                    </div>
                </div>
            </div>
            )}

            {/* ─ Rechnungs-Historie ─────────────────────────────────── */}
            <div className="card">
                <div className="card-header">
                    <div className="card-header-title">
                        <History size={15} className="text-text-muted" />
                        <h3 className="text-[14px] font-semibold text-text-primary">Rechnungen</h3>
                        {invoices.length > 0 && <span className="badge badge-default">{invoices.length}</span>}
                    </div>
                    {!showForm && (
                        <button
                            onClick={() => { resetDraft(); setShowForm(true); }}
                            className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12px]"
                        >
                            <Plus size={14} /> Neue Rechnung
                        </button>
                    )}
                </div>

                {invoices.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon"><Receipt size={20} /></div>
                        <p className="empty-state-title">Noch keine Rechnungen</p>
                        <p className="empty-state-subtitle">Erstelle oben deine erste Rechnung für dieses Projekt.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-default">
                        {invoices.map((inv) => {
                            const meta = INVOICE_STATUS_META[inv.status] || INVOICE_STATUS_META.draft;
                            const isDraft = inv.status === 'draft';
                            const isStorno = !!inv.cancels_invoice_id;
                            const canStorno = inv.status === 'final' || inv.status === 'sent';
                            const num = inv.sequential_number || inv.invoice_number;
                            const busy = busyId === inv.id;
                            return (
                                <div key={inv.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-hover transition-colors group">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.cls}`}>
                                            {isDraft ? <FileText size={16} /> : <Lock size={15} />}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                                                <span className="list-item-title">{num} – {inv.billed_data.title}</span>
                                                <span className={`badge ${meta.cls}`}>{meta.label}</span>
                                                {isStorno && <span className="badge badge-danger">Storno</span>}
                                            </div>
                                            <div className="list-item-subtitle">
                                                {new Date(inv.invoice_date).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                {' · '}<span className="font-semibold text-text-secondary tabular-nums">{inv.total_gross.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {isDraft ? (
                                            <>
                                                <button onClick={() => handleEditInvoice(inv)} className="p-2 text-accent hover:bg-accent/10 rounded-lg transition-colors opacity-0 group-hover:opacity-100" title="Bearbeiten">
                                                    <Edit3 size={15} />
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setBillingType(inv.billing_type);
                                                        setBillingFraction(inv.billing_fraction || 1);
                                                        setSelectedPositions(inv.billed_data.items?.map(i => ({ position_id: i.position_id, percentage: i.percentage })) || []);
                                                        setIntroText(inv.intro_text || '');
                                                        setOutroText(inv.outro_text || '');
                                                        setInvoiceContactId(inv.invoice_contact_id || '');
                                                        setSignerEmployeeId(inv.signer_employee_id || defaultSignerId);
                                                        setShowPDFPreview(true);
                                                    }}
                                                    className="p-2 text-text-muted hover:text-text-primary hover:bg-hover rounded-lg transition-colors opacity-0 group-hover:opacity-100" title="Vorschau"
                                                >
                                                    <Eye size={15} />
                                                </button>
                                                <button onClick={() => handleDeleteInvoice(inv.id)} className="p-2 text-text-muted hover:text-danger hover:bg-danger-subtle rounded-lg transition-colors opacity-0 group-hover:opacity-100" title="Löschen">
                                                    <Trash2 size={15} />
                                                </button>
                                                <button
                                                    onClick={() => finalizeInvoice(inv)}
                                                    disabled={busy}
                                                    className={`ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-bold transition disabled:opacity-50 ${
                                                        isCommissioned
                                                            ? 'bg-accent text-accent-text hover:brightness-110'
                                                            : 'bg-text-placeholder/40 text-surface hover:brightness-95'
                                                    }`}
                                                    title={isCommissioned
                                                        ? 'Rechtssicher festschreiben (danach unveränderbar)'
                                                        : 'Projekt ist nicht beauftragt — Beauftragung zuerst bestätigen.'}
                                                >
                                                    {isCommissioned ? <ShieldCheck size={14} /> : <Lock size={14} />} {busy ? 'Läuft…' : 'Festschreiben'}
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                {inv.pdf_url && (
                                                    <button onClick={() => openFrozenPdf(inv)} className="p-2 text-text-muted hover:text-accent hover:bg-accent/10 rounded-lg transition-colors" title="Archiviertes PDF öffnen">
                                                        <Download size={15} />
                                                    </button>
                                                )}
                                                {inv.status === 'final' && (
                                                    <button onClick={() => markSent(inv)} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-bold bg-subtle border border-default text-text-primary hover:border-accent hover:text-accent transition disabled:opacity-50" title="Als an den Kunden gesendet markieren">
                                                        <Send size={13} /> Gesendet
                                                    </button>
                                                )}
                                                {canStorno && (
                                                    <button onClick={() => setStornoTarget(inv)} disabled={busy} className="p-2 text-text-muted hover:text-danger hover:bg-danger-subtle rounded-lg transition-colors" title="Stornieren (erzeugt Stornorechnung)">
                                                        <RotateCcw size={15} />
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Contact Modal */}
            <ContactModal
                isOpen={isAddingContact}
                onClose={() => setIsAddingContact(false)}
                onSave={async (data) => {
                    const { error } = await supabase.from('client_contacts').insert([{ ...data, client_id: project.client_id, organization_id: project.organization_id }]);
                    if (!error) { toast.success('Kontakt hinzugefügt.'); fetchContacts(); setIsAddingContact(false); }
                    else toast.error('Fehler: ' + error.message);
                }}
            />

            {/* PDF Preview Modal */}
            {showPDFPreview && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-0 lg:p-4 animate-in fade-in duration-200 !mt-0">
                    <div className="bg-surface lg:rounded-2xl w-full max-w-6xl h-full lg:h-[94vh] flex flex-col shadow-2xl overflow-hidden border border-default">
                        <div className="p-4 border-b border-default flex justify-between items-center bg-surface">
                            <div className="flex items-center gap-2">
                                <Receipt size={18} className="text-accent" />
                                <h2 className="font-bold text-text-primary">Rechnungs-Vorschau</h2>
                            </div>
                            <button onClick={() => setShowPDFPreview(false)} className="p-2 hover:bg-hover rounded-xl transition">
                                <X size={18} className="text-text-muted" />
                            </button>
                        </div>
                        <div className="flex-1 bg-gray-500 overflow-hidden">
                            <PDFViewer width="100%" height="100%" className="border-none">
                                <InvoicePDF
                                    project={{ ...project, invoice_contact: recipientContact || undefined }}
                                    invoice={{
                                        invoice_number: project.job_number,
                                        billing_type: billingType,
                                        billing_fraction: billingFraction,
                                        billed_data: {
                                            items: billingType === 'positions' ? selectedPositions.map(sp => {
                                                const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
                                                const pos = allPositions.find(p => p.id === sp.position_id);
                                                return { ...sp, amount: pos ? (pos.unit_price * pos.quantity * (sp.percentage / 100)) : 0 };
                                            }) : undefined,
                                            title: billingType === 'full' ? 'Gesamtabrechnung' : (billingType === 'fraction' ? `Teilabrechnung (${Math.round(billingFraction * 100)}%)` : 'Einzelaufstellung')
                                        },
                                        total_net: calculateTotals().net,
                                        total_tax: calculateTotals().tax,
                                        total_gross: calculateTotals().gross,
                                        intro_text: introText,
                                        outro_text: outroText,
                                        purchase_order_number: purchaseOrderNumber.trim() || null,
                                        document_date: documentDate || null,
                                        service_date_from: serviceDateFrom || null,
                                        service_date_to: serviceDateTo || null,
                                        signer_employee_id: signerEmployeeId || null,
                                        invoice_date: new Date().toISOString()
                                    }}
                                    agency={agencySettings}
                                    client={project.clients || null}
                                    signer={signer}
                                />
                            </PDFViewer>
                        </div>
                        <div className="p-4 border-t border-default flex justify-end gap-3 bg-surface">
                            <button onClick={() => setShowPDFPreview(false)} className="px-5 py-2 border border-default rounded-xl text-sm font-bold text-text-primary hover:bg-hover transition">
                                Schließen
                            </button>
                            <button onClick={() => { setShowPDFPreview(false); handleSaveInvoice('draft'); }} className="px-5 py-2 bg-accent text-surface rounded-xl text-sm font-bold hover:brightness-110 shadow-lg shadow-accent/20">
                                Entwurf speichern
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={isConfirmingDelete}
                title="Rechnung löschen"
                message="Möchtest du diese Rechnung wirklich dauerhaft löschen? Dieser Vorgang kann nicht rückgängig gemacht werden."
                confirmText="Löschen"
                onConfirm={confirmDeleteInvoice}
                onCancel={() => { setIsConfirmingDelete(false); setInvoiceToDelete(null); }}
                type="danger"
            />

            <PDFValidationModal
                isOpen={showValidationModal}
                docType="Rechnung"
                issues={validationIssues}
                onIgnore={() => { setShowValidationModal(false); setShowPDFPreview(true); }}
                onCancel={() => setShowValidationModal(false)}
            />

            {/* Pflichtangaben-Check unmittelbar vor dem Festschreiben */}
            <PDFValidationModal
                isOpen={!!finalizeTarget}
                docType="Rechnung"
                issues={validationIssues}
                intro="Festschreiben vergibt die endgültige Rechnungsnummer — danach ist die Rechnung unveränderbar und nur per Storno korrigierbar. Folgende Pflichtangaben nach § 11 UStG fehlen noch; ohne sie kann dem Kunden der Vorsteuerabzug verwehrt werden."
                ignoreLabel="Trotzdem festschreiben"
                onIgnore={() => { const t = finalizeTarget; setFinalizeTarget(null); if (t) finalizeInvoice(t, true); }}
                onCancel={() => setFinalizeTarget(null)}
            />

            <ConfirmModal
                isOpen={!!stornoTarget}
                title="Rechnung stornieren"
                message="Die festgeschriebene Rechnung bleibt unverändert erhalten; es wird eine verknüpfte Stornorechnung (negative Beträge) mit eigener Nummer erzeugt. Fortfahren?"
                confirmText="Stornieren"
                onConfirm={performStorno}
                onCancel={() => setStornoTarget(null)}
                type="danger"
            />

            {/* Beauftragungs-Abfrage — schaltet nur das Projekt um, erstellt nichts. */}
            <ConfirmModal
                isOpen={!!commissionPrompt}
                title="Ist dieses Projekt beauftragt?"
                message={
                    commissionPrompt === 'finalize'
                        ? 'Festschreiben vergibt eine lückenlose Rechnungsnummer — ab dann ist die Rechnung unveränderbar und nur per Storno korrigierbar. Das setzt einen erteilten Auftrag voraus. Bestätige nur, wenn der Auftrag tatsächlich vorliegt; die Rechnung wird dabei noch nicht festgeschrieben.'
                        : 'Ohne erteilten Auftrag fehlt der Rechnung der Rechtsgrund. Bestätige nur, wenn der Auftrag tatsächlich vorliegt — das Projekt wird dann auf „beauftragt" gestellt. Die Rechnung wird dabei bewusst noch nicht erstellt; du löst sie danach selbst aus.'
                }
                confirmText="Ja, ist beauftragt"
                cancelText="Nein, nicht beauftragt"
                onConfirm={confirmCommissioned}
                onCancel={() => setCommissionPrompt(null)}
                isLoading={commissionBusy}
                type="warning"
            />
        </div>
    );
}
