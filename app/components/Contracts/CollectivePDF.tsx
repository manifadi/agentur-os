import React from 'react';
import { Page, Text, View, Document, StyleSheet, Image } from '@react-pdf/renderer';
import { Project, AgencySettings, Client } from '../../types';

/**
 * Sammelrechnung / Sammelangebot — ein PDF, das mehrere Projekte EINES Kunden
 * bündelt, dabei aber projekt-technisch getrennt rendert: pro Projekt ein
 * eigener Abschnitt (Titel + Positionstabelle + Zwischensumme), am Ende eine
 * Gesamtsumme über alle Projekte.
 *
 * Styles & Aufbau bewusst identisch zu InvoicePDF/ContractPDF (gleicher Briefkopf,
 * gleiche Fußzeile), damit das Sammeldokument optisch konsistent ist.
 */

const styles = StyleSheet.create({
    page: { paddingTop: 120, paddingBottom: 100, paddingHorizontal: 50, fontFamily: 'Helvetica', fontSize: 9, color: '#111827', lineHeight: 1.4 },
    headerFixed: { position: 'absolute', top: 20, left: 50, right: 50, height: 80 },
    headerLogo: { width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'left' },

    metaContainer: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30, alignItems: 'flex-start' },
    addressBlock: { width: '45%', paddingTop: 10 },
    metaBlock: { width: '50%', alignItems: 'flex-end' },
    metaRow: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 2 },
    metaLabel: { width: 80, textAlign: 'right', color: '#6B7280', fontSize: 8, marginRight: 10 },
    metaValue: { width: 140, textAlign: 'right', fontSize: 8, fontWeight: 'bold' },

    titleBlock: { marginBottom: 18, borderBottomWidth: 1, borderBottomColor: '#E5E7EB', paddingBottom: 8 },
    mainTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 4 },
    subTitle: { fontSize: 9, color: '#4B5563' },

    textBlock: { marginBottom: 15, textAlign: 'justify', fontSize: 8.5, lineHeight: 1.5 },

    // Projekt-Abschnitt
    projectHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline',
        marginTop: 14, marginBottom: 4,
        backgroundColor: '#F3F4F6', paddingVertical: 5, paddingHorizontal: 6, borderRadius: 2,
    },
    projectTitle: { fontSize: 10, fontWeight: 'bold', color: '#111827' },
    projectMeta: { fontSize: 8, color: '#6B7280' },

    table: { width: '100%', marginBottom: 4, borderTopWidth: 1, borderTopColor: '#E5E7EB' },
    tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#E5E7EB', backgroundColor: '#F9FAFB', paddingVertical: 5, paddingHorizontal: 4, alignItems: 'center' },
    tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F3F4F6', paddingVertical: 5, paddingHorizontal: 4, alignItems: 'flex-start' },
    colNum: { width: '8%', fontSize: 8, color: '#6B7280' },
    colDesc: { width: '47%', fontSize: 8 },
    colQty: { width: '15%', textAlign: 'right', fontSize: 8 },
    colUnit: { width: '15%', textAlign: 'right', fontSize: 8 },
    colTotal: { width: '15%', textAlign: 'right', fontSize: 8 },

    subtotalRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 3, marginBottom: 2, paddingRight: 4 },
    subtotalLabel: { fontSize: 8, color: '#4B5563', marginRight: 12 },
    subtotalValue: { fontSize: 8, fontWeight: 'bold' },

    grandTotalBlock: { marginTop: 16, alignSelf: 'flex-end', width: '45%', borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 8 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3, paddingVertical: 1 },
    totalLabel: { fontSize: 8.5 },
    totalValue: { fontSize: 8.5, textAlign: 'right' },
    totalLabelBold: { fontSize: 10, fontWeight: 'bold' },
    totalValueBold: { fontSize: 10, fontWeight: 'bold', textAlign: 'right' },

    footerFixed: { position: 'absolute', bottom: 25, left: 50, right: 50, borderTopWidth: 0.5, borderTopColor: '#E5E7EB', paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between' },
    footerCol: { width: '32%' },
    footerLine: { fontSize: 6, color: '#6B7280', marginBottom: 1 },
    redLine: { width: 15, height: 1.5, backgroundColor: '#E11D48', marginBottom: 4 },
});

interface CollectivePDFProps {
    docType: 'invoice' | 'offer';
    projects: Project[];           // jeweils mit sections/positions geladen
    agency: AgencySettings | null;
    client: Client | null;
    docNumber: string;
    docDate: string;               // ISO
    intro?: string;
    outro?: string;
}

const getRate = (p: any) => p.hourly_rate ?? p.unit_price ?? 0;
const getAmount = (p: any) => p.hours_sold ?? p.quantity ?? 0;

function projectNet(proj: Project): number {
    if (proj.sections && proj.sections.length > 0) {
        return proj.sections.reduce((acc, s) => acc + (s.positions?.reduce((sum, p) => sum + getRate(p) * getAmount(p), 0) || 0), 0);
    }
    return proj.positions?.reduce((sum, p) => sum + getRate(p) * getAmount(p), 0) || 0;
}

export default function CollectivePDF({ docType, projects, agency, client, docNumber, docDate, intro, outro }: CollectivePDFProps) {
    const fmt = (n: number) => (n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EUR';
    const isInvoice = docType === 'invoice';

    const grandNet = projects.reduce((sum, p) => sum + projectNet(p), 0);
    const tax = grandNet * 0.20;
    const grandGross = grandNet + tax;

    const renderProjectItems = (proj: Project) => {
        const hasSections = !!(proj.sections && proj.sections.length > 0);
        return (
            <View style={styles.table}>
                <View style={styles.tableHeaderRow}>
                    <Text style={styles.colNum}>Pos.</Text>
                    <Text style={styles.colDesc}>Bezeichnung</Text>
                    <Text style={styles.colQty}>Menge</Text>
                    <Text style={styles.colUnit}>Einzel</Text>
                    <Text style={styles.colTotal}>Gesamt</Text>
                </View>

                {hasSections ? proj.sections!.map((sec, i) => (
                    <View key={sec.id} wrap={false}>
                        <View style={[styles.tableRow, { backgroundColor: '#FAFAFA', borderBottomWidth: 0, paddingVertical: 3 }]}>
                            <Text style={[styles.colNum, { fontWeight: 'bold' }]}>{i + 1}.0</Text>
                            <Text style={[styles.colDesc, { fontWeight: 'bold' }]}>{sec.title}</Text>
                            <Text style={styles.colQty}></Text>
                            <Text style={styles.colUnit}></Text>
                            <Text style={styles.colTotal}></Text>
                        </View>
                        {sec.positions?.map((pos, j) => (
                            <View key={pos.id} style={styles.tableRow}>
                                <Text style={styles.colNum}>{i + 1}.{j + 1}</Text>
                                <View style={styles.colDesc}>
                                    <Text style={{ fontWeight: 'bold', marginBottom: 2 }}>{pos.title}</Text>
                                    {pos.description ? <Text style={{ fontSize: 7, color: '#4B5563' }}>{pos.description}</Text> : null}
                                </View>
                                <Text style={styles.colQty}>{getAmount(pos)} {pos.unit || 'Std.'}</Text>
                                <Text style={styles.colUnit}>{fmt(getRate(pos)).replace(' EUR', '')}</Text>
                                <Text style={styles.colTotal}>{fmt(getRate(pos) * getAmount(pos)).replace(' EUR', '')}</Text>
                            </View>
                        ))}
                    </View>
                )) : (
                    proj.positions?.map((pos, i) => (
                        <View key={pos.id} style={styles.tableRow} wrap={false}>
                            <Text style={styles.colNum}>{i + 1}.0</Text>
                            <View style={styles.colDesc}>
                                <Text style={{ fontWeight: 'bold', marginBottom: 2 }}>{pos.title}</Text>
                                {pos.description ? <Text style={{ fontSize: 7, color: '#4B5563' }}>{pos.description}</Text> : null}
                            </View>
                            <Text style={styles.colQty}>{getAmount(pos)} {pos.unit || 'Std.'}</Text>
                            <Text style={styles.colUnit}>{fmt(getRate(pos)).replace(' EUR', '')}</Text>
                            <Text style={styles.colTotal}>{fmt(getRate(pos) * getAmount(pos)).replace(' EUR', '')}</Text>
                        </View>
                    ))
                )}
            </View>
        );
    };

    return (
        <Document>
            <Page size="A4" style={styles.page}>
                {/* FIXED HEADER */}
                <View style={styles.headerFixed} fixed>
                    {agency?.document_header_url ? (
                        <Image src={agency.document_header_url} style={styles.headerLogo} />
                    ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', height: '100%' }}>
                            {agency?.logo_url && <Image src={agency.logo_url} style={{ width: 150, height: 50, objectFit: 'contain' }} />}
                            {!agency?.logo_url && agency?.company_name && <Text style={{ fontSize: 20, fontWeight: 'bold' }}>{agency.company_name}</Text>}
                        </View>
                    )}
                </View>

                {/* META */}
                <View style={styles.metaContainer}>
                    <View style={styles.addressBlock}>
                        {(client?.full_name || client?.name) ? <Text style={{ fontSize: 9, marginTop: 4 }}>{client?.full_name || client?.name}</Text> : null}
                        {client?.address ? <Text style={{ fontSize: 9 }}>{client.address}</Text> : null}
                    </View>
                    <View style={styles.metaBlock}>
                        {docNumber ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>{isInvoice ? 'Rechnungs-Nr.' : 'Angebots-Nr.'}</Text>
                                <Text style={styles.metaValue}>{docNumber}</Text>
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
                            <Text style={styles.metaValue}>{new Date(docDate || new Date()).toLocaleDateString('de-DE')}</Text>
                        </View>
                        {client?.id ? (
                            <View style={styles.metaRow}>
                                <Text style={styles.metaLabel}>Kundennummer</Text>
                                <Text style={styles.metaValue}>{client.id.slice(0, 8)}</Text>
                            </View>
                        ) : null}
                        <View style={styles.metaRow}>
                            <Text style={styles.metaLabel}>Projekte</Text>
                            <Text style={styles.metaValue}>{projects.length}</Text>
                        </View>
                    </View>
                </View>

                {/* TITLE */}
                <View style={styles.titleBlock}>
                    <Text style={styles.mainTitle}>{isInvoice ? 'Sammelrechnung' : 'Sammelangebot'}</Text>
                    <Text style={styles.subTitle}>{projects.length} {projects.length === 1 ? 'Projekt' : 'Projekte'} · {client?.full_name || client?.name}</Text>
                </View>

                {intro ? <Text style={styles.textBlock}>{intro}</Text> : null}

                {/* PRO PROJEKT EIN ABSCHNITT */}
                {projects.map((proj) => {
                    const net = projectNet(proj);
                    return (
                        <View key={proj.id} wrap={false}>
                            <View style={styles.projectHeader}>
                                <Text style={styles.projectTitle}>{proj.title}</Text>
                                <Text style={styles.projectMeta}>Job-Nr. {proj.job_number}</Text>
                            </View>
                            {renderProjectItems(proj)}
                            <View style={styles.subtotalRow}>
                                <Text style={styles.subtotalLabel}>Zwischensumme (netto)</Text>
                                <Text style={styles.subtotalValue}>{fmt(net)}</Text>
                            </View>
                        </View>
                    );
                })}

                {/* GESAMTSUMME */}
                <View style={styles.grandTotalBlock}>
                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Nettobetrag (gesamt)</Text>
                        <Text style={styles.totalValue}>{fmt(grandNet)}</Text>
                    </View>
                    <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>zzgl. 20% USt.</Text>
                        <Text style={styles.totalValue}>{fmt(tax)}</Text>
                    </View>
                    <View style={[styles.totalRow, { borderTopWidth: 1, borderTopColor: '#000', marginTop: 4, paddingTop: 4 }]}>
                        <Text style={styles.totalLabelBold}>Gesamtsumme</Text>
                        <Text style={styles.totalValueBold}>{fmt(grandGross)}</Text>
                    </View>
                </View>

                {outro ? <View style={{ marginTop: 18 }}><Text style={styles.textBlock}>{outro}</Text></View> : null}

                {/* FIXED FOOTER */}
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
                        {agency?.footer_text ? <View style={{ marginTop: 2 }}><Text style={styles.footerLine}>{agency.footer_text}</Text></View> : null}
                    </View>
                    <View style={[styles.footerCol, { alignItems: 'flex-end' }]}>
                        {agency?.tax_id ? <Text style={styles.footerLine}>UID: {agency.tax_id}</Text> : null}
                        {agency?.commercial_register ? <Text style={styles.footerLine}>FN: {agency.commercial_register}</Text> : null}
                        {agency?.bank_name ? <Text style={styles.footerLine}>Bank: {agency.bank_name}</Text> : null}
                        {agency?.iban ? <Text style={styles.footerLine}>IBAN: {agency.iban}</Text> : null}
                        {agency?.bic ? <Text style={styles.footerLine}>BIC: {agency.bic}</Text> : null}
                    </View>
                </View>
            </Page>
        </Document>
    );
}
