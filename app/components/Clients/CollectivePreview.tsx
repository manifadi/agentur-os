import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { PDFDownloadLink, PDFViewer } from '@react-pdf/renderer';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';
import { AgencySettings, Client, Project } from '../../types';
import { isoLocal } from '../../utils/date';
import CollectivePDF from '../Contracts/CollectivePDF';

/** Vorschau und Download des Sammeldokuments. */
export default function CollectivePreview({ type, projects, client, agency, onClose }: {
    type: 'invoice' | 'offer'; projects: Project[]; client: Client; agency: AgencySettings | null; onClose: () => void;
}) {
    const { t } = useTranslation();
    const doc = useMemo(() => (
        <CollectivePDF
            docType={type} projects={projects} agency={agency} client={client} docDate={new Date().toISOString()}
            docNumber={`${type === 'invoice' ? 'SR' : 'SA'}-${client.name.substring(0, 3).toUpperCase()}-${isoLocal(new Date()).replace(/-/g, '')}`}
        />
    ), [type, projects, agency, client]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    return createPortal(
        <div className="fixed inset-0 bg-black/40 z-[140] flex items-center justify-center lg:p-6 animate-in fade-in duration-200">
            <div role="dialog" aria-modal="true" aria-label={t(`clients.collective.${type}`)} className="w-full max-w-5xl h-full flex flex-col bg-surface lg:rounded-2xl border border-default shadow-2xl overflow-hidden">
                <div className="flex items-center gap-3 pl-7 pr-4 py-4">
                    <h2 className="ds-title flex-1">{t(`clients.collective.${type}`)}</h2>
                    <PDFDownloadLink document={doc} fileName={`${type === 'invoice' ? 'Sammelrechnung' : 'Sammelangebot'}_${client.name.replace(/\s+/g, '-')}.pdf`} className="btn-dark h-10">
                        <Download size={15} /> {t('clients.download')}
                    </PDFDownloadLink>
                    <button type="button" onClick={onClose} aria-label={t('common.close')} className="side-icon-btn"><X size={17} /></button>
                </div>
                <PDFViewer width="100%" className="flex-1 border-0">{doc}</PDFViewer>
            </div>
        </div>,
        document.body,
    );
}
