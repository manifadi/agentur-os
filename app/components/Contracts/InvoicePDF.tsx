import React from 'react';
import { Page, Text, View, Document, StyleSheet, Image } from '@react-pdf/renderer';
import { Project, AgencySettings, Client, ProjectInvoice, Employee } from '../../types';
import { parseIsoLocal } from '../../utils/date';
import { fillPlaceholders } from '../../utils/placeholders';

export const styles = StyleSheet.create({
    page: {
        paddingTop: 120, // More space for Fixed Header
        paddingBottom: 100, // Fixed Footer buffer
        paddingHorizontal: 50,
        fontFamily: 'Helvetica',
        fontSize: 9,
        color: '#111827',
        lineHeight: 1.4,
    },
    // FIXED HEADER
    headerFixed: {
        position: 'absolute',
        top: 20,
        left: 50,
        right: 50,
        height: 80,
    },
    headerLogo: {
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        objectPosition: 'left',
    },

    // META BLOCK
    metaContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 30,
        marginTop: 0,
        alignItems: 'flex-start',
    },
    addressBlock: {
        width: '45%',
        paddingTop: 10,
    },
    senderLine: {
        fontSize: 6,
        color: '#666',
        marginBottom: 4,
        textDecoration: 'underline',
    },
    metaBlock: {
        width: '50%',
        alignItems: 'flex-end',
    },
    metaRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        marginBottom: 2,
    },
    metaLabel: {
        width: 80,
        textAlign: 'right',
        color: '#6B7280',
        fontSize: 8,
        marginRight: 10,
    },
    metaValue: {
        width: 140,
        textAlign: 'right',
        fontSize: 8,
        fontWeight: 'bold',
    },

    // TITLE
    titleBlock: {
        marginBottom: 20,
        borderBottomWidth: 1,
        borderBottomColor: '#E5E7EB',
        paddingBottom: 8,
    },
    mainTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        marginBottom: 4,
    },
    subTitle: {
        fontSize: 10,
        color: '#4B5563',
    },

    // TABLE
    table: {
        width: '100%',
        marginBottom: 20,
        borderTopWidth: 1,
        borderTopColor: '#E5E7EB',
    },
    tableHeaderRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: '#E5E7EB',
        backgroundColor: '#F9FAFB',
        paddingVertical: 6,
        paddingHorizontal: 4,
        alignItems: 'center',
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: '#F3F4F6',
        paddingVertical: 6,
        paddingHorizontal: 4,
        alignItems: 'flex-start',
    },

    // Columns
    colNum: { width: '8%', fontSize: 8, color: '#6B7280' },
    colDesc: { width: '47%', fontSize: 8 },
    colQty: { width: '15%', textAlign: 'right', fontSize: 8 },
    colUnit: { width: '15%', textAlign: 'right', fontSize: 8 },
    colTotal: { width: '15%', textAlign: 'right', fontSize: 8 },

    // TEXT
    textBlock: {
        marginBottom: 15,
        textAlign: 'justify',
        fontSize: 8.5,
        lineHeight: 1.5,
    },

    // TOTALS
    totalBlock: {
        marginTop: 10,
        alignSelf: 'flex-end',
        width: '45%',
    },
    totalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 3,
        paddingVertical: 1,
    },
    totalLabel: { fontSize: 8.5 },
    totalLabelBold: { fontSize: 9, fontWeight: 'bold' },
    totalValue: { fontSize: 8.5, textAlign: 'right' },
    totalValueBold: { fontSize: 9, fontWeight: 'bold', textAlign: 'right' },

    // FIXED FOOTER
    footerFixed: {
        position: 'absolute',
        bottom: 25,
        left: 50,
        right: 50,
        borderTopWidth: 0.5,
        borderTopColor: '#E5E7EB',
        paddingTop: 10,
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    footerCol: {
        width: '32%',
    },
    footerLine: {
        fontSize: 6,
        color: '#6B7280',
        marginBottom: 1,
    },
    redLine: {
        width: 15,
        height: 1.5,
        backgroundColor: '#E11D48',
        marginBottom: 4,
    }
});

/** Briefkopf und Fußzeile, auf jeder Seite. Auch für Mahnungen. */
export function PdfHeader({ agency }: { agency: AgencySettings | null }) {
    return (
        <View style={styles.headerFixed} fixed>
            {agency?.document_header_url ? (
                <Image src={agency.document_header_url} style={styles.headerLogo} />
            ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', height: '100%' }}>
                    {agency?.logo_url && <Image src={agency.logo_url} style={{ width: 150, height: 50, objectFit: 'contain' }} />}
                    {!agency?.logo_url && <Text style={{ fontSize: 20, fontWeight: 'bold' }}>{agency?.company_name}</Text>}
                </View>
            )}
        </View>
    );
}

export function PdfFooter({ agency }: { agency: AgencySettings | null }) {
    return (
        <View style={styles.footerFixed} fixed>
            <View style={styles.footerCol}>
                <View style={styles.redLine} />
                {agency?.company_name ? <Text style={[styles.footerLine, { fontWeight: 'bold', color: '#111827' }]}>{agency.company_name}</Text> : null}
                {agency?.general_phone ? <Text style={styles.footerLine}>{agency.general_phone}</Text> : null}
                {agency?.general_email ? <Text style={styles.footerLine}>{agency.general_email}</Text> : null}
                {agency?.website ? <Text style={styles.footerLine}>{agency.website}</Text> : null}
            </View>
            <View style={styles.footerCol}>
                {agency?.address ? <Text style={styles.footerLine}>{agency.address}</Text> : null}
                {agency?.footer_text ? (
                    <View style={{ marginTop: 2 }}>
                        <Text style={styles.footerLine}>{agency.footer_text}</Text>
                    </View>
                ) : null}
            </View>
            <View style={[styles.footerCol, { alignItems: 'flex-end' }]}>
                {agency?.tax_id ? <Text style={styles.footerLine}>UID: {agency.tax_id}</Text> : null}
                {agency?.commercial_register ? <Text style={styles.footerLine}>FN: {agency.commercial_register}</Text> : null}
                {agency?.bank_name ? <Text style={styles.footerLine}>Bank: {agency.bank_name}</Text> : null}
                {agency?.iban ? <Text style={styles.footerLine}>IBAN: {agency.iban}</Text> : null}
                {agency?.bic ? <Text style={styles.footerLine}>BIC: {agency.bic}</Text> : null}
            </View>
        </View>
    );
}

interface InvoicePDFProps {
    project: Project;
    invoice: Partial<ProjectInvoice>;
    agency: AgencySettings | null;
    client: Client | null;
    signer?: Employee | null;
}

export default function InvoicePDF({ project, invoice, agency, client, signer }: InvoicePDFProps) {
    const fmt = (n: number) => (n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EUR';
    // Explizit gewählte Ansprechperson hat Vorrang, sonst Projektleiter.
    const pm = signer || project.employees;

    // Platzhalter im Intro/Outro mit Empfänger-Daten füllen (Catch-all).
    const introR = fillPlaceholders(invoice.intro_text || '', project.invoice_contact || null, client);
    const outroR = fillPlaceholders(invoice.outro_text || '', project.invoice_contact || null, client);

    // § 11 UStG verlangt Steuersatz UND Steuerbetrag. Der Satz wird aus den
    // tatsächlich gespeicherten Beträgen abgeleitet, damit Label und Zahl nie
    // auseinanderlaufen; Fallback ist der in den Einstellungen gepflegte Satz.
    const netAmount = invoice.total_net || 0;
    const taxAmount = invoice.total_tax || 0;
    const derivedRate = netAmount > 0 ? (taxAmount / netAmount) * 100 : (agency?.default_tax_rate ?? 20);
    const taxRateLabel = Number.isFinite(derivedRate)
        ? String(Math.round(derivedRate * 100) / 100).replace('.', ',')
        : String(agency?.default_tax_rate ?? 20);

    const renderItems = () => {
        if (invoice.billing_type === 'full') {
            return (
                <View style={styles.tableRow}>
                    <Text style={styles.colNum}>1.0</Text>
                    <Text style={styles.colDesc}>Gesamtabrechnung Projekt: {project.title}</Text>
                    <Text style={styles.colQty}>1</Text>
                    <Text style={styles.colUnit}>{fmt(invoice.total_net || 0).replace(' EUR', '')}</Text>
                    <Text style={styles.colTotal}>{fmt(invoice.total_net || 0).replace(' EUR', '')}</Text>
                </View>
            );
        } else if (invoice.billing_type === 'fraction') {
            return (
                <View style={styles.tableRow}>
                    <Text style={styles.colNum}>1.0</Text>
                    <Text style={styles.colDesc}>Teilabrechnung ({Math.round((invoice.billing_fraction || 1) * 100)}%) Projekt: {project.title}</Text>
                    <Text style={styles.colQty}>1</Text>
                    <Text style={styles.colUnit}>{fmt(invoice.total_net || 0).replace(' EUR', '')}</Text>
                    <Text style={styles.colTotal}>{fmt(invoice.total_net || 0).replace(' EUR', '')}</Text>
                </View>
            );
        } else if (invoice.billing_type === 'positions') {
            const allPositions = project.sections?.flatMap(s => s.positions || []) || project.positions || [];
            return invoice.billed_data?.items?.map((item, i) => {
                const pos = allPositions.find(p => p.id === item.position_id);
                if (!pos) return null;
                return (
                    <View key={i} style={styles.tableRow}>
                        <Text style={styles.colNum}>{i + 1}.0</Text>
                        <View style={styles.colDesc}>
                            <Text style={{ fontWeight: 'bold' }}>{pos.title}</Text>
                            <Text style={{ fontSize: 7, color: '#666' }}>Anteil: {item.percentage}% von {pos.quantity} {pos.unit}</Text>
                        </View>
                        <Text style={styles.colQty}>{item.percentage}%</Text>
                        <Text style={styles.colUnit}>{fmt(pos.unit_price * pos.quantity).replace(' EUR', '')}</Text>
                        <Text style={styles.colTotal}>{fmt(item.amount).replace(' EUR', '')}</Text>
                    </View>
                );
            });
        }
        return null;
    };

    return (
        <Document>
            <Page size="A4" style={styles.page}>
                <PdfHeader agency={agency} />

                {/* META INFO */}
                <View style={styles.metaContainer}>
                    <View style={styles.addressBlock}>
                        {(client?.full_name || client?.name) ? <Text style={{ fontSize: 9, marginTop: 4 }}>{client?.full_name || client?.name}</Text> : null}
                        {client?.address ? <Text style={{ fontSize: 9 }}>{client.address}</Text> : null}
                        {project.invoice_contact?.name ? <Text style={{ fontSize: 9 }}>{project.invoice_contact.name}</Text> : null}
                        {/* UID des Empfängers — ab 10.000 € brutto Pflichtangabe (§ 11 Abs 1 Z 2 UStG). */}
                        {client?.uid_number ? <Text style={{ fontSize: 9, marginTop: 2 }}>UID: {client.uid_number}</Text> : null}
                    </View>

                    <View style={styles.metaBlock}>
                        {(invoice.sequential_number || invoice.invoice_number) ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Rechnungs-Nr.</Text>
                                <Text style={styles.metaValue}>{invoice.sequential_number || invoice.invoice_number}</Text>
                            </View>
                        ) : null}
                        {invoice.purchase_order_number ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Bestellnummer</Text>
                                <Text style={styles.metaValue}>{invoice.purchase_order_number}</Text>
                            </View>
                        ) : null}
                        {project.job_number ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Projektnummer</Text>
                                <Text style={styles.metaValue}>{project.job_number}</Text>
                            </View>
                        ) : null}
                        {agency?.tax_id ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>UID-Nr.</Text>
                                <Text style={styles.metaValue}>{agency.tax_id}</Text>
                            </View>
                        ) : null}
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Datum</Text>
                            <Text style={styles.metaValue}>{new Date(invoice.document_date || invoice.invoice_date || new Date()).toLocaleDateString('de-DE')}</Text>
                        </View>
                        {invoice.due_date ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Zahlbar bis</Text>
                                <Text style={styles.metaValue}>{parseIsoLocal(invoice.due_date).toLocaleDateString('de-DE')}</Text>
                            </View>
                        ) : null}
                        {(invoice.service_date_from || invoice.service_date_to) ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Leistungszeitraum</Text>
                                <Text style={styles.metaValue}>
                                    {invoice.service_date_from && invoice.service_date_to
                                        ? `${new Date(invoice.service_date_from).toLocaleDateString('de-DE')} – ${new Date(invoice.service_date_to).toLocaleDateString('de-DE')}`
                                        : invoice.service_date_from
                                            ? new Date(invoice.service_date_from).toLocaleDateString('de-DE')
                                            : `bis ${new Date(invoice.service_date_to!).toLocaleDateString('de-DE')}`}
                                </Text>
                            </View>
                        ) : null}
                        {client?.id ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Kundennummer</Text>
                                <Text style={styles.metaValue}>{client.id.slice(0, 8)}</Text>
                            </View>
                        ) : null}

                        {pm && (
                            <>
                                <View style={{ height: 6 }} />
                                <View style={styles.metaRow}>
                                    <Text style={styles.metaLabel}>Ansprechpartner</Text>
                                    <Text style={styles.metaValue}>{pm.name}</Text>
                                </View>
                                {pm.email && (
                                    <View style={styles.metaRow}>
                                        <Text style={styles.metaLabel}>Email</Text>
                                        <Text style={styles.metaValue}>{pm.email}</Text>
                                    </View>
                                )}
                                {pm.phone && (
                                    <View style={styles.metaRow}>
                                        <Text style={styles.metaLabel}>Telefon</Text>
                                        <Text style={styles.metaValue}>{pm.phone}</Text>
                                    </View>
                                )}
                            </>
                        )}
                    </View>
                </View>

                {/* CONTENT */}
                <View style={styles.titleBlock}>
                    <Text style={styles.mainTitle}>Rechnung – {project.title}</Text>
                </View>

                {introR ? <Text style={styles.textBlock}>{introR}</Text> : null}

                {/* TABLE */}
                <View style={styles.table}>
                    <View style={styles.tableHeaderRow}>
                        <Text style={styles.colNum}>Pos.</Text>
                        <Text style={styles.colDesc}>Bezeichnung</Text>
                        <Text style={styles.colQty}>Menge / %</Text>
                        <Text style={styles.colUnit}>Gesamtpreis Pos.</Text>
                        <Text style={styles.colTotal}>Betreffende Summe</Text>
                    </View>
                    {renderItems()}
                </View>

                {/* TOTALS */}
                <View style={styles.totalBlock}>
                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Nettobetrag</Text>
                        <Text style={styles.totalValue}>{fmt(invoice.total_net || 0)}</Text>
                    </View>
                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>zzgl. {taxRateLabel}% USt.</Text>
                        <Text style={styles.totalValue}>{fmt(invoice.total_tax || 0)}</Text>
                    </View>
                    <View style={[styles.totalRow, { borderTopWidth: 1, borderTopColor: '#000', marginTop: 4, paddingTop: 4 }]}>
                        <Text style={styles.totalLabelBold}>Gesamtsumme</Text>
                        <Text style={styles.totalValueBold}>{fmt(invoice.total_gross || 0)}</Text>
                    </View>
                </View>

                {outroR ? <View style={{ marginTop: 20 }}><Text style={styles.textBlock}>{outroR}</Text></View> : null}

                <PdfFooter agency={agency} />
            </Page>
        </Document >
    );
}
