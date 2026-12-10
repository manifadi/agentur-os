'use client';

import React, { useMemo, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { supabase } from '../../supabaseClient';
import {
    UserFeedback, FeedbackStatus, FeedbackCategory,
    FEEDBACK_CATEGORY_LABEL, FEEDBACK_STATUS_LABEL,
} from '../../types';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Card, EmptyState, Field, Loading, SecondaryButton, SectionHeader } from '../../components/SuperAdmin/AdminUI';
import ConfirmModal from '../../components/Modals/ConfirmModal';
import { useSuperAdmin } from '../../components/SuperAdmin/SuperAdminContext';

const STATUS_FILTERS: { key: FeedbackStatus | 'all'; label: string }[] = [
    { key: 'all',         label: 'Alle' },
    { key: 'new',         label: 'Neu' },
    { key: 'in_progress', label: 'In Arbeit' },
    { key: 'done',        label: 'Erledigt' },
    { key: 'dismissed',   label: 'Verworfen' },
];

const CATEGORY_FILTERS: { key: FeedbackCategory | 'all'; label: string }[] = [
    { key: 'all',   label: 'Alle Typen' },
    { key: 'bug',   label: 'Fehler' },
    { key: 'wish',  label: 'Wünsche' },
    { key: 'other', label: 'Sonstiges' },
];

export default function ReportsPage() {
    const { feedback, loading } = useSuperAdmin();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    // Filter leben in der URL → bleiben bei Reload (F5) und beim Teilen erhalten.
    const statusFilter = (searchParams.get('status') as FeedbackStatus | 'all') || 'all';
    const categoryFilter = (searchParams.get('category') as FeedbackCategory | 'all') || 'all';

    const setFilters = (next: { status?: FeedbackStatus | 'all'; category?: FeedbackCategory | 'all' }) => {
        const params = new URLSearchParams(searchParams.toString());
        const status = next.status ?? statusFilter;
        const category = next.category ?? categoryFilter;
        if (status === 'all') params.delete('status'); else params.set('status', status);
        if (category === 'all') params.delete('category'); else params.set('category', category);
        const qs = params.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    };

    const counts = useMemo(() => {
        const c: Record<string, number> = { all: feedback.length };
        for (const f of feedback) c[f.status] = (c[f.status] || 0) + 1;
        return c;
    }, [feedback]);

    const filtered = useMemo(() => {
        return feedback.filter(f =>
            (statusFilter === 'all' || f.status === statusFilter) &&
            (categoryFilter === 'all' || f.category === categoryFilter)
        );
    }, [feedback, statusFilter, categoryFilter]);

    return (
        <>
            <SectionHeader title="Feedback" />
            <div className="flex flex-wrap items-center gap-2 mb-5">
                {STATUS_FILTERS.map(s => (
                    <button key={s.key} type="button" aria-pressed={statusFilter === s.key} onClick={() => setFilters({ status: s.key })} className={`filter-pill ${statusFilter === s.key ? 'active' : ''}`}>
                        {s.label} <span className="opacity-60 tabular-nums">{counts[s.key] || 0}</span>
                    </button>
                ))}
                <select aria-label="Art" value={categoryFilter} onChange={e => setFilters({ category: e.target.value as FeedbackCategory | 'all' })} className="input-field !w-auto ml-auto">
                    {CATEGORY_FILTERS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
            </div>
            {loading ? <Loading /> : !filtered.length ? <Card padded={false}><EmptyState title={feedback.length ? 'Nichts gefunden' : 'Noch kein Feedback'} /></Card> : (
                <div className="space-y-4">{filtered.map(f => <FeedbackRow key={f.id} item={f} />)}</div>
            )}
        </>
    );
}

const STATUS_BADGE: Record<FeedbackStatus, string> = {
    new:         'badge-warning',
    in_progress: 'badge-info',
    done:        'badge-success',
    dismissed:   'badge-default',
};

function FeedbackRow({ item }: { item: UserFeedback }) {
    const { refreshFeedback } = useSuperAdmin();
    const [notes, setNotes] = useState(item.admin_notes || '');
    const [savingStatus, setSavingStatus] = useState(false);
    const [savingNotes, setSavingNotes] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const notesDirty = notes !== (item.admin_notes || '');

    const changeStatus = async (status: FeedbackStatus) => {
        setSavingStatus(true);
        const { error } = await supabase.rpc('set_feedback_status', {
            p_feedback_id: item.id, p_status: status,
        });
        setSavingStatus(false);
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success('Status: ' + FEEDBACK_STATUS_LABEL[status]); refreshFeedback(); }
    };

    const saveNotes = async () => {
        setSavingNotes(true);
        const { error } = await supabase.rpc('set_feedback_status', {
            p_feedback_id: item.id, p_status: item.status, p_admin_notes: notes.trim() || null,
        });
        setSavingNotes(false);
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success('Notiz gespeichert.'); refreshFeedback(); }
    };

    const handleDelete = async () => {
        setConfirmDelete(false);
        const { error } = await supabase.rpc('delete_feedback_super_admin', { p_feedback_id: item.id });
        if (error) toast.error('Fehler: ' + error.message);
        else { toast.success('Feedback gelöscht.'); refreshFeedback(); }
    };

    return (
        <>
            <Card>
                <div className="flex items-start gap-4">
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            {item.title && <h2 className="ds-title mr-1">{item.title}</h2>}
                            <span className="badge badge-default">{FEEDBACK_CATEGORY_LABEL[item.category]}</span>
                            <span className={`badge ${STATUS_BADGE[item.status]}`}>{FEEDBACK_STATUS_LABEL[item.status]}</span>
                        </div>
                        <p className="mt-2 text-[14px] text-text-primary whitespace-pre-wrap break-words">{item.message}</p>
                        <p className="mt-2 text-[12px] text-text-muted break-words">
                            {[item.org_name || 'Unbekannte Agentur', item.reporter_name || 'Unbekannt', item.reporter_email, new Date(item.created_at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }), item.page_url].filter(Boolean).join(' · ')}
                        </p>
                        {item.image_url && (
                            <a href={item.image_url} target="_blank" rel="noopener noreferrer" className="inline-block mt-4">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={item.image_url} alt="Screenshot" className="max-h-36 rounded-sm border border-default" />
                            </a>
                        )}
                    </div>
                    <select aria-label="Status" value={item.status} onChange={e => changeStatus(e.target.value as FeedbackStatus)} disabled={savingStatus} className="input-field !w-auto">
                        {(['new', 'in_progress', 'done', 'dismissed'] as FeedbackStatus[]).map(s => <option key={s} value={s}>{FEEDBACK_STATUS_LABEL[s]}</option>)}
                    </select>
                    <button type="button" onClick={() => setConfirmDelete(true)} className="side-icon-btn" title="Löschen" aria-label="Löschen"><Trash2 size={15} /></button>
                </div>
                <Field label="Interne Notiz" className="mt-5"><textarea rows={2} className="input-field resize-y" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
                {notesDirty && <SecondaryButton onClick={saveNotes} disabled={savingNotes} className="mt-3">Notiz speichern</SecondaryButton>}
            </Card>

            {confirmDelete && (
                <ConfirmModal
                    isOpen={true}
                    title="Feedback löschen?"
                    message="Das lässt sich nicht rückgängig machen."
                    onConfirm={handleDelete}
                    onCancel={() => setConfirmDelete(false)}
                    type="danger"
                    confirmText="Löschen"
                />
            )}
        </>
    );
}
