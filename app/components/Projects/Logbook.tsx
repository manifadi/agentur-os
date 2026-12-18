import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Lock, Pencil, Trash2, X } from 'lucide-react';
import { ProjectLog } from '../../types';
import { isoLocal, parseIsoLocal } from '../../utils/date';
import Dialog, { Field } from '../UI/Dialog';
import RichTextDisplay from '../UI/RichTextDisplay';
import RichTextEditor from '../UI/RichTextEditor';

interface LogbookProps {
    logs: ProjectLog[];
    // false = nicht gespeichert, der Dialog bleibt dann offen.
    onAdd: (title: string, content: string, date: string, images: string[], isPublic: boolean) => Promise<boolean>;
    onUpdate: (id: string, title: string, content: string, date: string, images: string[], isPublic: boolean) => Promise<boolean>;
    onDelete: (id: string) => Promise<void>;
    onUploadImage: (file: File) => Promise<string>;
    currentEmployeeId?: string;
}

interface Draft { id?: string; title: string; content: string; date: string; images: string[]; isPublic: boolean }

const imagesOf = (log: ProjectLog) => (log.image_urls?.length ? log.image_urls : log.image_url ? [log.image_url] : []);

export default function Logbook({ logs, onAdd, onUpdate, onDelete, onUploadImage, currentEmployeeId }: LogbookProps) {
    const { t, i18n } = useTranslation();
    const [draft, setDraft] = useState<Draft | null>(null);
    const [uploading, setUploading] = useState(false);
    const [saving, setSaving] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    const sorted = useMemo(() => [...logs].sort((a, b) => b.entry_date.localeCompare(a.entry_date)), [logs]);
    const set = (patch: Partial<Draft>) => setDraft(prev => prev && { ...prev, ...patch });

    const upload = async (files: File[]) => {
        if (!files.length) return;
        setUploading(true);
        try {
            const urls = await Promise.all(files.map(onUploadImage));
            setDraft(prev => prev && { ...prev, images: [...prev.images, ...urls] });
        } catch (err) {
            console.error('[Protokoll]', err);
            toast.error(t('project.log.uploadText'));
        }
        setUploading(false);
        if (fileInput.current) fileInput.current.value = '';
    };

    const save = async () => {
        if (!draft || saving || uploading) return;
        if (!draft.title.trim()) { toast.error(t('project.log.titleMissing')); return; }
        setSaving(true);
        const date = draft.date || isoLocal(new Date());
        const ok = draft.id
            ? await onUpdate(draft.id, draft.title, draft.content, date, draft.images, draft.isPublic)
            : await onAdd(draft.title, draft.content, date, draft.images, draft.isPublic);
        setSaving(false);
        if (ok) setDraft(null);
    };

    return (
        <section className="card max-w-[860px]">
            <div className="flex items-center justify-between gap-3 px-7 py-5">
                <h2 className="ds-title">{t('project.tab.protokolle')}</h2>
                <button type="button" onClick={() => setDraft({ title: '', content: '', date: isoLocal(new Date()), images: [], isPublic: false })} className="btn-dark">{t('project.log.add')}</button>
            </div>
            {!sorted.length && <p className="px-7 pb-7 text-[13px] text-text-muted">{t('project.noLogs')}</p>}
            {sorted.map(log => {
                const mine = log.employee_id === currentEmployeeId || (!log.employee_id && !!currentEmployeeId);
                return (
                    <article key={log.id} className="group flex gap-6 px-7 py-5 border-t border-subtle">
                        <div className="w-20 shrink-0 pt-0.5 text-[13px] tabular-nums text-text-muted">{parseIsoLocal(log.entry_date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: '2-digit' })}</div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-h-[24px]">
                                <h3 className="text-[14px] font-semibold text-text-primary min-w-0 break-words">{log.title}</h3>
                                {!log.is_public && <span title={t('project.log.private')}><Lock size={13} className="text-text-muted" aria-label={t('project.log.private')} /></span>}
                                {mine && (
                                    <span className="ml-auto flex -my-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                        <button type="button" onClick={() => setDraft({ id: log.id, title: log.title, content: log.content, date: log.entry_date.slice(0, 10), images: imagesOf(log), isPublic: !!log.is_public })} className="side-icon-btn !w-8 !h-8" title={t('common.edit')} aria-label={`${log.title}: ${t('common.edit')}`}><Pencil size={14} /></button>
                                        <button type="button" onClick={() => onDelete(log.id)} className="side-icon-btn !w-8 !h-8" title={t('common.delete')} aria-label={`${log.title}: ${t('common.delete')}`}><Trash2 size={14} /></button>
                                    </span>
                                )}
                            </div>
                            {log.employees && <div className="text-[12px] text-text-muted">{log.employees.name}</div>}
                            <RichTextDisplay html={log.content} className="mt-2" />
                            {imagesOf(log).length > 0 && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {imagesOf(log).map(url => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="" className="w-20 h-20 object-cover rounded-sm border border-default" /></a>)}
                                </div>
                            )}
                        </div>
                    </article>
                );
            })}

            {draft && (
                <Dialog
                    title={t(draft.id ? 'project.log.edit' : 'project.log.new')} onClose={() => setDraft(null)} onSubmit={save} width={1040} dismissable={!saving} className="log-workspace space-y-4 !px-4 sm:!px-7"
                    footer={<>
                        <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="btn-ghost px-4 mr-auto">{t(uploading ? 'project.uploading' : 'tasks.attachImage')}</button>
                        <button type="button" onClick={() => setDraft(null)} disabled={saving} className="btn-ghost px-4">{t('common.cancel')}</button>
                        <button type="submit" disabled={saving || uploading} className="btn-dark">{t('common.save')}</button>
                    </>}
                >
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_170px] gap-5">
                        <Field label={t('project.log.title')}><input autoFocus className="input-field" value={draft.title} onChange={e => set({ title: e.target.value })} /></Field>
                        <Field label={t('project.log.date')}><input type="date" className="input-field" value={draft.date} onChange={e => set({ date: e.target.value })} /></Field>
                    </div>
                    <div onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); upload(Array.from(e.clipboardData.files)); } }}>
                        <RichTextEditor value={draft.content} onChange={content => set({ content })} placeholder={t('project.log.text')} minHeight={240} compact />
                    </div>
                    {draft.images.length > 0 && (
                        <div className="flex flex-wrap gap-3">
                            {draft.images.map((url, i) => (
                                <div key={url} className="relative w-20 h-20">
                                    <img src={url} alt="" className="w-full h-full object-cover rounded-sm border border-default" />
                                    <button type="button" onClick={() => set({ images: draft.images.filter((_, x) => x !== i) })} aria-label={t('project.log.removeImage')} className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-surface border border-default flex items-center justify-center text-text-secondary hover:text-text-primary"><X size={12} /></button>
                                </div>
                            ))}
                        </div>
                    )}
                    <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={e => upload(Array.from(e.target.files ?? []))} />
                    <label className="flex items-center justify-between gap-4 text-[13px] text-text-primary cursor-pointer">
                        {t('project.log.public')}
                        <button type="button" role="switch" aria-checked={draft.isPublic} aria-label={t('project.log.public')} onClick={() => set({ isPublic: !draft.isPublic })} className="switch" />
                    </label>
                </Dialog>
            )}
        </section>
    );
}
