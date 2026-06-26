import React, { useState, useEffect, useRef } from 'react';
import { Project, AgencySettings, OrganizationTemplate, ClientContact, ProjectInvoice, ProjectPosition, Employee } from '../../types';
import { supabase } from '../../supabaseClient';
import { fillPlaceholders, buildGreeting, applyGreeting, PLACEHOLDER_HINT } from '../../utils/placeholders';
import { FileText, Eye, X, Plus, User, Calculator, History, Download, Trash2, CheckCircle, AlertCircle, Info, Receipt, Edit3, ChevronDown, TrendingUp, Layers, Circle, Lock, Send, RotateCcw, ShieldCheck } from 'lucide-react';
import { PDFDownloadLink, PDFViewer, pdf } from '@react-pdf/renderer';
import InvoicePDF from '../Contracts/InvoicePDF';
import ContactModal from '../Modals/ContactModal';
import ConfirmModal from '../Modals/ConfirmModal';
import PDFValidationModal from '../Modals/PDFValidationModal';
import TemplateSelect from '../UI/TemplateSelect';
import { validateInvoicePdf, PdfFieldIssue } from '../../lib/pdfValidation';
import { toast } from 'sonner';

interface ProjectInvoiceTabProps {
    project: Project;
    agencySettings: AgencySettings | null;
    templates: OrganizationTemplate[];
    employees: Employee[];
    onUpdateProject: (id: string, updates: Partial<Project>) => Promise<void>;
}

function StepHeader({ n, title, hint }: { n: number; title: string; hint?: string }) {
    return (
        <div className="flex items-start gap-2.5 mb-4">
            <div className="w-6 h-6 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-black shrink-0 mt-0.5">{n}</div>
            <div className="min-w-0">
                <div className="text-sm font-bold text-text-primary leading-tight">{title}</div>
                {hint && <div className="text-[11px] text-text-muted mt-0.5">{hint}</div>}
            </div>
        </div>
    );
}

export default function ProjectInvoiceTab({ project, agencySettings, templates, employees, onUpdateProject }: ProjectInvoiceTabProps) {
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

    // Draft State
    const [billingType, setBillingType] = useState<'full' | 'fraction' | 'positions'>('full');
    const [billingFraction, setBillingFraction] = useState<number>(1);
    const [customPercentage, setCustomPercentage] = useState<string>('');
    const [selectedPositions, setSelectedPositions] = useState<{ position_id: string, percentage: number }[]>([]);
    const [introText, setIntroText] = useState('');
    const [outroText, setOutroText] = useState('');
    const [purchaseOrderNumber, setPurchaseOrderNumber] = useState('');
    const [documentDate, setDocumentDate] = useState(''); // Belegdatum (optional)
    const [serviceDateFrom, setServiceDateFrom] = useState(''); // Leistungsdatum von (optional)
    const [serviceDateTo, setServiceDateTo] = useState(''); // Leistungsdatum bis (optional)
    const [invoiceContactId, setInvoiceContactId] = useState(project.invoice_contact_id || '');
    // Unterzeichner / Ansprechperson im PDF — default: Projektleiter.
    const defaultSignerId = project.project_manager_id || project.employees?.id || '';
    const [signerEmployeeId, setSignerEmployeeId] = useState(defaultSignerId);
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
        const taxRate = 0.20;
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
        const tax = net * 0.20;
        return { net, tax, gross: net + tax };
    };

    const handleSaveInvoice = async (status: 'draft' | 'final' = 'draft') => {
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
            toast.success(status === 'final' ? 'Rechnung finalisiert.' : 'Rechnung gespeichert.');
        }
    };

    // Vor der Vorschau/dem Export auf Pflichtangaben (§ 11 UStG) prüfen.
    const openInvoicePreview = () => {
        const issues = validateInvoicePdf({
            agency: agencySettings,
            client: project.clients || null,
            invoice: {
                total_gross: calculateTotals().gross,
                service_date_from: serviceDateFrom || null,
                service_date_to: serviceDateTo || null,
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
    const finalizeInvoice = async (inv: ProjectInvoice) => {
        if (busyId) return;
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
        <div className="space-y-6 pb-16 animate-in fade-in slide-in-from-bottom-2 duration-300">

            {/* ─ Finanzübersicht ──────────────────────────────────── */}
            <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-text-muted mb-3">Finanzübersicht</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-surface border border-default rounded-2xl p-5 shadow-sm">
                    <div className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Gesamtvolumen</div>
                    <div className="text-2xl font-black text-text-primary leading-none mb-1">
                        {stats.totalGross.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €
                    </div>
                    <div className="text-xs text-text-muted">{stats.totalNet.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} € netto</div>
                </div>
                <div className="bg-surface border border-default rounded-2xl p-5 shadow-sm">
                    <div className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Bereits abgerechnet</div>
                    <div className="text-2xl font-black text-success leading-none mb-1">
                        {stats.billedGross.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                        <div className="flex-1 h-1.5 bg-subtle rounded-full overflow-hidden">
                            <div className="h-full bg-success rounded-full transition-all duration-700" style={{ width: `${billedPct}%` }} />
                        </div>
                        <span className="text-[10px] font-bold text-text-muted">{billedPct}%</span>
                    </div>
                </div>
                <div className="bg-accent/10 border border-accent/20 rounded-2xl p-5 shadow-sm">
                    <div className="text-[10px] font-black uppercase tracking-widest text-accent mb-2">Noch ausstehend</div>
                    <div className="text-2xl font-black text-accent leading-none mb-1">
                        {stats.remainingGross.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €
                    </div>
                    <div className="text-xs text-accent/70">{stats.remainingNet.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} € netto</div>
                </div>
                </div>
            </div>

            {/* ─ Neue Rechnung ─────────────────────────────────────── */}
            <div className="bg-surface rounded-2xl border border-default shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-default bg-subtle flex items-center gap-3">
                    <div className="w-6 h-6 rounded-full bg-accent text-surface flex items-center justify-center text-xs font-black shrink-0">+</div>
                    <h3 className="text-sm font-bold text-text-primary">
                        {editingInvoiceId ? 'Entwurf bearbeiten' : 'Neue Rechnung erstellen'}
                    </h3>
                    {editingInvoiceId && (
                        <button onClick={resetDraft} className="ml-auto text-xs text-text-muted hover:text-text-primary transition">
                            Abbrechen
                        </button>
                    )}
                </div>

                <div className="p-5 space-y-8">
                    {/* 1 · Empfänger & Absender */}
                    <section>
                        <StepHeader n={1} title="Empfänger & Absender" hint="Wer bekommt die Rechnung — und wer zeichnet dafür verantwortlich." />
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            {/* Empfänger */}
                            <div>
                                <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider mb-2">Rechnungsempfänger</div>
                                <div className="space-y-3">
                                    <label className="relative group bg-subtle p-4 rounded-xl border border-default flex items-center gap-4 hover:border-accent transition-all cursor-pointer overflow-hidden">
                                        <select
                                            value={invoiceContactId}
                                            onChange={(e) => setInvoiceContactId(e.target.value)}
                                            className="absolute inset-0 w-full h-full opacity-0 z-10 cursor-pointer"
                                        >
                                            <option value="">Standard (Kundendaten)</option>
                                            {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                        </select>
                                        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center text-accent shrink-0">
                                            <User size={16} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-0.5">Empfänger</div>
                                            <div className="text-sm font-bold text-text-primary truncate">
                                                {invoiceContactId ? (contacts.find(c => c.id === invoiceContactId)?.name || 'Gelöschter Kontakt') : 'Standard (Kundendaten)'}
                                            </div>
                                        </div>
                                        <ChevronDown size={14} className="text-text-muted shrink-0" />
                                    </label>
                                    <button
                                        onClick={() => setIsAddingContact(true)}
                                        className="w-full bg-subtle p-3 rounded-xl border border-dashed border-default flex items-center gap-3 hover:border-accent hover:bg-accent/5 transition-all group"
                                    >
                                        <div className="w-8 h-8 rounded-lg bg-surface border border-default group-hover:bg-accent/10 group-hover:border-accent/30 flex items-center justify-center text-text-muted group-hover:text-accent transition-colors">
                                            <Plus size={15} />
                                        </div>
                                        <div className="text-left">
                                            <div className="text-sm font-bold text-text-primary">Empfänger hinzufügen</div>
                                            <div className="text-xs text-text-muted">Neuen Kontakt anlegen</div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {/* Absender / Ansprechperson */}
                            <div>
                                <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider mb-2">Ansprechperson (im PDF)</div>
                                <div className="space-y-3">
                                    <label className="relative group bg-subtle p-4 rounded-xl border border-default flex items-center gap-4 hover:border-accent transition-all cursor-pointer overflow-hidden">
                                        <select
                                            value={signerEmployeeId}
                                            onChange={(e) => setSignerEmployeeId(e.target.value)}
                                            className="absolute inset-0 w-full h-full opacity-0 z-10 cursor-pointer"
                                        >
                                            <option value="">Keine Ansprechperson</option>
                                            {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                        </select>
                                        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center text-accent shrink-0">
                                            <User size={16} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-0.5">Unterzeichner</div>
                                            <div className="text-sm font-bold text-text-primary truncate">
                                                {signer ? signer.name : 'Keine Ansprechperson'}
                                            </div>
                                        </div>
                                        <ChevronDown size={14} className="text-text-muted shrink-0" />
                                    </label>
                                    {signer && (
                                        <div className="bg-subtle p-3 rounded-xl border border-default flex flex-col justify-center gap-0.5 min-w-0">
                                            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-0.5">Kontaktdaten</div>
                                            <div className="text-xs text-text-secondary truncate">{signer.email || <span className="text-text-placeholder">Keine E-Mail hinterlegt</span>}</div>
                                            <div className="text-xs text-text-secondary truncate">{signer.phone || <span className="text-text-placeholder">Keine Telefonnummer hinterlegt</span>}</div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Bestellnummer (optional) */}
                        <div className="mt-5">
                            <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider mb-2">Bestellnummer <span className="text-text-placeholder normal-case font-medium">(optional)</span></div>
                            <input
                                type="text"
                                value={purchaseOrderNumber}
                                onChange={(e) => setPurchaseOrderNumber(e.target.value)}
                                placeholder="z.B. Bestell-/Auftragsnummer des Kunden"
                                className="w-full p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:border-accent focus:bg-surface outline-none transition-all"
                            />
                            <div className="text-xs text-text-muted mt-1.5">Erscheint im PDF-Kopf nur, wenn ausgefüllt.</div>
                        </div>

                        {/* Belegdatum & Leistungszeitraum (optional) */}
                        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
                            {/* Belegdatum */}
                            <div>
                                <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider mb-2">Belegdatum <span className="text-text-placeholder normal-case font-medium">(optional)</span></div>
                                <input
                                    type="date"
                                    value={documentDate}
                                    onChange={(e) => setDocumentDate(e.target.value)}
                                    className="w-full p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:border-accent focus:bg-surface outline-none transition-all"
                                />
                                <div className="text-xs text-text-muted mt-1.5">Überschreibt das automatische Erstellungsdatum im PDF.</div>
                            </div>

                            {/* Leistungszeitraum von–bis */}
                            <div>
                                <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider mb-2">Leistungsdatum <span className="text-text-placeholder normal-case font-medium">(optional)</span></div>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="date"
                                        value={serviceDateFrom}
                                        max={serviceDateTo || undefined}
                                        onChange={(e) => setServiceDateFrom(e.target.value)}
                                        aria-label="Leistungsdatum von"
                                        className="w-full p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:border-accent focus:bg-surface outline-none transition-all"
                                    />
                                    <span className="text-text-muted text-sm shrink-0">bis</span>
                                    <input
                                        type="date"
                                        value={serviceDateTo}
                                        min={serviceDateFrom || undefined}
                                        onChange={(e) => setServiceDateTo(e.target.value)}
                                        aria-label="Leistungsdatum bis"
                                        className="w-full p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:border-accent focus:bg-surface outline-none transition-all"
                                    />
                                </div>
                                <div className="text-xs text-text-muted mt-1.5">Zeitraum, in dem die Leistung erbracht wurde.</div>
                            </div>
                        </div>
                    </section>

                    {/* 2 · Abrechnung */}
                    <section>
                        <StepHeader n={2} title="Abrechnung" hint="Was soll mit dieser Rechnung abgerechnet werden?" />
                        <div className="space-y-5">
                            {/* Abrechnungstyp */}
                            <div>
                        <div className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">Abrechnungstyp</div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            {[
                                { id: 'full', label: 'Gesamtabrechnung', sub: '100% des verbleibenden Volumens', icon: CheckCircle },
                                { id: 'fraction', label: 'Teilbetrag', sub: 'Einen Bruchteil abrechnen', icon: Layers },
                                { id: 'positions', label: 'Einzelne Positionen', sub: 'Spezifische Leistungen wählen', icon: TrendingUp },
                            ].map(({ id, label, sub, icon: Icon }) => (
                                <button
                                    key={id}
                                    onClick={() => {
                                        setBillingType(id as any);
                                        if (id !== 'fraction') setBillingFraction(1);
                                        if (id !== 'positions') setSelectedPositions([]);
                                    }}
                                    className={`p-4 rounded-xl border-2 text-left transition-all ${billingType === id
                                        ? 'border-accent bg-accent/10 text-accent'
                                        : 'border-default hover:border-accent/50 text-text-primary bg-subtle'
                                        }`}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        <Icon size={15} className={billingType === id ? 'text-accent' : 'text-text-muted'} />
                                        <span className="font-bold text-sm">{label}</span>
                                    </div>
                                    <span className="text-xs text-text-muted">{sub}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Fraction options */}
                    {billingType === 'fraction' && (
                        <div className="animate-in fade-in slide-in-from-top-2">
                            <div className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">Anteil wählen</div>
                            <div className="flex flex-wrap items-center gap-2 mb-3">
                                {[1, 0.5, 0.33, 0.25].map(f => (
                                    <button
                                        key={f}
                                        onClick={() => { setBillingFraction(f); setCustomPercentage(''); }}
                                        className={`px-4 py-2 rounded-xl text-sm font-bold border transition-all ${billingFraction === f && !customPercentage
                                            ? 'bg-accent text-surface border-accent shadow-lg shadow-accent/20'
                                            : 'bg-subtle text-text-secondary border-default hover:bg-hover'
                                            }`}
                                    >
                                        {f === 1 ? '100%' : (f === 0.5 ? '50%' : (f === 0.33 ? '33%' : '25%'))} Rest
                                    </button>
                                ))}
                                <div className="relative">
                                    <input
                                        type="number"
                                        placeholder="Eigener"
                                        value={customPercentage}
                                        onChange={(e) => { setCustomPercentage(e.target.value); setBillingFraction(0); }}
                                        className={`w-28 pl-3 pr-8 py-2 border rounded-xl text-sm font-bold focus:ring-2 focus:ring-accent/20 outline-none transition-all ${customPercentage ? 'border-accent bg-accent/5' : 'border-default bg-subtle text-text-primary'}`}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted text-xs font-bold">%</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-medium px-3 py-2 rounded-xl w-fit" style={{ color: 'var(--color-info-text)', background: 'var(--color-info-subtle)', border: '1px solid var(--color-info-border)' }}>
                                <Info size={13} />
                                Prozentsatz bezieht sich auf den verbleibenden Restbetrag.
                            </div>
                        </div>
                    )}

                    {/* Positions table */}
                    {billingType === 'positions' && (
                        <div className="animate-in fade-in slide-in-from-top-2">
                            <div className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">Positionen wählen</div>
                            <div className="border border-default rounded-xl overflow-hidden">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-subtle">
                                        <tr>
                                            <th className="px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wider">Position</th>
                                            <th className="px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wider">Gesamt</th>
                                            <th className="px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wider">Abgerechnet</th>
                                            <th className="px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wider w-32">Anteil %</th>
                                            <th className="px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wider text-right">Betrag</th>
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

                        </div>
                    </section>

                    {/* 3 · Texte */}
                    <section>
                        <StepHeader n={3} title="Texte" hint="Einleitung und Schluss — Platzhalter werden automatisch mit den Empfänger-Daten gefüllt." />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-xs font-bold text-text-muted uppercase tracking-wider">Einleitungstext</label>
                                <TemplateSelect
                                    templates={templates}
                                    onSelect={(content) => setIntroText(fillPlaceholders(content, recipientContact, project.clients || null))}
                                />
                            </div>
                            <textarea
                                value={introText}
                                onChange={(e) => setIntroText(e.target.value)}
                                placeholder="Z.B. Sehr geehrte Damen und Herren, anbei erhalten Sie die Rechnung…"
                                className="w-full h-28 p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:ring-2 focus:ring-accent focus:border-accent outline-none resize-none placeholder:text-text-placeholder"
                            />
                            <div className="text-[10px] text-text-muted mt-1 space-y-0.5">
                                <div className="truncate" title={`Platzhalter werden mit den Empfänger-Daten gefüllt: ${PLACEHOLDER_HINT}`}>
                                    Platzhalter: <span className="font-mono">{PLACEHOLDER_HINT}</span>
                                </div>
                                <div>Diese Texte als Vorlage speichern/bearbeiten: <span className="font-semibold text-text-secondary">Einstellungen → Vorlagen</span>.</div>
                            </div>
                        </div>
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-xs font-bold text-text-muted uppercase tracking-wider">Schlusstext</label>
                                <TemplateSelect
                                    templates={templates}
                                    onSelect={(content) => setOutroText(fillPlaceholders(content, recipientContact, project.clients || null))}
                                />
                            </div>
                            <textarea
                                value={outroText}
                                onChange={(e) => setOutroText(e.target.value)}
                                placeholder="Z.B. Wir bitten um Überweisung innerhalb von 14 Tagen…"
                                className="w-full h-28 p-4 border border-default bg-subtle text-text-primary rounded-xl text-sm focus:ring-2 focus:ring-accent focus:border-accent outline-none resize-none placeholder:text-text-placeholder"
                            />
                        </div>
                    </div>

                    </section>
                </div>

                {/* Footer / Action bar */}
                <div className="px-5 py-4 border-t border-default bg-subtle flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                        <div className="text-xs text-text-muted mb-0.5">Rechnungsbetrag diese Rechnung</div>
                        <div className="flex items-baseline gap-2">
                            <span className="text-xl font-black text-text-primary">{totals.gross.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</span>
                            <span className="text-xs text-text-muted">inkl. 20% USt.</span>
                        </div>
                        <div className="text-xs text-text-secondary mt-0.5">Danach noch ausstehend: {Math.max(0, stats.remainingGross - totals.gross).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</div>
                    </div>
                    <div className="flex gap-3 w-full sm:w-auto">
                        <button
                            onClick={openInvoicePreview}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-surface border border-default text-text-primary px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-hover transition shadow-sm"
                        >
                            <Eye size={15} /> Vorschau
                        </button>
                        <button
                            onClick={() => handleSaveInvoice('draft')}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-accent text-surface px-5 py-2.5 rounded-xl text-sm font-bold hover:brightness-110 transition shadow-lg shadow-accent/20"
                        >
                            <Receipt size={14} /> Rechnung erstellen
                        </button>
                    </div>
                </div>
            </div>

            {/* ─ Rechnungs-Historie ─────────────────────────────────── */}
            <div className="bg-surface rounded-2xl border border-default shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-default bg-subtle flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <History size={15} className="text-text-muted" />
                        <h3 className="text-sm font-bold text-text-primary">Bisherige Rechnungen</h3>
                    </div>
                    {invoices.length > 0 && (
                        <span className="text-xs font-bold bg-accent/10 text-accent px-2 py-0.5 rounded-full">
                            {invoices.length}
                        </span>
                    )}
                </div>

                {invoices.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center px-6">
                        <div className="w-12 h-12 rounded-2xl bg-subtle border border-default flex items-center justify-center mb-3">
                            <Receipt size={20} className="text-text-placeholder" />
                        </div>
                        <p className="text-sm font-semibold text-text-primary mb-1">Noch keine Rechnungen</p>
                        <p className="text-xs text-text-secondary">Erstelle deine erste Rechnung für dieses Projekt.</p>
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
                                <div key={inv.id} className="flex items-center justify-between px-5 py-4 hover:bg-hover transition-colors group">
                                    <div className="flex items-center gap-4 min-w-0">
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.cls}`}>
                                            {isDraft ? <FileText size={16} /> : <Lock size={15} />}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                                                <span className="font-bold text-sm text-text-primary">{num} – {inv.billed_data.title}</span>
                                                <span className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${meta.cls}`}>{meta.label}</span>
                                                {isStorno && (
                                                    <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-danger-subtle text-danger-text">Storno</span>
                                                )}
                                            </div>
                                            <div className="text-xs text-text-secondary">
                                                {new Date(inv.invoice_date).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                {' · '}<span className="font-bold">{inv.total_gross.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</span>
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
                                                    className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-bold bg-accent text-accent-text hover:brightness-110 transition disabled:opacity-50"
                                                    title="Rechtssicher festschreiben (danach unveränderbar)"
                                                >
                                                    <ShieldCheck size={14} /> {busy ? 'Läuft…' : 'Festschreiben'}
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

            <ConfirmModal
                isOpen={!!stornoTarget}
                title="Rechnung stornieren"
                message="Die festgeschriebene Rechnung bleibt unverändert erhalten; es wird eine verknüpfte Stornorechnung (negative Beträge) mit eigener Nummer erzeugt. Fortfahren?"
                confirmText="Stornieren"
                onConfirm={performStorno}
                onCancel={() => setStornoTarget(null)}
                type="danger"
            />
        </div>
    );
}
