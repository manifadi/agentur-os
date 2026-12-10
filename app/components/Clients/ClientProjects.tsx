import React, { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Files, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PdfFieldIssue, validateCollectivePdf } from '../../lib/pdfValidation';
import { supabase } from '../../supabaseClient';
import { Client, Project } from '../../types';
import { CLOSED_STATUS, getDeadlineColorClass, getStatusStyle } from '../../utils';
import { parseIsoLocal } from '../../utils/date';
import PDFValidationModal from '../Modals/PDFValidationModal';
import Checkbox from '../UI/Checkbox';

const CollectivePreview = dynamic(() => import('./CollectivePreview'), { ssr: false });
export type CollectiveDoc = 'invoice' | 'offer';

/** Projekte eines Kunden, wahlweise mit Auswahl für ein Sammeldokument. */
export default function ClientProjects({ client, projects, collective }: { client: Client; projects: Project[]; collective: CollectiveDoc | null }) {
    const { t, i18n } = useTranslation();
    const { agencySettings } = useApp();
    const [choosing, setChoosing] = useState(!!collective);
    const [selected, setSelected] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [building, setBuilding] = useState(false);
    const [doc, setDoc] = useState<{ type: CollectiveDoc; projects: Project[]; issues: PdfFieldIssue[] } | null>(null);

    const closed = (p: Project) => CLOSED_STATUS.includes(p.status);
    const q = choosing ? query.trim().toLowerCase() : '';
    const rows = projects.filter(p => !q || `${p.title} ${p.job_number}`.toLowerCase().includes(q))
        .sort((a, b) => Number(closed(a)) - Number(closed(b)));
    const stop = () => { setChoosing(false); setSelected([]); setQuery(''); };

    const build = async (type: CollectiveDoc) => {
        setBuilding(true);
        const [sections, positions] = await Promise.all([
            supabase.from('project_sections').select('*, positions:project_positions(*)').in('project_id', selected).order('order_index', { ascending: true }),
            supabase.from('project_positions').select('*').in('project_id', selected).order('order_index', { ascending: true }),
        ]);
        setBuilding(false);
        if (sections.error || positions.error) { toast.error(t('clients.collectiveError')); return; }
        setDoc({
            type,
            issues: validateCollectivePdf({ docType: type, agency: agencySettings, client }),
            projects: projects.filter(p => selected.includes(p.id)).map(p => ({
                ...p,
                sections: sections.data.filter((s: any) => s.project_id === p.id),
                positions: positions.data.filter((x: any) => x.project_id === p.id),
            }) as Project),
        });
    };

    const cells = (p: Project) => (
        <>
            <span className="flex-1 min-w-0">
                <span className="block truncate text-[13px] font-medium text-text-primary">{p.title}</span>
                <span className="block truncate text-[12px] text-text-muted">{p.job_number}</span>
            </span>
            {p.deadline && !closed(p) && <span className={`hidden sm:block text-[12px] tabular-nums whitespace-nowrap ${getDeadlineColorClass(p.deadline)}`}>{parseIsoLocal(p.deadline).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}</span>}
            <span className={`inline-flex items-center h-6 px-2.5 rounded-full text-[12px] whitespace-nowrap ${getStatusStyle(p.status)}`}>{t(`projects.status.${p.status}`)}</span>
        </>
    );
    const ROW = 'w-full flex items-center gap-4 px-3 -mx-3 min-h-[60px] py-2 rounded-xl text-left transition-colors hover:bg-hover';

    return (
        <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                {choosing ? (
                    <label className="relative">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('clients.projectSearch')} aria-label={t('clients.projectSearch')} className="input-field h-10 !pl-9 w-60" />
                    </label>
                ) : <h2 className="ds-title">{t('projects.title')}</h2>}
                {choosing ? (
                    <div className="flex gap-2">
                        <button type="button" onClick={stop} className="btn-ghost">{t('common.cancel')}</button>
                        {(['offer', 'invoice'] as const).map(type => (
                            <button key={type} type="button" disabled={!selected.length || building} onClick={() => build(type)} className={type === (collective ?? 'invoice') ? 'btn-dark h-10' : 'btn-secondary'}>{t(`clients.collective.${type}`)}</button>
                        ))}
                    </div>
                ) : projects.length > 1 && <button type="button" onClick={() => setChoosing(true)} className="btn-ghost -mr-3"><Files size={15} /> {t('clients.collectiveStart')}</button>}
            </div>
            {choosing && <p className="mb-3 text-[13px] text-text-muted">{selected.length ? t('clients.selected', { count: selected.length }) : t('clients.collectiveHint')}</p>}
            {rows.length === 0 && <p className="text-[13px] text-text-muted">{t('projects.empty')}</p>}
            <div className="mx-3">
                {rows.map(p => choosing ? (
                    <button key={p.id} type="button" role="checkbox" aria-checked={selected.includes(p.id)} onClick={() => setSelected(s => (s.includes(p.id) ? s.filter(x => x !== p.id) : [...s, p.id]))} className={ROW}>
                        <Checkbox checked={selected.includes(p.id)} size={18} />{cells(p)}
                    </button>
                ) : <Link key={p.id} href={`/projekte/${p.id}`} className={ROW}>{cells(p)}</Link>)}
            </div>

            {doc && (doc.issues.length > 0
                ? <PDFValidationModal isOpen docType={doc.type === 'invoice' ? 'Rechnung' : 'Angebot'} issues={doc.issues} onIgnore={() => setDoc({ ...doc, issues: [] })} onCancel={() => setDoc(null)} />
                : <CollectivePreview type={doc.type} projects={doc.projects} client={client} agency={agencySettings} onClose={() => setDoc(null)} />)}
        </section>
    );
}
