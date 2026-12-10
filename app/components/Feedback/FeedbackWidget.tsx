'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '../../supabaseClient';
import { Employee, FeedbackCategory } from '../../types';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { MessageSquarePlus, X } from 'lucide-react';
import Dialog, { Field } from '../UI/Dialog';
import ViewSwitcher from '../UI/ViewSwitcher';

interface FeedbackWidgetProps {
    currentUser: Employee;
    organizationId: string;
}

export default function FeedbackWidget({ currentUser, organizationId }: FeedbackWidgetProps) {
    const { t } = useTranslation();
    const pathname = usePathname();
    const [open, setOpen] = useState(false);

    const [category, setCategory] = useState<FeedbackCategory>('bug');
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    // Object-URL für Vorschau wieder freigeben
    useEffect(() => {
        return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
    }, [previewUrl]);

    const reset = () => {
        setCategory('bug');
        setTitle('');
        setMessage('');
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setImageFile(null);
        setPreviewUrl(null);
    };

    const close = () => {
        if (submitting) return;
        setOpen(false);
        reset();
    };

    const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            toast.error(t('feedback.notImage'));
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast.error(t('feedback.tooBig'));
            return;
        }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setImageFile(file);
        setPreviewUrl(URL.createObjectURL(file));
    };

    const removeImage = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setImageFile(null);
        setPreviewUrl(null);
    };

    const submit = async () => {
        if (!message.trim()) {
            return;
        }
        setSubmitting(true);
        try {
            let imageUrl: string | null = null;
            if (imageFile) {
                imageUrl = await uploadFileToSupabase(imageFile, 'feedback');
            }

            const { error } = await supabase.from('user_feedback').insert({
                organization_id: organizationId,
                employee_id: currentUser.id,
                category,
                title: title.trim() || null,
                message: message.trim(),
                page_url: pathname || null,
                image_url: imageUrl,
            });

            if (error) throw error;

            toast.success(t('feedback.sent'));
            setOpen(false);
            reset();
        } catch (err: any) {
            toast.error(`${t('feedback.error')} ${err?.message ?? ''}`);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} title={t('feedback.title')} aria-label={t('feedback.title')} className="fixed bottom-6 right-6 z-40 w-11 h-11 rounded-full flex items-center justify-center bg-surface border border-default text-text-secondary hover:text-text-primary shadow-lg transition-colors">
                <MessageSquarePlus size={18} />
            </button>
            {open && (
                <Dialog
                    title={t('feedback.title')} onClose={close} onSubmit={submit} dismissable={!submitting} className="space-y-5"
                    footer={<>
                        {!previewUrl && (
                            <label className="btn-ghost px-4 mr-auto cursor-pointer">
                                {t('tasks.attachImage')}
                                <input type="file" accept="image/*" onChange={onPickImage} className="sr-only" />
                            </label>
                        )}
                        <button type="button" onClick={close} disabled={submitting} className="btn-ghost px-4">{t('common.cancel')}</button>
                        <button type="submit" disabled={submitting || !message.trim()} className="btn-dark disabled:opacity-40">{t('feedback.send')}</button>
                    </>}
                >
                    <ViewSwitcher<FeedbackCategory> value={category} onChange={setCategory} options={(['bug', 'wish', 'other'] as const).map(v => ({ value: v, label: t(`feedback.${v}`) }))} />
                    <Field label={t('feedback.message')}><textarea autoFocus className="input-field h-32 resize-y" placeholder={t(`feedback.ask.${category}`)} value={message} onChange={e => setMessage(e.target.value)} /></Field>
                    <Field label={t('feedback.short')}><input className="input-field" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></Field>
                    {previewUrl && (
                        <div className="relative inline-block">
                            <img src={previewUrl} alt="" className="max-h-40 rounded-sm border border-default" />
                            <button type="button" onClick={removeImage} aria-label={t('project.log.removeImage')} className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-surface border border-default flex items-center justify-center text-text-secondary hover:text-text-primary"><X size={12} /></button>
                        </div>
                    )}
                </Dialog>
            )}
        </>
    );
}
