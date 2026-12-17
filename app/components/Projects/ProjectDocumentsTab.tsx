import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { linkAllowed, provider } from '../../utils/projectLinks';
import { Copy, File, FileText, Image as ImageIcon, Link as LinkIcon, Pencil, Server, Trash2, Video } from 'lucide-react';
import { Project, ProjectLink } from '../../types';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import ConfirmModal from '../Modals/ConfirmModal';
import PromptModal from '../Modals/PromptModal';
import Dialog, { Field } from '../UI/Dialog';

interface ProjectDocumentsTabProps {
    project: Project;
    onUpdateProject: (projectId: string, updates: Partial<Project>) => Promise<void | boolean>;
}

function detectType(url: string): ProjectLink['type'] {
    const lower = url.toLowerCase().split(/[?#]/)[0];
    if (provider(url) === 'Google Drive') return 'google_drive';
    if (['Google Sheets', 'Google Slides', 'Google Docs'].includes(provider(url) ?? '')) return 'google_doc';
    if (lower.endsWith('.pdf')) return 'pdf';
    if (/\.(jpe?g|png|gif|webp|svg)$/.test(lower)) return 'image';
    if (/\.(mp4|webm|mov|avi)$/.test(lower)) return 'video';
    if (/^(smb:\/\/|afp:\/\/|\\\\)/.test(lower)) return 'server';
    return 'link';
}

const ICON: Record<ProjectLink['type'], typeof File> = {
    pdf: FileText, google_doc: FileText, image: ImageIcon, video: Video, google_drive: LinkIcon, link: LinkIcon, server: Server, other: File,
};

export default function ProjectDocumentsTab({ project, onUpdateProject }: ProjectDocumentsTabProps) {
    const { t, i18n } = useTranslation();
    const [links, setLinks] = useState<ProjectLink[]>(project.project_links || []);
    const [query, setQuery] = useState('');
    const label = (link: ProjectLink) => provider(link.url) || t('files.type.' + link.type);
    const visible = links.filter(link => [link.name, label(link)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    const copy = async (url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            toast.success(t('project.linkCopied'));
        } catch { toast.error(t('project.linkError')); }
    };
    const [draft, setDraft] = useState<{ name: string; url: string } | null>(null);
    const [uploading, setUploading] = useState(0);
    const [renaming, setRenaming] = useState<ProjectLink | null>(null);
    const [toDelete, setToDelete] = useState<ProjectLink | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    const save = async (next: ProjectLink[]) => {
        const previous = links;
        setLinks(next);
        if (await onUpdateProject(project.id, { project_links: next } as any) === false) setLinks(previous);
    };
    const entry = (name: string, url: string): ProjectLink => ({ id: crypto.randomUUID(), name, url, type: detectType(url), created_at: new Date().toISOString() });

    const addLink = async () => {
        if (!draft) return;
        const name = draft.name.trim(), url = draft.url.trim();
        if (!name || !url) { toast.error(t('files.missing')); return; }
        if (!linkAllowed(url)) { toast.error(t('workflows.linkInvalid')); return; }
        if (links.some(link => link.url === url)) { toast.error(t('workflows.duplicate')); return; }
        setDraft(null);
        setQuery('');
        await save([...links, entry(name, url)]);
    };

    const upload = async (files: File[]) => {
        if (!files.length) return;
        setUploading(files.length);
        const added: ProjectLink[] = [];
        for (const file of files) {
            try { const url = await uploadFileToSupabase(file, 'documents'); added.push(entry(file.name || 'Dokument', url)); }
            catch (err) { console.error('[Dokumente]', err); toast.error(t('files.uploadError', { name: file.name })); }
            setUploading(n => n - 1);
        }
        if (added.length) await save([...links, ...added]);
        if (fileInput.current) fileInput.current.value = '';
    };

    return (
        <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 px-7 py-5">
                <h2 className="ds-title">{t('files.title')}</h2>
                <div className="flex gap-2">
                    <button type="button" onClick={() => setDraft({ name: '', url: '' })} className="btn-secondary">{t('files.addLink')}</button>
                    <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading > 0} className="btn-dark">{uploading ? t('files.uploading', { count: uploading }) : t('files.upload')}</button>
                </div>
                <input ref={fileInput} type="file" multiple className="hidden" onChange={e => upload(Array.from(e.target.files ?? []))} />
            </div>
            {!links.length && <p className="px-7 pb-7 text-[13px] text-text-muted">{t('files.empty')}</p>}
            {links.length > 0 && <div className="px-7 pb-4">
                <input type="search" className="input-field" value={query} onChange={e => setQuery(e.target.value)}
                    aria-label={t('workflows.findFile')} placeholder={t('workflows.findFile')} />
                {!visible.length && <p className="pt-3 text-sm text-text-muted">{t('search.empty')}</p>}
            </div>}
            {visible.map(link => {
                const Icon = ICON[link.type] ?? File;
                return (
                    <div key={link.id} className="group flex items-center gap-4 min-h-[56px] pl-7 pr-5 border-t border-subtle hover:bg-hover transition-colors">
                        <a href={linkAllowed(link.url) ? link.url : undefined} target="_blank" rel="noreferrer" className="flex-1 flex items-center gap-4 min-w-0 self-stretch">
                            <span className="w-8 h-8 shrink-0 rounded-sm bg-subtle flex items-center justify-center overflow-hidden text-text-muted">
                                {link.type === 'image' && linkAllowed(link.url) ? <img src={link.url} alt="" className="w-full h-full object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} /> : <Icon size={15} />}
                            </span>
                            <span className="min-w-0">
                                <span className="block truncate text-[14px] font-semibold text-text-primary" title={link.name}>{link.name}</span>
                                <span className="sm:hidden block text-xs text-text-muted">{label(link)}</span>
                            </span>
                        </a>
                        <span className="flex sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                            <button type="button" onClick={() => copy(link.url)} className="side-icon-btn !w-8 !h-8" title={t('workflows.copy')} aria-label={link.name + ' · ' + t('workflows.copy')}><Copy size={14} /></button>
                            <button type="button" onClick={() => setRenaming(link)} className="side-icon-btn !w-8 !h-8 hover:!bg-surface" title={t('files.rename')} aria-label={`${link.name}: ${t('files.rename')}`}><Pencil size={14} /></button>
                            <button type="button" onClick={() => setToDelete(link)} className="side-icon-btn !w-8 !h-8 hover:!bg-surface" title={t('common.delete')} aria-label={`${link.name}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                        </span>
                        <span className="hidden sm:block w-28 text-[13px] text-text-muted">{label(link)}</span>
                        <span className="hidden sm:block w-24 text-right text-[13px] tabular-nums text-text-muted">{link.created_at && new Date(link.created_at).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
                    </div>
                );
            })}

            {draft && (
                <Dialog
                    title={t('files.addLink')} onClose={() => setDraft(null)} onSubmit={addLink} className="space-y-5"
                    footer={<>
                        <button type="button" onClick={() => setDraft(null)} className="btn-ghost px-4">{t('common.cancel')}</button>
                        <button type="submit" className="btn-dark">{t('common.add')}</button>
                    </>}
                >
                    <Field label={t('files.address')} hint={provider(draft.url)}><input autoFocus className="input-field" placeholder="https://" value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} /></Field>
                    <Field label={t('files.name')}><input className="input-field" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field>
                </Dialog>
            )}
            <PromptModal
                isOpen={!!renaming} title={t('files.rename')} defaultValue={renaming?.name} confirmText={t('common.save')} onCancel={() => setRenaming(null)}
                onConfirm={name => { const id = renaming?.id; setRenaming(null); if (name.trim()) save(links.map(l => l.id === id ? { ...l, name: name.trim() } : l)); }}
            />
            <ConfirmModal
                isOpen={!!toDelete} title={t('files.deleteTitle', { name: toDelete?.name ?? '' })} message={t('files.deleteText')} confirmText={t('common.delete')} onCancel={() => setToDelete(null)}
                onConfirm={() => { const id = toDelete?.id; setToDelete(null); save(links.filter(l => l.id !== id)); }}
            />
        </section>
    );
}
