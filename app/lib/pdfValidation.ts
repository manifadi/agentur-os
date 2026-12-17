import { AgencySettings, Client, Employee, ProjectInvoice } from '../types';

/**
 * Validierung der Pflicht-/Best-Practice-Angaben vor dem PDF-Export.
 *
 * Grundlage Rechnung: § 11 UStG (Österreich) — Pflichtangaben einer Rechnung.
 * Grundlage Angebot: österr. Best Practices (kein Steuerdokument, daher schlanker).
 *
 * Liefert eine Liste fehlender Felder mit Begründung + Link dorthin, wo man sie
 * eintragen kann. Blockiert nie — der Nutzer kann im Modal "Trotzdem exportieren".
 */

export type IssueSeverity = 'pflicht' | 'empfohlen';

export interface PdfFieldIssue {
    label: string;        // z.B. "UID-Nummer (Absender)"
    reason: string;       // kurze Begründung, inkl. Gesetzesbezug
    severity: IssueSeverity;
    href?: string;        // wohin zum Eintragen (intern)
    linkLabel?: string;   // Linktext; ohne href -> reiner Hinweistext
}

const isBlank = (v: unknown): boolean =>
    v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

// Link-Ziele (Routen, an denen die Daten gepflegt werden)
const HREF_AGENCY = '/einstellungen?section=unternehmen';
const HREF_BRANDING = '/einstellungen?section=branding';
const clientHref = (client: Client | null) => (client?.id ? `/clients/${client.id}` : '/uebersicht');

/** Gemeinsame Absender-(Agentur-)Prüfungen für beide Dokumenttypen. */
function checkAgency(agency: AgencySettings | null, issues: PdfFieldIssue[], opts: { requireUid: boolean }) {
    if (!agency) {
        issues.push({
            label: 'Agentur-Stammdaten',
            reason: 'Es sind keine Unternehmensdaten hinterlegt (Name, Anschrift, UID …).',
            severity: 'pflicht',
            href: HREF_AGENCY,
            linkLabel: 'Unternehmensdaten einrichten',
        });
        return;
    }
    if (isBlank(agency.company_name)) {
        issues.push({
            label: 'Firmenname (Absender)',
            reason: 'Pflichtangabe: Name des leistenden Unternehmers (§ 11 UStG).',
            severity: 'pflicht', href: HREF_AGENCY, linkLabel: 'In Unternehmensdaten ergänzen',
        });
    }
    if (isBlank(agency.address)) {
        issues.push({
            label: 'Anschrift (Absender)',
            reason: 'Pflichtangabe: Anschrift des leistenden Unternehmers (§ 11 UStG).',
            severity: 'pflicht', href: HREF_AGENCY, linkLabel: 'In Unternehmensdaten ergänzen',
        });
    }
    if (opts.requireUid && isBlank(agency.tax_id)) {
        issues.push({
            label: 'UID-Nummer (Absender)',
            reason: 'Pflichtangabe: UID-Nummer des leistenden Unternehmers (§ 11 UStG).',
            severity: 'pflicht', href: HREF_AGENCY, linkLabel: 'In Unternehmensdaten ergänzen',
        });
    }
    if (isBlank(agency.logo_url) && isBlank(agency.document_header_url) && isBlank(agency.company_name)) {
        issues.push({
            label: 'Logo / Briefkopf',
            reason: 'Kein Logo bzw. Briefkopf hinterlegt — das PDF erscheint ohne Kopfgrafik.',
            severity: 'empfohlen', href: HREF_BRANDING, linkLabel: 'Branding hinterlegen',
        });
    }
}

/** Empfänger-(Kunden-)Prüfungen. */
function checkClient(client: Client | null, issues: PdfFieldIssue[]) {
    if (!client) {
        issues.push({
            label: 'Rechnungsempfänger',
            reason: 'Dem Projekt ist kein Kunde zugeordnet — Empfängername & -anschrift fehlen.',
            severity: 'pflicht', href: '/uebersicht', linkLabel: 'Kunde am Projekt hinterlegen',
        });
        return;
    }
    if (isBlank(client.address)) {
        issues.push({
            label: 'Anschrift (Empfänger)',
            reason: 'Pflichtangabe: Anschrift des Leistungsempfängers (§ 11 UStG).',
            severity: 'pflicht', href: clientHref(client), linkLabel: 'Kundenadresse ergänzen',
        });
    }
}

/** Schwellenwerte § 11 UStG (Stand 2026). */
export const KLEINBETRAG_LIMIT_GROSS = 400;    // bis 400 € brutto: vereinfachte Rechnung (§ 11 Abs 6)
export const RECIPIENT_UID_LIMIT_GROSS = 10000; // ab 10.000 € brutto: UID des Empfängers (§ 11 Abs 1 Z 2)

/** Rechnung — Pflichtangaben gem. § 11 UStG. */
export function validateInvoicePdf(args: {
    agency: AgencySettings | null;
    client: Client | null;
    invoice: Partial<ProjectInvoice>;
    signer?: Employee | null;
}): PdfFieldIssue[] {
    const { agency, client, invoice } = args;
    const issues: PdfFieldIssue[] = [];

    const gross = Number(invoice.total_gross || 0);
    // Kleinbetragsrechnung (≤ 400 € brutto): Empfängerdaten, fortlaufende Nummer
    // und UID sind dort nicht zwingend — sonst würden wir Pflichten melden, die
    // es gar nicht gibt.
    const isSmallAmount = gross > 0 && gross <= KLEINBETRAG_LIMIT_GROSS;

    checkAgency(agency, issues, { requireUid: !isSmallAmount });
    if (!isSmallAmount) checkClient(client, issues);

    // Leistungsdatum / -zeitraum (Tag bzw. Zeitraum der Leistung, § 11 UStG).
    // Auch dann anzugeben, wenn er dem Rechnungsdatum entspricht.
    if (isBlank(invoice.service_date_from) && isBlank(invoice.service_date_to)) {
        issues.push({
            label: 'Leistungsdatum / -zeitraum',
            reason: 'Pflichtangabe: Tag bzw. Zeitraum der Leistung (§ 11 UStG) — auch wenn er dem Rechnungsdatum entspricht.',
            severity: 'pflicht',
            linkLabel: 'Oben im Formular unter „Leistungsdatum" eintragen',
        });
    }

    // Steuersatz & Steuerbetrag müssen ausgewiesen sein und zueinander passen.
    const net = Number(invoice.total_net || 0);
    const tax = Number(invoice.total_tax || 0);
    if (net > 0 && tax === 0) {
        issues.push({
            label: 'Steuerbetrag',
            reason: 'Pflichtangabe: Steuersatz und Steuerbetrag (§ 11 UStG). Bei 0 € USt. muss stattdessen der Grund der Steuerbefreiung auf der Rechnung stehen (z.B. Kleinunternehmer § 6 Abs 1 Z 27 UStG oder Reverse Charge).',
            severity: 'pflicht',
            linkLabel: 'Steuersatz in den Unternehmensdaten prüfen',
            href: HREF_AGENCY,
        });
    }
    if (net > 0 && Math.abs(net + tax - gross) > 0.02) {
        issues.push({
            label: 'Rechnungsbeträge inkonsistent',
            reason: 'Netto + Steuerbetrag ergeben nicht die Bruttosumme — die Rechnung wäre rechnerisch fehlerhaft.',
            severity: 'pflicht',
        });
    }

    // Leistungsbeschreibung: „Beratung"/„Leistung" allein genügt nicht — es
    // braucht Art und Umfang der Leistung.
    if (isBlank(invoice.billed_data?.title)) {
        issues.push({
            label: 'Leistungsbeschreibung',
            reason: 'Pflichtangabe: Art und Umfang der Leistung (§ 11 UStG). Sammelbegriffe wie „Beratung" reichen nicht aus.',
            severity: 'pflicht',
            linkLabel: 'Abrechnungsart & Positionen oben prüfen',
        });
    }

    // UID des Empfängers ist ab 10.000 € brutto Pflicht (§ 11 Abs 1 Z 2 UStG).
    if (gross >= RECIPIENT_UID_LIMIT_GROSS && client && isBlank(client.uid_number)) {
        issues.push({
            label: 'UID-Nummer (Empfänger)',
            reason: `Pflichtangabe ab ${RECIPIENT_UID_LIMIT_GROSS.toLocaleString('de-DE')} € brutto: UID-Nummer des Leistungsempfängers (§ 11 UStG).`,
            severity: 'pflicht', href: clientHref(client), linkLabel: 'Kunden-UID ergänzen',
        });
    }

    // Hinweis: Die fortlaufende Rechnungsnummer (§ 11 UStG) wird beim
    // Festschreiben per RPC lückenlos vergeben — sie kann hier nicht fehlen und
    // wird daher bewusst nicht geprüft.

    // Bankverbindung (Best Practice für die Zahlungsabwicklung).
    if (agency && (isBlank(agency.iban) || isBlank(agency.bic))) {
        issues.push({
            label: 'Bankverbindung (IBAN / BIC)',
            reason: 'Empfohlen: ohne IBAN/BIC kann der Kunde den Betrag nicht überweisen.',
            severity: 'empfohlen', href: HREF_AGENCY, linkLabel: 'Bankverbindung ergänzen',
        });
    }

    // Zahlungsziel gehört zu einer vollständigen Rechnung (kein UStG-Pflichtfeld,
    // aber Voraussetzung für Verzug/Mahnung).
    if (!invoice.due_date && isBlank(invoice.outro_text)) {
        issues.push({
            label: 'Zahlungsziel',
            reason: 'Empfohlen: ohne Zahlungsfrist im Schlusstext (z.B. „zahlbar innerhalb von 14 Tagen") gerät der Kunde nicht automatisch in Verzug.',
            severity: 'empfohlen',
            linkLabel: 'Im Schlusstext oben ergänzen',
        });
    }

    return issues;
}

/** Sammelrechnung / Sammelangebot — Absender & Empfänger; UID nur bei Rechnung Pflicht. */
export function validateCollectivePdf(args: {
    docType: 'invoice' | 'offer';
    agency: AgencySettings | null;
    client: Client | null;
}): PdfFieldIssue[] {
    const { docType, agency, client } = args;
    const issues: PdfFieldIssue[] = [];
    checkAgency(agency, issues, { requireUid: docType === 'invoice' });
    checkClient(client, issues);
    if (docType === 'offer' && agency && isBlank(agency.tax_id)) {
        issues.push({
            label: 'UID-Nummer (Absender)',
            reason: 'Empfohlen: UID-Nummer gehört zu einem vollständigen Geschäftsdokument.',
            severity: 'empfohlen', href: HREF_AGENCY, linkLabel: 'In Unternehmensdaten ergänzen',
        });
    }
    return issues;
}

/** Angebot — kein Steuerdokument; geprüft werden Identität von Absender & Empfänger. */
export function validateOfferPdf(args: {
    agency: AgencySettings | null;
    client: Client | null;
}): PdfFieldIssue[] {
    const { agency, client } = args;
    const issues: PdfFieldIssue[] = [];

    checkAgency(agency, issues, { requireUid: false });
    checkClient(client, issues);

    // UID auf dem Angebot ist keine Pflicht, aber üblich/empfohlen.
    if (agency && isBlank(agency.tax_id)) {
        issues.push({
            label: 'UID-Nummer (Absender)',
            reason: 'Empfohlen: UID-Nummer gehört zu einem vollständigen Geschäftsdokument.',
            severity: 'empfohlen', href: HREF_AGENCY, linkLabel: 'In Unternehmensdaten ergänzen',
        });
    }

    return issues;
}
