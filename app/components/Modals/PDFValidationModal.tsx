import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { PdfFieldIssue } from '../../lib/pdfValidation';
import Dialog from '../UI/Dialog';

interface PDFValidationModalProps {
    isOpen: boolean;
    docType: 'Rechnung' | 'Angebot';
    issues: PdfFieldIssue[];
    /** Trotz fehlender Angaben fortfahren. */
    onIgnore: () => void;
    /** Abbrechen, um die Daten zuerst zu ergänzen. */
    onCancel: () => void;
    intro?: string;
    ignoreLabel?: string;
}

export default function PDFValidationModal({ isOpen, docType, issues, onIgnore, onCancel, intro, ignoreLabel }: PDFValidationModalProps) {
    const { t } = useTranslation();
    if (!isOpen) return null;
    const required = issues.filter(i => i.severity === 'pflicht').length;

    return (
        <Dialog
            title={required ? t('docs.missingRequired', { count: required }) : t('docs.missingSome')} onClose={onCancel} width={520}
            footer={<>
                <button type="button" onClick={onIgnore} className="btn-ghost px-4">{ignoreLabel || t('docs.continueAnyway')}</button>
                <button type="button" onClick={onCancel} className="btn-dark">{t('docs.completeFirst')}</button>
            </>}
        >
            <p className="ds-callout mb-3">{intro || t(docType === 'Rechnung' ? 'docs.missingInvoice' : 'docs.missingOffer')}</p>
            {issues.map((issue, idx) => (
                <div key={idx} className="py-3.5 border-t border-subtle">
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-[14px] font-semibold text-text-primary">{issue.label}</span>
                        {issue.severity === 'pflicht' && <span className="badge badge-warning">{t('docs.required')}</span>}
                    </div>
                    <p className="mt-0.5 text-[12px] text-text-muted">{issue.reason}</p>
                    {issue.href
                        ? <Link href={issue.href} className="inline-block mt-1.5 text-[13px] font-semibold text-text-primary hover:underline">{issue.linkLabel || t('docs.fillIn')}</Link>
                        : issue.linkLabel && <p className="mt-1.5 text-[13px] text-text-secondary">{issue.linkLabel}</p>}
                </div>
            ))}
        </Dialog>
    );
}
