import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AlertCircle, ArrowUpRight } from 'lucide-react';
import { PdfFieldIssue } from '../../lib/pdfValidation';

interface PDFValidationModalProps {
    isOpen: boolean;
    docType: 'Rechnung' | 'Angebot';
    issues: PdfFieldIssue[];
    /** "Trotzdem exportieren" — Export trotz fehlender Angaben fortsetzen. */
    onIgnore: () => void;
    /** "Später – Daten ergänzen" — abbrechen, Nutzer pflegt die Daten zuerst. */
    onCancel: () => void;
    /** Abweichender Beschreibungstext (z.B. beim Festschreiben statt Export). */
    intro?: string;
    /** Abweichende Beschriftung der "Trotzdem"-Aktion. */
    ignoreLabel?: string;
}

export default function PDFValidationModal({ isOpen, docType, issues, onIgnore, onCancel, intro, ignoreLabel }: PDFValidationModalProps) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => { setMounted(true); }, []);
    if (!isOpen || !mounted) return null;

    const pflichtCount = issues.filter(i => i.severity === 'pflicht').length;
    const headline = pflichtCount > 0
        ? `${pflichtCount} ${pflichtCount === 1 ? 'Pflichtangabe fehlt' : 'Pflichtangaben fehlen'}`
        : 'Einige Angaben fehlen';

    const overlay = (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[160] flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-surface rounded-2xl shadow-lg max-w-lg w-full p-6 animate-in zoom-in-95 duration-200 border border-border-subtle max-h-[88vh] flex flex-col">
                <div className="flex items-start gap-4 mb-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[var(--color-warning-subtle)] text-[var(--color-warning-text)]">
                        <AlertCircle size={20} />
                    </div>
                    <div className="pt-0.5">
                        <h3 className="ds-title leading-tight mb-1">{headline}</h3>
                        <p className="ds-callout leading-relaxed text-text-secondary">
                            {intro || `Für ein vollständiges ${docType} (österr. Vorgaben) konnten folgende Felder nicht aus den hinterlegten Daten befüllt werden. Du kannst sie ergänzen oder trotzdem exportieren.`}
                        </p>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-2 mb-5">
                    {issues.map((issue, idx) => (
                        <div key={idx} className="bg-subtle border border-default rounded-xl p-3.5">
                            <div className="flex items-center gap-2 mb-1">
                                <span className="text-sm font-bold text-text-primary">{issue.label}</span>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                    issue.severity === 'pflicht'
                                        ? 'bg-[var(--color-warning-subtle)] text-[var(--color-warning-text)]'
                                        : 'bg-[var(--color-info-subtle)] text-[var(--color-info-text)]'
                                }`}>
                                    {issue.severity === 'pflicht' ? 'Pflicht' : 'Empfohlen'}
                                </span>
                            </div>
                            <p className="text-xs text-text-muted leading-relaxed mb-2">{issue.reason}</p>
                            {issue.href ? (
                                <Link
                                    href={issue.href}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline"
                                >
                                    {issue.linkLabel || 'Jetzt eintragen'}
                                    <ArrowUpRight size={13} />
                                </Link>
                            ) : (
                                issue.linkLabel && (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary">
                                        {issue.linkLabel}
                                    </span>
                                )
                            )}
                        </div>
                    ))}
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end shrink-0">
                    <button
                        onClick={onIgnore}
                        className="btn-ghost px-4 py-2 rounded-xl text-[13px]"
                    >
                        {ignoreLabel || 'Trotzdem exportieren'}
                    </button>
                    <button
                        onClick={onCancel}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-[13px] font-semibold text-white transition-all duration-150 active:scale-[0.98] shadow-sm bg-accent hover:brightness-110"
                    >
                        Später – Daten zuerst ergänzen
                    </button>
                </div>
            </div>
        </div>
    );

    return createPortal(overlay, document.body);
}
