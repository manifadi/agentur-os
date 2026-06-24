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

/** Rechnung — Pflichtangaben gem. § 11 UStG. */
export function validateInvoicePdf(args: {
    agency: AgencySettings | null;
    client: Client | null;
    invoice: Partial<ProjectInvoice>;
    signer?: Employee | null;
}): PdfFieldIssue[] {
    const { agency, client, invoice } = args;
    const issues: PdfFieldIssue[] = [];

    checkAgency(agency, issues, { requireUid: true });
    checkClient(client, issues);

    // Leistungsdatum / -zeitraum (Tag bzw. Zeitraum der Leistung, § 11 UStG).
    if (isBlank(invoice.service_date_from) && isBlank(invoice.service_date_to)) {
        issues.push({
            label: 'Leistungsdatum / -zeitraum',
            reason: 'Pflichtangabe: Tag bzw. Zeitraum der Leistung (§ 11 UStG). Ohne Eintrag gilt das Rechnungsdatum.',
            severity: 'pflicht',
            linkLabel: 'Oben im Formular unter „Leistungsdatum" eintragen',
        });
    }

    // UID des Empfängers ist ab 10.000 € brutto Pflicht (§ 11 Abs 1 Z 2 UStG).
    const gross = Number(invoice.total_gross || 0);
    if (gross >= 10000 && client && isBlank(client.uid_number)) {
        issues.push({
            label: 'UID-Nummer (Empfänger)',
            reason: 'Pflichtangabe ab 10.000 € brutto: UID-Nummer des Leistungsempfängers (§ 11 UStG).',
            severity: 'pflicht', href: clientHref(client), linkLabel: 'Kunden-UID ergänzen',
        });
    }

    // Bankverbindung (Best Practice für die Zahlungsabwicklung).
    if (agency && (isBlank(agency.iban) || isBlank(agency.bic))) {
        issues.push({
            label: 'Bankverbindung (IBAN / BIC)',
            reason: 'Empfohlen: ohne IBAN/BIC kann der Kunde den Betrag nicht überweisen.',
            severity: 'empfohlen', href: HREF_AGENCY, linkLabel: 'Bankverbindung ergänzen',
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
