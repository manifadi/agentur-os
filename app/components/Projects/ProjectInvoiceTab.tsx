import React, { useState, useEffect, useRef } from 'react';
import { Project, AgencySettings, OrganizationTemplate, ClientContact, ProjectInvoice, Employee } from '../../types';
import { billedNet, billedPercent, openNet, totalNet } from '../../utils/projectFinance';
import { supabase } from '../../supabaseClient';
import { fillPlaceholders, buildGreeting, applyGreeting } from '../../utils/placeholders';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Download, Eye, Pencil, RotateCcw, Send, Trash2 } from 'lucide-react';
import { useInvoiceFollowups } from '../../hooks/useInvoiceFollowups';
import { addDays, isoLocal } from '../../utils/date';
import { DEFAULT_TERMS, invoiceDay, receivable } from '../../utils/receivables';
import InvoicePanel, { openInvoicePdf } from '../Invoices/InvoicePanel';
import PaymentPill from '../Invoices/PaymentPill';
import { PDFViewer, pdf } from '@react-pdf/renderer';
import InvoicePDF from '../Contracts/InvoicePDF';
import ContactModal from '../Modals/ContactModal';
import ConfirmModal from '../Modals/ConfirmModal';
import PDFValidationModal from '../Modals/PDFValidationModal';
import ViewSwitcher from '../UI/ViewSwitcher';
import { Field } from '../UI/Dialog';
import { BudgetBar } from './ProjectList';
import { validateInvoicePdf, PdfFieldIssue } from '../../lib/pdfValidation';
import { ContactField, DocText, PdfPreview, SummaryCard, eur } from './documentTabShared';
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
    dueDate?: string;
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
    const { t, i18n } = useTranslation();
    // Einmalig beim Mounten lesen (lazy Initializer), nicht bei jedem Render.
    const [initialDraft] = useState(() => readInvoiceDraft(project.id));
    const [invoices, setInvoices] = useState<ProjectInvoice[]>([]);
    const [loaded, setLoaded] = useState(false);
    // Vorschau: 'form' zeigt die aktuellen Eingaben, sonst einen gespeicherten Entwurf.
    const [preview, setPreview] = useState<'form' | ProjectInvoice | null>(null);
    const [validationIssues, setValidationIssues] = useState<PdfFieldIssue[]>([]);
    const [showValidationModal, setShowValidationModal] = useState(false);
    const [invoiceToDelete, setInvoiceToDelete] = useState<string | null>(null);
    const { payments, reminders, ready, refresh: refreshFollowups } = useInvoiceFollowups(project.organization_id);
    const [panelId, setPanelId] = useState<string | null>(null);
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
    const [dueDate, setDueDate] = useState(initialDraft?.dueDate ?? ''); // leer = Zahlungsziel der Agentur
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
        const { data, error } = await supabase
            .from('project_invoices')
            .select('*')
            .eq('project_id', project.id)
            .order('created_at', { ascending: false });
        if (error) toast.error(t('invoices.loadError'));
        if (data) setInvoices(data);
        // Ohne bestehende Rechnung ist „neu anlegen" die einzig sinnvolle Aktion.
        if (!error && !data?.length) setShowForm(true);
        setLoaded(true);
    };

    const fetchContacts = async () => {
        const { data } = await supabase.from('client_contacts').select('*').eq('client_id', project.client_id);
        if (data) setContacts(data);
    };

    // Beim Bearbeiten eines Entwurfs darf er sich nicht selbst als abgerechnet zählen.
    const getAlreadyBilledPercentage = (positionId: string) =>
        billedPercent(positionId, invoices.filter(i => i.id !== editingInvoiceId));

    const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
    const otherInvoices = invoices.filter(i => i.id !== editingInvoiceId);

    const calculateProjectStats = () => {
        const total = totalNet(allPositions);
        const billed = billedNet(otherInvoices);
        const remaining = openNet(allPositions, otherInvoices);
        return {
            totalNet: total, totalGross: total * (1 + taxRate),
            billedNet: billed, billedGross: billed * (1 + taxRate),
            remainingNet: remaining, remainingGross: remaining * (1 + taxRate)
        };
    };

    const calculateTotals = () => {
        const remaining = openNet(allPositions, otherInvoices);
        let net = 0;
        if (billingType === 'full') {
            net = remaining;
        } else if (billingType === 'fraction') {
            net = remaining * (customPercentage ? (parseFloat(customPercentage) / 100) : billingFraction);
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

    // Fälligkeit: eigenes Datum, sonst Rechnungsdatum plus Zahlungsziel. Wird mit festgeschrieben.
    const terms = agencySettings?.payment_terms_days ?? DEFAULT_TERMS;
    const editedInvoice = invoices.find(i => i.id === editingInvoiceId);
    const defaultDue = isoLocal(addDays(invoiceDay({ document_date: documentDate || null, invoice_date: editedInvoice?.invoice_date ?? '' } as ProjectInvoice), terms));
    const effectiveDue = dueDate || defaultDue;

    const handleSaveInvoice = async (status: 'draft' | 'final' = 'draft') => {
        // Sicherungsautomatismus: ohne erteilten Auftrag entsteht keine Rechnung.
        // Der Dialog stellt nur die Beauftragung um — angelegt wird bewusst nichts.
        if (!isCommissioned) { setCommissionPrompt('create'); return; }
        // Leistungszeitraum: von darf nicht nach bis liegen.
        if (serviceDateFrom && serviceDateTo && serviceDateFrom > serviceDateTo) {
            toast.error(t('invoice.periodError'));
            return;
        }
        const totals = calculateTotals();
        // Einzelpositionen rechnen mit Prozenten. Nach einer gekürzten Kalkulation kann das mehr ergeben, als offen ist.
        if (billingType === 'positions' && totals.net > openNet(allPositions, otherInvoices) + 0.01) {
            toast.warning(t('invoice.tooHigh'));
        }
        const fraction = customPercentage ? (parseFloat(customPercentage) / 100) : billingFraction;
        const invoiceData: any = {
            project_id: project.id,
            organization_id: project.organization_id,
            invoice_number: project.job_number,
            billing_type: billingType,
            billing_fraction: billingType === 'fraction' ? fraction : undefined,
            billed_data: {
                items: billingType === 'positions' ? selectedPositions.map(sp => {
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
            // Die Spalte gibt es erst seit invoice_payments_migration.
            ...(agencySettings && 'payment_terms_days' in agencySettings ? { due_date: effectiveDue } : {}),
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
            toast.error(`${t('invoice.saveError')} ${result.error.message}`);
        } else {
            fetchInvoices();
            resetDraft();
            // Nach dem Speichern zurück zur Liste — die neue Rechnung ist dort
            // sofort sichtbar, statt hinter dem noch offenen Formular zu liegen.
            setShowForm(false);
            toast.success(t('invoice.saved'));
        }
    };

    // Vor der Vorschau/dem Export auf Pflichtangaben (§ 11 UStG) prüfen.
    const openInvoicePreview = () => {
        const sums = calculateTotals();
        const issues = validateInvoicePdf({
            agency: agencySettings,
            client: project.clients || null,
            invoice: {
                total_net: sums.net,
                total_tax: sums.tax,
                total_gross: sums.gross,
                service_date_from: serviceDateFrom || null,
                service_date_to: serviceDateTo || null,
                outro_text: outroText,
                due_date: effectiveDue,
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
            setPreview('form');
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
            // Die automatisch gesetzte Anrede allein ist noch keine Arbeit.
            (introText === '' || introText === buildGreeting(recipientContact)) &&
            outroText === '' &&
            purchaseOrderNumber === '' &&
            documentDate === '' &&
            dueDate === '' &&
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
                    introText, outroText, purchaseOrderNumber, documentDate, dueDate,
                    serviceDateFrom, serviceDateTo, invoiceContactId, signerEmployeeId,
                }));
            }
        } catch { /* z.B. Private Mode / Quota — Entwurf ist nur Komfort */ }
    }, [
        project.id, project.invoice_contact_id, defaultSignerId, recipientContact,
        billingType, billingFraction, customPercentage, selectedPositions,
        introText, outroText, purchaseOrderNumber, documentDate, dueDate,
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
        setDueDate('');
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
        // Aus einer festgeschriebenen Rechnung entsteht eine neue, die alte Frist passt dann nicht mehr.
        setDueDate(inv.status === 'draft' ? inv.due_date || '' : '');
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

    const confirmDeleteInvoice = async () => {
        if (!invoiceToDelete) return;
        const { error } = await supabase.from('project_invoices').delete().eq('id', invoiceToDelete);
        if (error) toast.error(`${t('invoice.deleteError')} ${error.message}`);
        else fetchInvoices();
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
            if (error) { toast.error(`${t('invoice.finalizeError')} ${error.message}`); return; }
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

            (archived ? toast.success : toast.warning)(t(archived ? 'invoice.finalized' : 'invoice.finalizedNoPdf', { number: finalized.sequential_number }));
            fetchInvoices();
        } finally { setBusyId(null); }
    };

    const markSent = async (inv: ProjectInvoice) => {
        const { error } = await supabase.rpc('mark_invoice_sent', { p_invoice_id: inv.id });
        if (error) { toast.error(`${t('invoice.saveError')} ${error.message}`); return; }
        fetchInvoices();
    };

    const performStorno = async () => {
        const inv = stornoTarget; if (!inv) return;
        setStornoTarget(null); setBusyId(inv.id);
        try {
            const { error } = await supabase.rpc('cancel_invoice', { p_invoice_id: inv.id, p_pdf_url: null });
            if (error) { toast.error(`${t('invoice.reverseError')} ${error.message}`); return; }
            toast.success(t('invoice.reversed')); fetchInvoices();
        } finally { setBusyId(null); }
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
            toast.success(t('invoice.commissioned'));
        } finally {
            setCommissionBusy(false);
        }
    };

    const stats = calculateProjectStats();
    const totals = calculateTotals();
    const billedPct = stats.totalGross > 0 ? Math.round((stats.billedGross / stats.totalGross) * 100) : 0;
    const BADGE: Record<string, string> = { draft: 'badge-warning', final: 'badge-info', sent: 'badge-success', canceled: 'badge-default' };
    const head = 'h-11 px-3 text-[11px] font-semibold uppercase tracking-[0.03em] text-text-muted whitespace-nowrap';
    const closeForm = () => { resetDraft(); if (invoices.length) setShowForm(false); };

    const previewInvoice = (): Partial<ProjectInvoice> => {
        const fraction = customPercentage ? parseFloat(customPercentage) / 100 : billingFraction;
        return {
            invoice_number: project.job_number,
            billing_type: billingType,
            billing_fraction: fraction,
            billed_data: {
                items: billingType === 'positions' ? selectedPositions.map(sp => {
                    const pos = allPositions.find(p => p.id === sp.position_id);
                    return { ...sp, amount: pos ? pos.unit_price * pos.quantity * (sp.percentage / 100) : 0 };
                }) : undefined,
                title: billingType === 'full' ? 'Gesamtabrechnung' : billingType === 'fraction' ? `Teilabrechnung (${Math.round(fraction * 100)}%)` : 'Einzelaufstellung',
            },
            total_net: totals.net,
            total_tax: totals.tax,
            total_gross: totals.gross,
            intro_text: introText,
            outro_text: outroText,
            purchase_order_number: purchaseOrderNumber.trim() || null,
            document_date: documentDate || null,
            due_date: effectiveDue,
            service_date_from: serviceDateFrom || null,
            service_date_to: serviceDateTo || null,
            signer_employee_id: signerEmployeeId || null,
            invoice_date: new Date().toISOString(),
        };
    };
    const panelInvoice = invoices.find(i => i.id === panelId);
    const previewed = preview === 'form' ? previewInvoice() : preview;
    const previewContact = preview === 'form' ? recipientContact : contacts.find(c => c.id === preview?.invoice_contact_id);

    return (
        <div className="space-y-6">
            {!isCommissioned && (
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-7 py-4 rounded-2xl bg-warning-subtle text-warning-text text-[13px]">
                    <span><span className="font-semibold">{t('invoice.notCommissioned')}</span> {t('invoice.notCommissionedText')}</span>
                    <button type="button" onClick={() => setCommissionPrompt('create')} className="btn-secondary">{t('invoice.confirmOrder')}</button>
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
                <div className="space-y-6 min-w-0">
                    {showForm && (
                        <section className="card p-7 space-y-6 !overflow-visible">
                            <div className="flex flex-wrap items-center gap-3">
                                <ViewSwitcher<'full' | 'fraction' | 'positions'>
                                    options={(['full', 'fraction', 'positions'] as const).map(v => ({ value: v, label: t(`invoice.type.${v}`) }))}
                                    value={billingType}
                                    onChange={v => {
                                        setBillingType(v);
                                        if (v !== 'fraction') setBillingFraction(1);
                                        if (v !== 'positions') setSelectedPositions([]);
                                    }}
                                />
                                {billingType === 'fraction' && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        {[0.5, 0.33, 0.25].map(f => (
                                            <button key={f} type="button" aria-pressed={billingFraction === f && !customPercentage} onClick={() => { setBillingFraction(f); setCustomPercentage(''); }} className={`filter-pill ${billingFraction === f && !customPercentage ? 'active' : ''}`}>{Math.round(f * 100)} %</button>
                                        ))}
                                        <input
                                            type="number" min="0" max="100" placeholder="%" aria-label={t('invoice.ownPercent')} value={customPercentage} className="input-field !w-20 tabular-nums"
                                            onChange={e => { setCustomPercentage(e.target.value); setBillingFraction(0); }}
                                        />
                                        <span className="text-[13px] text-text-muted">{t('invoice.ofRest')}</span>
                                    </div>
                                )}
                            </div>

                            {billingType === 'positions' && (
                                <div className="overflow-x-auto -mx-7">
                                    <table className="w-full min-w-[620px] text-left text-[13px]">
                                        <thead>
                                            <tr className="border-y border-default">
                                                <th className={`${head} pl-7`}>{t('invoice.service')}</th>
                                                <th className={`${head} text-right`}>{t('invoice.estimated')}</th>
                                                <th className={`${head} text-right`}>{t('invoice.billed')}</th>
                                                <th className={`${head} text-right`}>{t('invoice.share')}</th>
                                                <th className={`${head} pr-7 text-right`}>{t('invoice.now')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {allPositions.map(pos => {
                                                const done = getAlreadyBilledPercentage(pos.id);
                                                const pct = selectedPositions.find(sp => sp.position_id === pos.id)?.percentage || 0;
                                                const total = pos.unit_price * pos.quantity;
                                                return (
                                                    <tr key={pos.id} className="h-14 border-b border-subtle last:border-0">
                                                        <td className="pl-7 pr-3 text-[14px] font-semibold text-text-primary">{pos.title}</td>
                                                        <td className="px-3 text-right tabular-nums whitespace-nowrap text-text-secondary">{eur(total)}</td>
                                                        <td className="px-3 text-right tabular-nums whitespace-nowrap text-text-muted">{done} %</td>
                                                        <td className="px-3 w-28">
                                                            <div className="relative">
                                                                <input
                                                                    type="number" min="0" max={100 - done} disabled={done >= 100} value={pct} aria-label={`${pos.title}: ${t('invoice.share')}`} className="input-field !pr-7 text-right tabular-nums disabled:opacity-50"
                                                                    onChange={e => {
                                                                        const val = Math.min(100 - done, Math.max(0, parseInt(e.target.value) || 0));
                                                                        setSelectedPositions(prev => prev.some(p => p.position_id === pos.id)
                                                                            ? prev.map(p => p.position_id === pos.id ? { ...p, percentage: val } : p)
                                                                            : [...prev, { position_id: pos.id, percentage: val }]);
                                                                    }}
                                                                />
                                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none">%</span>
                                                            </div>
                                                        </td>
                                                        <td className="pl-3 pr-7 text-right tabular-nums whitespace-nowrap font-semibold text-text-primary">{eur(total * (pct / 100))}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <ContactField label={t('invoice.recipient')} contacts={contacts} value={invoiceContactId} onChange={setInvoiceContactId} onAdd={() => setIsAddingContact(true)} />
                                <Field label={t('invoice.signer')}>
                                    <select className="input-field" value={signerEmployeeId} onChange={e => setSignerEmployeeId(e.target.value)}>
                                        <option value="">{t('invoice.noSigner')}</option>
                                        {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                    </select>
                                </Field>
                                <div className="min-w-0">
                                    <span className="block mb-2 text-[12px] font-medium text-text-muted">{t('invoice.period')}</span>
                                    <div className="flex items-center gap-2">
                                        <input type="date" value={serviceDateFrom} max={serviceDateTo || undefined} onChange={e => setServiceDateFrom(e.target.value)} aria-label={t('invoice.periodFrom')} className="input-field min-w-0" />
                                        <span className="text-text-muted">–</span>
                                        <input type="date" value={serviceDateTo} min={serviceDateFrom || undefined} onChange={e => setServiceDateTo(e.target.value)} aria-label={t('invoice.periodTo')} className="input-field min-w-0" />
                                    </div>
                                    <span className="block mt-1.5 text-[12px] text-text-muted">{t('invoice.periodHint')}</span>
                                </div>
                                <Field label={t('invoice.due')} hint={t('invoice.dueHint', { count: terms })}><input type="date" value={effectiveDue} onChange={e => setDueDate(e.target.value === defaultDue ? '' : e.target.value)} className="input-field" /></Field>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <DocText type="intro" label={t('docs.intro')} value={introText} onChange={setIntroText} templates={templates} onTemplate={c => setIntroText(fillPlaceholders(c, recipientContact, project.clients || null))} />
                                <DocText type="outro" label={t('docs.outro')} value={outroText} onChange={setOutroText} templates={templates} onTemplate={c => setOutroText(fillPlaceholders(c, recipientContact, project.clients || null))} />
                            </div>

                            <details className="group/more" open={!!(purchaseOrderNumber || documentDate) || undefined}>
                                <summary className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-text-primary cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                                    {t('invoice.more')}<ChevronDown size={14} className="transition-transform group-open/more:rotate-180" />
                                </summary>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
                                    <Field label={t('invoice.poNumber')}><input value={purchaseOrderNumber} onChange={e => setPurchaseOrderNumber(e.target.value)} className="input-field" /></Field>
                                    <Field label={t('invoice.docDate')} hint={t('invoice.docDateHint')}><input type="date" value={documentDate} onChange={e => setDocumentDate(e.target.value)} className="input-field" /></Field>
                                </div>
                            </details>
                        </section>
                    )}

                    {invoices.length > 0 && (
                        <section className="card overflow-x-auto">
                            <table className="w-full min-w-[680px] text-left text-[13px]">
                                <thead>
                                    <tr className="border-b border-default">
                                        <th className={`${head} !h-[52px] pl-7`}>{t('invoices.number')}</th>
                                        <th className={head}>{t('invoices.date')}</th>
                                        <th className={head}>{t('invoices.status')}</th>
                                        <th className={`${head} text-right`}>{t('invoices.gross')}</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {invoices.map(inv => {
                                        const num = inv.sequential_number || inv.invoice_number;
                                        const busy = busyId === inv.id;
                                        const icon = (label: string, Icon: typeof Eye, onClick: () => void) => (
                                            <button type="button" onClick={onClick} disabled={busy} title={label} aria-label={`${num}: ${label}`} className="side-icon-btn !w-8 !h-8 disabled:opacity-50"><Icon size={15} /></button>
                                        );
                                        return (
                                            <tr key={inv.id} className="group h-14 border-b border-subtle last:border-0">
                                                <td className="pl-7 pr-3">
                                                    {inv.status === 'draft'
                                                        ? <span className="block text-[14px] font-semibold tabular-nums text-text-primary whitespace-nowrap">{num}</span>
                                                        : <button type="button" onClick={() => setPanelId(inv.id)} className="block text-[14px] font-semibold tabular-nums text-text-primary whitespace-nowrap hover:underline">{num}</button>}
                                                    <span className="block text-[12px] text-text-muted">{inv.billed_data?.title || project.title}</span>
                                                </td>
                                                <td className="px-3 tabular-nums whitespace-nowrap text-text-secondary">{new Date(inv.invoice_date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td>
                                                <td className="px-3">
                                                    {ready && inv.status !== 'draft' ? <PaymentPill value={receivable(inv, payments, reminders, new Date(), terms)} />
                                                        : inv.cancels_invoice_id
                                                            ? <span className="badge badge-default">{t('invoices.reversal')}</span>
                                                            : <span className={`badge ${BADGE[inv.status]}`}>{t(`invoice.state.${inv.status}`)}</span>}
                                                </td>
                                                <td className="px-3 text-right tabular-nums whitespace-nowrap text-[14px] font-semibold text-text-primary">{eur(inv.total_gross)}</td>
                                                <td className="pr-5">
                                                    <span className="flex items-center justify-end">
                                                        <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                                            {inv.status === 'draft' ? <>
                                                                {icon(t('common.edit'), Pencil, () => handleEditInvoice(inv))}
                                                                {icon(t('docs.preview'), Eye, () => setPreview(inv))}
                                                                {icon(t('common.delete'), Trash2, () => setInvoiceToDelete(inv.id))}
                                                            </> : <>
                                                                {inv.pdf_url && icon(t('invoices.openPdf'), Download, () => openInvoicePdf(inv, t('invoices.pdfError')))}
                                                                {inv.status === 'final' && icon(t('invoice.markSent'), Send, () => markSent(inv))}
                                                                {(inv.status === 'final' || inv.status === 'sent') && icon(t('invoice.reverse'), RotateCcw, () => setStornoTarget(inv))}
                                                            </>}
                                                        </span>
                                                        {inv.status === 'draft' && <button type="button" onClick={() => finalizeInvoice(inv)} disabled={busy} title={t('invoice.finalizeHint')} className="btn-secondary ml-2 !min-h-[32px] !py-1 !px-3">{t('invoice.finalize')}</button>}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </section>
                    )}
                </div>

                {showForm ? (
                    <SummaryCard
                        title={t(editingInvoiceId ? 'invoice.editDraft' : 'invoice.amount')}
                        amount={totals.gross}
                        sub={t('docs.inclTax', { rate: taxRatePct })}
                        facts={[[t('docs.net'), eur(totals.net)], [t('docs.tax'), eur(totals.tax)], [t('invoice.openAfter'), eur(Math.max(0, stats.remainingGross - totals.gross))]]}
                    >
                        <button type="button" onClick={openInvoicePreview} className="btn-secondary w-full">{t('docs.preview')}</button>
                        <button type="button" onClick={() => handleSaveInvoice('draft')} className="btn-dark w-full">{t(editingInvoiceId ? 'common.save' : 'invoice.create')}</button>
                        {(invoices.length > 0 || editingInvoiceId) && <button type="button" onClick={closeForm} className="btn-ghost w-full min-h-[36px]">{t('common.cancel')}</button>}
                    </SummaryCard>
                ) : loaded && (
                    <SummaryCard
                        title={t('invoice.open')}
                        amount={stats.remainingGross}
                        sub={t('docs.inclTax', { rate: taxRatePct })}
                        facts={[[t('invoice.orderValue'), eur(stats.totalGross)], [t('invoice.billed'), `${eur(stats.billedGross)} · ${billedPct} %`]]}
                    >
                        <BudgetBar pct={billedPct} className="!mb-5" />
                        <button type="button" onClick={() => { resetDraft(); setShowForm(true); }} className="btn-dark w-full">{t('invoice.create')}</button>
                    </SummaryCard>
                )}
            </div>

            <ContactModal
                isOpen={isAddingContact}
                onClose={() => setIsAddingContact(false)}
                onSave={async data => {
                    const { error } = await supabase.from('client_contacts').insert([{ ...data, client_id: project.client_id, organization_id: project.organization_id }]);
                    if (error) throw error;
                    fetchContacts();
                }}
            />

            {previewed && (
                <PdfPreview
                    title={t('invoice.title')} onClose={() => setPreview(null)}
                    footer={preview === 'form'
                        ? <button type="button" onClick={() => { setPreview(null); handleSaveInvoice('draft'); }} className="btn-dark">{t(editingInvoiceId ? 'common.save' : 'invoice.create')}</button>
                        : <button type="button" onClick={() => setPreview(null)} className="btn-secondary">{t('common.close')}</button>}
                >
                    <PDFViewer width="100%" height="100%" className="border-none">
                        <InvoicePDF
                            project={{ ...project, invoice_contact: previewContact || undefined }}
                            invoice={previewed}
                            agency={agencySettings}
                            client={project.clients || null}
                            signer={preview === 'form' ? signer : employees.find(e => e.id === previewed.signer_employee_id) || null}
                        />
                    </PDFViewer>
                </PdfPreview>
            )}

            {panelInvoice && (
                <InvoicePanel
                    key={panelInvoice.id} invoice={panelInvoice} value={receivable(panelInvoice, payments, reminders, new Date(), terms)} payments={payments} reminders={reminders} ready={ready}
                    client={project.clients || null} agency={agencySettings} subtitle={project.title}
                    onChanged={() => { fetchInvoices(); refreshFollowups(); }} onClose={() => setPanelId(null)}
                />
            )}

            <ConfirmModal isOpen={!!invoiceToDelete} title={t('invoice.deleteTitle')} message={t('invoice.deleteText')} confirmText={t('common.delete')} onConfirm={confirmDeleteInvoice} onCancel={() => setInvoiceToDelete(null)} />
            <PDFValidationModal
                isOpen={showValidationModal} docType="Rechnung" issues={validationIssues}
                onIgnore={() => { setShowValidationModal(false); setPreview('form'); }}
                onCancel={() => setShowValidationModal(false)}
            />
            {/* Pflichtangaben-Check unmittelbar vor dem Festschreiben */}
            <PDFValidationModal
                isOpen={!!finalizeTarget} docType="Rechnung" issues={validationIssues}
                intro={t('invoice.finalizeCheck')}
                ignoreLabel={t('invoice.finalizeAnyway')}
                onIgnore={() => { const target = finalizeTarget; setFinalizeTarget(null); if (target) finalizeInvoice(target, true); }}
                onCancel={() => setFinalizeTarget(null)}
            />
            <ConfirmModal isOpen={!!stornoTarget} title={t('invoice.reverseTitle')} message={t('invoice.reverseText')} confirmText={t('invoice.reverse')} onConfirm={performStorno} onCancel={() => setStornoTarget(null)} />
            {/* Schaltet nur das Projekt um, erstellt nichts. */}
            <ConfirmModal
                isOpen={!!commissionPrompt} type="warning" isLoading={commissionBusy}
                title={t('invoice.orderTitle')}
                message={t(commissionPrompt === 'finalize' ? 'invoice.orderTextFinalize' : 'invoice.orderText')}
                confirmText={t('invoice.orderYes')} cancelText={t('invoice.orderNo')}
                onConfirm={confirmCommissioned} onCancel={() => setCommissionPrompt(null)}
            />
        </div>
    );
}
