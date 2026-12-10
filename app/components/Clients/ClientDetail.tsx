'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft, FileText, Mail, MoreHorizontal, Phone, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePageTitle } from '../../hooks/usePageTitle';
import { supabase } from '../../supabaseClient';
import { Client, ClientContact, ClientLog, Employee, Project, TimeEntry } from '../../types';
import { ClientFile, ClientInvoice, cityOf, hoursByPerson, revenueNet, webUrl } from '../../utils/clients';
import { parseIsoLocal } from '../../utils/date';
import { fetchAll } from '../../utils/fetchAll';
import ClientModal from '../Modals/ClientModal';
import ConfirmModal from '../Modals/ConfirmModal';
import ClientLogo from '../UI/ClientLogo';
import PopMenu, { PopMenuItem } from '../UI/PopMenu';
import RichTextDisplay from '../UI/RichTextDisplay';
import RichTextEditor from '../UI/RichTextEditor';
import UserAvatar from '../UI/UserAvatar';
import ClientHistory from './ClientHistory';
import ClientPeople from './ClientPeople';
import ClientProjects, { CollectiveDoc } from './ClientProjects';

const TABS = ['overview', 'people', 'projects', 'invoices', 'files'] as const;
type Tab = typeof TABS[number];

const INVOICE_STYLE: Record<string, string> = {
    draft: 'bg-hover text-text-secondary', final: 'bg-info-subtle text-info-text', sent: 'bg-success-subtle text-success-text', canceled: 'bg-danger-subtle text-danger-text',
};

export default function ClientDetail({ client, me }: { client: Client; me: Employee }) {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const params = useSearchParams();
    const { clients, setClients, employees } = useApp();
    usePageTitle(client.name);
    const isAdmin = me.role === 'admin';

    const collectiveParam = params.get('collective');
    const collective: CollectiveDoc | null = collectiveParam === 'invoice' || collectiveParam === 'offer' ? collectiveParam : null;
    const [tab, setTab] = useState<Tab>(collective ? 'projects' : 'overview');
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [contacts, setContacts] = useState<ClientContact[]>([]);
    const [logs, setLogs] = useState<ClientLog[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [invoices, setInvoices] = useState<ClientInvoice[]>([]);
    const [entries, setEntries] = useState<Pick<TimeEntry, 'employee_id' | 'hours'>[]>([]);
    const [editing, setEditing] = useState(false);
    const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
    const [about, setAbout] = useState<string | null>(null);   // null = wird nicht bearbeitet

    const load = useCallback(async () => {
        setState('loading');
        try {
            const [c, l, p, i, e] = await Promise.all([
                supabase.from('client_contacts').select('*').eq('client_id', client.id).order('name'),
                supabase.from('client_logs').select('*, employees:author_id(id, name, initials)').eq('client_id', client.id).order('created_at', { ascending: false }),
                supabase.from('projects').select('*, clients(*), project_links(*)').eq('client_id', client.id).order('created_at', { ascending: false }),
                fetchAll<ClientInvoice>('project_invoices', 'id, project_id, invoice_number, invoice_date, total_net, total_gross, status, created_at, projects!inner(client_id)', 'projects.client_id', client.id),
                fetchAll<any>('time_entries', 'id, employee_id, hours, projects!inner(client_id)', 'projects.client_id', client.id),
            ]);
            const failed = c.error || l.error || p.error;
            if (failed) throw failed;
            setContacts(c.data as ClientContact[]);
            setLogs(l.data as ClientLog[]);
            setProjects(p.data as Project[]);
            setInvoices(i.sort((a, b) => b.invoice_date.localeCompare(a.invoice_date)));
            setEntries(e);
            setState('ready');
        } catch (err: any) {
            console.error('[Kunden]', err?.message ?? err);
            setState('error');
        }
    }, [client.id]);
    useEffect(() => { load(); }, [load]);

    const files = useMemo<ClientFile[]>(() => projects
        .flatMap(project => (project.project_links ?? []).map(link => ({ ...link, project })))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)), [projects]);
    const team = useMemo(() => hoursByPerson(entries), [entries]);

    const save = async (patch: Partial<Client>) => {
        const { data, error } = await supabase.from('clients').update(patch).eq('id', client.id).select().single();
        if (error) throw error;
        setClients(clients.map(c => (c.id === client.id ? (data as Client) : c)));
    };
    const saveAbout = async () => {
        try { await save({ description: about! }); setAbout(null); }
        catch (err) { console.error('[Kunden]', err); toast.error(t('clients.saveError')); }
    };
    const remove = async () => {
        setDeleteStep(0);
        const { error } = await supabase.from('clients').delete().eq('id', client.id);
        if (error) { console.error('[Kunden]', error.message); toast.error(t('clients.deleteError')); return; }
        setClients(clients.filter(c => c.id !== client.id));
        router.replace('/clients');
    };
    const note = () => { setTab('overview'); setTimeout(() => document.getElementById('client-note')?.focus()); };

    const site = webUrl(client.website);
    const number = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
    const money = (n: number) => Number(n).toLocaleString(i18n.language, { style: 'currency', currency: 'EUR' });
    const count: Partial<Record<Tab, number>> = { people: contacts.length, projects: projects.length, invoices: invoices.length, files: files.length };
    const meta = [cityOf(client.address), client.full_name !== client.name && client.full_name].filter(Boolean).join(' · ');

    const facts: [string, React.ReactNode][] = ([
        ['full_name', client.full_name],
        ['address', client.address && <span className="whitespace-pre-line">{client.address}</span>],
        ['uid_number', client.uid_number],
        ['general_email', client.general_email && <a href={`mailto:${client.general_email}`} className="hover:underline underline-offset-4">{client.general_email}</a>],
        ['general_phone', client.general_phone && <a href={`tel:${client.general_phone.replace(/\s/g, '')}`} className="hover:underline underline-offset-4">{client.general_phone}</a>],
    ] as [string, React.ReactNode][]).filter(([, v]) => v);

    return (
        <article className="card p-7 lg:p-9 min-h-[480px]">
            <Link href="/clients" className="lg:hidden inline-flex items-center gap-2 mb-6 text-[13px] text-text-muted"><ArrowLeft size={15} /> {t('clients.title')}</Link>
            <header className="flex flex-wrap items-center gap-4">
                <ClientLogo src={client.logo_url} name={client.name} size={52} rounded="rounded-2xl" />
                <div className="flex-1 min-w-[180px]">
                    <h1 className="text-[20px] font-semibold leading-tight text-text-primary break-words">{client.name}</h1>
                    <p className="mt-1 text-[13px] text-text-muted truncate">{meta}{meta && site && ' · '}{site && <a href={site} target="_blank" rel="noopener noreferrer" className="hover:underline underline-offset-4">{client.website!.replace(/^https?:\/\/(www\.)?|\/$/gi, '')}</a>}</p>
                </div>
                <div className="flex items-center gap-1">
                    {client.general_email && <a href={`mailto:${client.general_email}`} title={client.general_email} aria-label={client.general_email} className="side-icon-btn"><Mail size={16} /></a>}
                    {client.general_phone && <a href={`tel:${client.general_phone.replace(/\s/g, '')}`} title={client.general_phone} aria-label={client.general_phone} className="side-icon-btn"><Phone size={16} /></a>}
                    {isAdmin && (
                        <PopMenu title={t('project.options')} align="right" width={190} buttonClass="side-icon-btn" button={<MoreHorizontal size={17} />}>
                            <PopMenuItem onClick={() => setEditing(true)}>{t('common.edit')}</PopMenuItem>
                            <PopMenuItem danger onClick={() => setDeleteStep(1)}>{t('common.delete')}</PopMenuItem>
                        </PopMenu>
                    )}
                    <button type="button" onClick={note} className="btn-dark h-10 ml-2"><Plus size={15} /> {t('clients.activity')}</button>
                </div>
            </header>

            <nav className="flex gap-7 mt-7 mb-8 overflow-x-auto" style={{ borderBottom: '1px solid var(--border-default)' }} role="tablist">
                {TABS.map(k => (
                    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`tab-line ${tab === k ? 'active' : ''}`}>
                        {t(`clients.tab.${k}`)}{!!count[k] && <span className="text-[12px] text-text-muted tabular-nums">{count[k]}</span>}
                    </button>
                ))}
            </nav>

            {state === 'loading' && <p className="text-[13px] text-text-muted">{t('common.loading')}</p>}
            {state === 'error' && (
                <div className="empty-state">
                    <div className="empty-state-title">{t('clients.loadError')}</div>
                    <button type="button" onClick={load} className="btn-secondary mt-4">{t('clients.retry')}</button>
                </div>
            )}

            {state === 'ready' && tab === 'overview' && (
                <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-x-12 gap-y-10">
                    <div className="space-y-10 min-w-0">
                        <ClientPeople compact client={client} me={me} contacts={contacts} setContacts={setContacts} />
                        {facts.length > 0 && (
                            <section>
                                <h2 className="ds-title mb-4">{t('clients.facts')}</h2>
                                <dl className="space-y-3.5">
                                    {facts.map(([k, v]) => <div key={k}><dt className="text-[12px] text-text-muted">{t(`clients.field.${k}`)}</dt><dd className="mt-0.5 text-[13px] text-text-primary break-words">{v}</dd></div>)}
                                </dl>
                            </section>
                        )}
                        {(client.description || isAdmin) && (
                            <section>
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <h2 className="ds-title">{t('clients.about')}</h2>
                                    {isAdmin && about === null && <button type="button" onClick={() => setAbout(client.description ?? '')} className="text-[13px] text-text-muted hover:text-text-primary">{t(client.description ? 'common.edit' : 'common.add')}</button>}
                                </div>
                                {about === null ? <RichTextDisplay html={client.description} className="text-[13px] leading-relaxed text-text-secondary break-words" /> : (
                                    <>
                                        <RichTextEditor value={about} onChange={setAbout} minHeight={120} compact autoFocus />
                                        <div className="flex justify-end gap-2 mt-3">
                                            <button type="button" onClick={() => setAbout(null)} className="btn-ghost">{t('common.cancel')}</button>
                                            <button type="button" onClick={saveAbout} className="btn-dark h-10">{t('common.save')}</button>
                                        </div>
                                    </>
                                )}
                            </section>
                        )}
                    </div>
                    <ClientHistory client={client} me={me} logs={logs} setLogs={setLogs} projects={projects} invoices={invoices} />
                </div>
            )}

            {state === 'ready' && tab === 'people' && (
                <div className="space-y-10">
                    <ClientPeople client={client} me={me} contacts={contacts} setContacts={setContacts} />
                    {team.length > 0 && (
                        <section>
                            <h2 className="ds-title mb-4">{t('clients.team')}</h2>
                            <ul className="divide-y divide-[var(--border-default)]">
                                {team.map(({ id, hours }) => {
                                    const e = employees.find(x => x.id === id);
                                    return <li key={id} className="flex items-center gap-3 py-3.5 text-[13px] text-text-primary"><UserAvatar src={e?.avatar_url} name={e?.name ?? '?'} initials={e?.initials} size="sm" /><span className="flex-1 truncate">{e?.name ?? t('clients.former')}</span><span className="tabular-nums">{number(hours)} h</span></li>;
                                })}
                            </ul>
                        </section>
                    )}
                </div>
            )}

            {state === 'ready' && tab === 'projects' && <ClientProjects client={client} projects={projects} collective={collective} />}

            {state === 'ready' && tab === 'invoices' && (
                <section>
                    {invoices.length === 0 ? <p className="text-[13px] text-text-muted">{t('clients.noInvoices')}</p> : <p className="mb-4 text-[13px] text-text-muted">{t('clients.revenue')} <span className="font-semibold text-text-primary tabular-nums">{money(revenueNet(invoices))}</span></p>}
                    <div className="mx-3">
                        {invoices.map(i => (
                            <Link key={i.id} href={`/projekte/${i.project_id}?tab=rechnung`} className="flex items-center gap-4 px-3 -mx-3 min-h-[60px] py-2 rounded-xl hover:bg-hover transition-colors">
                                <span className="flex-1 min-w-0">
                                    <span className="block truncate text-[13px] font-medium text-text-primary">{i.invoice_number || t('clients.invoice.draft')}</span>
                                    <span className="block truncate text-[12px] text-text-muted">{projects.find(p => p.id === i.project_id)?.title}</span>
                                </span>
                                <span className="hidden sm:block text-[12px] text-text-muted tabular-nums">{parseIsoLocal(i.invoice_date).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}</span>
                                <span className={`inline-flex items-center h-6 px-2.5 rounded-full text-[12px] whitespace-nowrap ${INVOICE_STYLE[i.status]}`}>{t(`clients.invoice.${i.status}`)}</span>
                                <span className="w-28 text-right text-[13px] text-text-primary tabular-nums">{money(i.total_net)}</span>
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            {state === 'ready' && tab === 'files' && (
                <section>
                    {files.length === 0 && <p className="text-[13px] text-text-muted">{t('clients.noFiles')}</p>}
                    <div className="mx-3">
                        {files.map(f => {
                            const row = 'w-full flex items-center gap-4 px-3 -mx-3 min-h-[60px] py-2 rounded-xl text-left hover:bg-hover transition-colors';
                            const body = <><FileText size={17} className="shrink-0 text-text-muted" /><span className="flex-1 min-w-0"><span className="block truncate text-[13px] font-medium text-text-primary">{f.name}</span><span className="block truncate text-[12px] text-text-muted">{f.project.title}</span></span><span className="text-[12px] text-text-muted tabular-nums">{new Date(f.created_at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}</span></>;
                            // Serverpfade lassen sich im Browser nicht öffnen: kopieren.
                            return /^https?:\/\//i.test(f.url)
                                ? <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" className={row}>{body}</a>
                                : <button key={f.id} type="button" onClick={() => navigator.clipboard.writeText(f.url).then(() => toast.success(t('clients.pathCopied')), () => toast.error(t('project.linkError')))} className={row}>{body}</button>;
                        })}
                    </div>
                </section>
            )}

            <ClientModal isOpen={editing} client={client} onClose={() => setEditing(false)} onSave={save} />
            <ConfirmModal
                isOpen={deleteStep > 0} type="danger"
                title={t(deleteStep === 1 ? 'clients.deleteTitle' : 'clients.deleteTitle2')}
                message={deleteStep === 1 ? t('clients.deleteText', { name: client.name }) : t('clients.deleteAll', { count: projects.length })}
                confirmText={t(deleteStep === 1 ? 'common.delete' : 'clients.deleteFinal')} cancelText={t('common.cancel')}
                onConfirm={() => (deleteStep === 1 ? setDeleteStep(2) : remove())} onCancel={() => setDeleteStep(0)}
            />
        </article>
    );
}
