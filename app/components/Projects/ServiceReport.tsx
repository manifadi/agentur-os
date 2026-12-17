import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Printer } from 'lucide-react';
import { ProjectEntry } from '../../utils/projectFinance';
import { parseIsoLocal } from '../../utils/date';
import Dialog, { Field } from '../UI/Dialog';

export default function ServiceReport({ entries, title, onClose }: {
    entries: ProjectEntry[]; title: string; onClose: () => void;
}) {
    const { t, i18n } = useTranslation();
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [people, setPeople] = useState(false);
    const [notes, setNotes] = useState(false);
    const rows = useMemo(() => entries.filter(e => (!from || e.date.slice(0, 10) >= from)
        && (!to || e.date.slice(0, 10) <= to)).sort((a, b) => a.date.localeCompare(b.date)), [entries, from, to]);
    const date = (d: string) => parseIsoLocal(d).toLocaleDateString(i18n.language);
    const hours = (n: number) => n.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const report = rows.length > 0 && (
        <article className="service-sheet">
            <h1 className="ds-title">{t('workflows.report')}</h1>
            <p className="my-2 font-semibold">{title}</p>
            <p>{date(from || rows[0].date)} – {date(to || rows[rows.length - 1].date)}</p>
            <table className="w-full text-left mt-4">
                <thead><tr>
                    <th>{t('project.date')}</th><th>{t('project.service')}</th>
                    {people && <th>{t('resources.person')}</th>}
                    <th className="text-right">{t('project.hours')}</th>
                </tr></thead>
                <tbody>
                    {rows.map(e => <tr key={e.id}>
                        <td>{date(e.date)}</td>
                        <td>{e.agency_positions?.title || t('project.noService')}
                            {notes && e.description && <div className="whitespace-pre-line">{e.description}</div>}
                        </td>
                        {people && <td>{e.employees?.name || '–'}</td>}
                        <td className="text-right">{hours(Number(e.hours))}</td>
                    </tr>)}
                    <tr className="font-bold"><td colSpan={people ? 3 : 2}>{t('invoices.sum')}</td>
                        <td className="text-right">{hours(rows.reduce((sum, e) => sum + Number(e.hours), 0))}</td></tr>
                </tbody>
            </table>
        </article>
    );
    return <>
        <Dialog title={t('workflows.report')} width={780} onClose={onClose} className="space-y-4"
            footer={<><button type="button" className="btn-ghost" onClick={onClose}>{t('common.close')}</button>
                <button type="button" className="btn-dark" disabled={!rows.length} onClick={() => window.print()}>
                    <Printer size={16} />{t('workflows.print')}
                </button></>}>
            <div className="flex flex-wrap gap-3">
                <Field label={t('workflows.from')}><input className="input-field" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></Field>
                <Field label={t('workflows.to')}><input className="input-field" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></Field>
            </div>
            <div className="flex flex-wrap gap-5 text-[13px]">
                <label><input type="checkbox" checked={people} onChange={e => setPeople(e.target.checked)} /> {t('resources.person')}</label>
                <label><input type="checkbox" checked={notes} onChange={e => setNotes(e.target.checked)} /> {t('project.description')}</label>
            </div>
            <div className="card overflow-auto p-4">{report || t('project.noEntries')}</div>
        </Dialog>
        {createPortal(<div className="service-print">{report}</div>, document.body)}
    </>;
}
