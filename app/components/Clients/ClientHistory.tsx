import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Briefcase, MessageSquare, MoreHorizontal, Receipt } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Client, ClientLog, Employee, Project } from '../../types';
import { ClientInvoice, clientHistory } from '../../utils/clients';
import ConfirmModal from '../Modals/ConfirmModal';
import PopMenu, { PopMenuItem } from '../UI/PopMenu';
import RichTextDisplay from '../UI/RichTextDisplay';
import RichTextEditor from '../UI/RichTextEditor';

const ICON = { log: MessageSquare, project: Briefcase, invoice: Receipt };
const STEP = 15;

function LogForm({ initial, onSave, onCancel }: { initial?: ClientLog; onSave: (title: string, content: string) => Promise<boolean>; onCancel?: () => void }) {
    const { t } = useTranslation();
    const [title, setTitle] = useState(initial?.title ?? '');
    const [content, setContent] = useState(initial?.content ?? '');
    const [open, setOpen] = useState(!!initial);
    const [saving, setSaving] = useState(false);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || saving) return;
        setSaving(true);
        const ok = await onSave(title.trim(), content);
        setSaving(false);
        if (ok && !initial) { setTitle(''); setContent(''); setOpen(false); }
    };
    const cancel = () => { if (onCancel) onCancel(); else { setTitle(''); setContent(''); setOpen(false); } };

    return (
        <form onSubmit={submit} className="space-y-3">
            <input id={initial ? undefined : 'client-note'} autoFocus={!!initial} value={title} onFocus={() => setOpen(true)} onChange={e => setTitle(e.target.value)} placeholder={t('clients.notePlaceholder')} aria-label={t('clients.notePlaceholder')} className="input-field" />
            {open && (
                <>
                    <RichTextEditor value={content} onChange={setContent} placeholder={t('clients.noteDetails')} minHeight={70} compact />
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={cancel} className="btn-ghost">{t('common.cancel')}</button>
                        <button type="submit" disabled={saving || !title.trim()} className="btn-dark h-10">{t('common.save')}</button>
                    </div>
                </>
            )}
        </form>
    );
}

/** Verlauf eines Kunden mit Eingabe für Notizen, Anrufe und Meetings. */
export default function ClientHistory({ client, me, logs, setLogs, projects, invoices }: {
    client: Client;
    me: Employee;
    logs: ClientLog[];
    setLogs: React.Dispatch<React.SetStateAction<ClientLog[]>>;
    projects: Project[];
    invoices: ClientInvoice[];
}) {
    const { t, i18n } = useTranslation();
    const [limit, setLimit] = useState(STEP);
    const [editing, setEditing] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<ClientLog | null>(null);
    const items = useMemo(() => clientHistory(logs, projects, invoices), [logs, projects, invoices]);
    const thisYear = new Date().getFullYear();
    const date = (iso: string) => { const d = new Date(iso); return d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: d.getFullYear() === thisYear ? undefined : 'numeric' }); };

    const add = async (title: string, content: string) => {
        const { data, error } = await supabase.from('client_logs')
            .insert([{ client_id: client.id, author_id: me.id, organization_id: client.organization_id, title, content }])
            .select('*, employees:author_id(id, name, initials)').single();
        if (error) { console.error('[Kunden]', error.message); toast.error(t('clients.noteError')); return false; }
        setLogs(l => [data as ClientLog, ...l]);
        return true;
    };
    const update = async (id: string, title: string, content: string) => {
        const { error } = await supabase.from('client_logs').update({ title, content }).eq('id', id);
        if (error) { console.error('[Kunden]', error.message); toast.error(t('clients.noteError')); return false; }
        setLogs(l => l.map(x => (x.id === id ? { ...x, title, content } : x)));
        setEditing(null);
        return true;
    };
    const remove = async () => {
        const id = deleting!.id;
        setDeleting(null);
        const { error } = await supabase.from('client_logs').delete().eq('id', id);
        if (error) { console.error('[Kunden]', error.message); toast.error(t('clients.noteError')); return; }
        setLogs(l => l.filter(x => x.id !== id));
    };

    return (
        <section>
            <h2 className="ds-title mb-5">{t('clients.history')}</h2>
            <LogForm onSave={add} />
            <ul className="mt-6 space-y-5">
                {items.slice(0, limit).map(item => {
                    const Icon = ICON[item.kind];
                    if (item.kind === 'log' && editing === item.id) {
                        return <li key={item.id}><LogForm initial={item.log} onSave={(a, b) => update(item.id, a, b)} onCancel={() => setEditing(null)} /></li>;
                    }
                    return (
                        <li key={`${item.kind}-${item.id}`} className="group flex items-start gap-3.5">
                            <span className="w-8 h-8 shrink-0 rounded-full bg-subtle text-text-muted flex items-center justify-center"><Icon size={14} /></span>
                            <div className="flex-1 min-w-0 pt-0.5">
                                {item.kind === 'log' && (
                                    <>
                                        <p className="text-[13px] font-medium text-text-primary break-words">{item.log.title}</p>
                                        <RichTextDisplay html={item.log.content} className="mt-1 text-[13px] text-text-secondary break-words" />
                                    </>
                                )}
                                {item.kind === 'project' && <Link href={`/projekte/${item.id}`} className="text-[13px] text-text-primary hover:underline underline-offset-4">{t('clients.projectCreated', { title: item.project.title })}</Link>}
                                {item.kind === 'invoice' && <Link href={`/projekte/${item.invoice.project_id}?tab=rechnung`} className="text-[13px] text-text-primary hover:underline underline-offset-4">{t('clients.invoiceIssued', { number: item.invoice.invoice_number })}</Link>}
                                <p className="mt-0.5 text-[12px] text-text-muted">{[date(item.date), item.kind === 'log' ? item.log.employees?.name : item.kind === 'invoice' ? item.project?.title : item.project.job_number].filter(Boolean).join(' · ')}</p>
                            </div>
                            {item.kind === 'log' && (me.role === 'admin' || item.log.author_id === me.id) && (
                                <PopMenu title={t('project.options')} align="right" width={170} buttonClass="side-icon-btn opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100" button={<MoreHorizontal size={16} />}>
                                    <PopMenuItem onClick={() => setEditing(item.id)}>{t('common.edit')}</PopMenuItem>
                                    <PopMenuItem danger onClick={() => setDeleting(item.log)}>{t('common.delete')}</PopMenuItem>
                                </PopMenu>
                            )}
                        </li>
                    );
                })}
            </ul>
            {items.length > limit && <button type="button" onClick={() => setLimit(l => l + STEP)} className="btn-ghost mt-5 -ml-3">{t('clients.older')}</button>}
            <ConfirmModal isOpen={!!deleting} type="danger" title={t('clients.noteDeleteTitle')} message={t('clients.deleteText', { name: deleting?.title })} confirmText={t('common.delete')} cancelText={t('common.cancel')} onConfirm={remove} onCancel={() => setDeleting(null)} />
        </section>
    );
}
