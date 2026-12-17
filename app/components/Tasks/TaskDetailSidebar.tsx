import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { X, Calendar, User, Image as ImageIcon, Plus, Trash2, Layout, Edit2, Check, GripVertical } from 'lucide-react';
import RichTextEditor from '../UI/RichTextEditor';
import { Todo, Employee, Project } from '../../types';
import { supabase } from '../../supabaseClient';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';
import ConfirmModal from '../Modals/ConfirmModal';
import SidePanel from '../UI/SidePanel';
import UserAvatar from '../UI/UserAvatar';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface TaskDetailSidebarProps {
    task: Todo;
    employees: Employee[];
    projects: Project[];
    onClose: () => void;
    onUpdate: (id: string, updates: Partial<Todo>) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onTaskClick?: (task: Todo) => void;
    onRefresh?: () => void;
}

export default function TaskDetailSidebar({ task, employees, projects, onClose, onUpdate, onDelete, onTaskClick, onRefresh }: TaskDetailSidebarProps) {
    const { t } = useTranslation();
    const [title, setTitle] = useState(task.title);
    const [description, setDescription] = useState(task.description || '');
    const [deadline, setDeadline] = useState(task.deadline || '');
    const [assigneeId, setAssigneeId] = useState(task.assigned_to || '');
    const [projectId, setProjectId] = useState(task.project_id);
    const [imageUrls, setImageUrls] = useState<string[]>(task.image_urls || []);
    const [subtasks, setSubtasks] = useState<Todo[]>([]);
    const [breadcrumbs, setBreadcrumbs] = useState<{ id: string, title: string }[]>([]);
    const [loadingSubtasks, setLoadingSubtasks] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
    const pendingCompletionsRef = useRef<Record<string, { timeout: NodeJS.Timeout; flush: () => Promise<void> }>>({});
    const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
    const [subtaskToDelete, setSubtaskToDelete] = useState<string | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    useEffect(() => {
        return () => {
            Object.values(pendingCompletionsRef.current).forEach(({ timeout, flush }) => {
                clearTimeout(timeout);
                flush();
            });
            pendingCompletionsRef.current = {};
        };
    }, []);

    const handleClose = () => {
        Object.values(pendingCompletionsRef.current).forEach(({ timeout, flush }) => {
            clearTimeout(timeout);
            flush();
        });
        pendingCompletionsRef.current = {};
        setPendingIds(new Set());
        onClose();
    };

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setTitle(task.title);
        setDescription(task.description || '');
        setDeadline(task.deadline || '');
        setAssigneeId(task.assigned_to || '');
        setProjectId(task.project_id);
        setImageUrls(task.image_urls || []);
        fetchSubtasks();
        fetchBreadcrumbs();
    }, [task]);

    const fetchBreadcrumbs = async () => {
        let currentParentId = task.parent_id;
        const crumbs: { id: string, title: string }[] = [];

        while (currentParentId) {
            const { data } = await supabase
                .from('todos')
                .select('id, title, parent_id')
                .eq('id', currentParentId)
                .single();

            if (data) {
                crumbs.unshift({ id: data.id, title: data.title });
                currentParentId = data.parent_id;
            } else {
                break;
            }
        }
        setBreadcrumbs(crumbs);
    };

    const fetchSubtasks = async () => {
        setLoadingSubtasks(true);
        const { data, error } = await supabase
            .from('todos')
            .select(`*, employees(id, initials, name, avatar_url)`)
            .eq('parent_id', task.id)
            .order('order_index', { ascending: true })
            .order('created_at', { ascending: true });

        if (data) setSubtasks(data as any);
        setLoadingSubtasks(false);
    };

    const handleUpdate = async (updates: Partial<Todo>) => {
        setIsSaving(true);
        await onUpdate(task.id, updates);
        setIsSaving(false);
    };

    const handleUpload = async (files: FileList) => {
        setUploading(true);
        const newUrls = [...imageUrls];
        for (let i = 0; i < files.length; i++) {
            try {
                const url = await uploadFileToSupabase(files[i], 'documents');
                newUrls.push(url);
            } catch (e) {
                console.error(e);
            }
        }
        setImageUrls(newUrls);
        await handleUpdate({ image_urls: newUrls });
        setUploading(false);
    };

    const handlePaste = async (e: React.ClipboardEvent) => {
        const items = e.clipboardData.items;
        const files: File[] = [];
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const file = items[i].getAsFile();
                if (file) files.push(file);
            }
        }
        if (files.length > 0) {
            setUploading(true);
            const newUrls = [...imageUrls];
            for (const file of files) {
                try {
                    const url = await uploadFileToSupabase(file, 'documents');
                    newUrls.push(url);
                } catch (err) {
                    console.error(err);
                }
            }
            setImageUrls(newUrls);
            await handleUpdate({ image_urls: newUrls });
            setUploading(false);
        }
    };

    const handleAddSubtask = async () => {
        const maxOrder = Math.max(0, ...subtasks.map(t => t.order_index || 0));
        const { data, error } = await supabase.from('todos').insert([{
            project_id: task.project_id || null,
            organization_id: task.organization_id,
            parent_id: task.id,
            title: t('tasks.newSubtask'),
            is_done: false,
            order_index: maxOrder + 1
        }]).select(`*, employees(id, initials, name, avatar_url)`);

        if (error) toast.error(t('tasks.createError'));
        if (data) {
            const newSubtask = data[0] as any;
            setSubtasks([...subtasks, newSubtask]);
            setEditingSubtaskId(newSubtask.id);
            onRefresh?.();
        }
    };

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;

        const oldIndex = subtasks.findIndex((t) => t.id === active.id);
        const newIndex = subtasks.findIndex((t) => t.id === over.id);

        if (oldIndex === -1 || newIndex === -1) return;

        const newSorted = arrayMove(subtasks, oldIndex, newIndex);
        const updated = newSorted.map((t, idx) => ({ ...t, order_index: idx }));
        setSubtasks(updated);

        try {
            await Promise.all(
                updated.map(t =>
                    supabase.from('todos')
                        .update({ order_index: t.order_index })
                        .eq('id', t.id)
                )
            );
            onRefresh?.();
        } catch (e) {
            console.error('Reorder error:', e);
        }
    };

    const handleDeleteSubtask = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setSubtaskToDelete(id);
    };

    const confirmDeleteSubtask = async () => {
        if (!subtaskToDelete) return;
        const { error } = await supabase.from('todos').delete().eq('id', subtaskToDelete);
        if (error) { toast.error(t('tasks.deleteError')); setSubtaskToDelete(null); return; }
        setSubtasks(prev => prev.filter(t => t.id !== subtaskToDelete));
        setSubtaskToDelete(null);
        onRefresh?.();
    };

    const handleToggleSubtaskWithDelay = async (id: string, currentStatus: boolean, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!currentStatus) {
            if (pendingCompletionsRef.current[id]) return;
            setSubtasks(prev => prev.map(t => t.id === id ? { ...t, is_done: true } : t));
            setPendingIds(prev => { const n = new Set(prev); n.add(id); return n; });

            const flush = async () => {
                await supabase.from('todos').update({ is_done: true }).eq('id', id);
                delete pendingCompletionsRef.current[id];
                setPendingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
            };
            const timeout = setTimeout(flush, 3000);
            pendingCompletionsRef.current[id] = { timeout, flush };
        } else {
            if (pendingCompletionsRef.current[id]) {
                clearTimeout(pendingCompletionsRef.current[id].timeout);
                delete pendingCompletionsRef.current[id];
                setSubtasks(prev => prev.map(t => t.id === id ? { ...t, is_done: false } : t));
                setPendingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
            } else {
                setSubtasks(prev => prev.map(t => t.id === id ? { ...t, is_done: false } : t));
                await supabase.from('todos').update({ is_done: false }).eq('id', id);
            }
        }
    };

    const handleToggleMainTaskWithDelay = async () => {
        const isPending = !!pendingCompletionsRef.current[task.id];
        const currentIsDone = task.is_done || isPending;
        if (!currentIsDone) {
            if (isPending) return;
            setPendingIds(prev => { const n = new Set(prev); n.add(task.id); return n; });

            const flush = async () => {
                await onUpdate(task.id, { is_done: true });
                delete pendingCompletionsRef.current[task.id];
                setPendingIds(prev => { const n = new Set(prev); n.delete(task.id); return n; });
            };
            const timeout = setTimeout(flush, 3000);
            pendingCompletionsRef.current[task.id] = { timeout, flush };
        } else {
            if (isPending) {
                clearTimeout(pendingCompletionsRef.current[task.id].timeout);
                delete pendingCompletionsRef.current[task.id];
                setPendingIds(prev => { const n = new Set(prev); n.delete(task.id); return n; });
            } else {
                await onUpdate(task.id, { is_done: false });
            }
        }
    };

    return (
        <>
            <SidePanel label={task.title || t('tasks.titlePlaceholder')} onClose={handleClose} width={500}>
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-default">
                    <button
                        onClick={handleToggleMainTaskWithDelay}
                        className={`group/check flex items-center gap-2 px-3 py-1.5 rounded-sm border text-sm font-medium transition duration-200 ${task.is_done || pendingIds.has(task.id) ? 'bg-text-primary border-text-primary text-surface' : 'bg-surface border-default text-text-secondary hover:border-accent'}`}
                    >
                        <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${task.is_done || pendingIds.has(task.id) ? 'bg-surface/20 border-white/40' : 'border-default group-hover/check:border-accent'}`}>
                            <Check size={12} className={`transition-opacity ${task.is_done || pendingIds.has(task.id) ? 'opacity-100' : 'opacity-0'}`} />
                        </div>
                        {task.is_done || pendingIds.has(task.id) ? t('tasks.doneLabel') : t('tasks.markDone')}
                    </button>
                    <div className="flex items-center -mr-2">
                        <button onClick={() => onDelete(task.id)} className="side-icon-btn" aria-label={t('common.delete')} title={t('common.delete')}>
                            <Trash2 size={16} />
                        </button>
                        <button onClick={handleClose} className="side-icon-btn" aria-label={t('common.close')} title={t('common.close')}>
                            <X size={17} />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-surface">
                    {/* Breadcrumbs & Title */}
                    <div className="space-y-2">
                        {/* Breadcrumbs */}
                        <div className="flex items-center gap-1.5 text-[12px] text-text-muted overflow-hidden">
                            <span className="truncate max-w-[150px]">
                                {projectId ? (projects.find(p => p.id === projectId)?.title || t('tasks.unknownProject')) : t('tasks.private')}
                            </span>
                            {breadcrumbs.map((crumb, idx) => (
                                <React.Fragment key={crumb.id}>
                                    <span>/</span>
                                    <button
                                        onClick={async () => {
                                            const { data } = await supabase.from('todos').select(`*, employees(id, initials, name, avatar_url)`).eq('id', crumb.id).single();
                                            if (data) onTaskClick?.(data as any);
                                        }}
                                        className="truncate max-w-[120px] hover:text-text-primary transition"
                                    >
                                        {crumb.title}
                                    </button>
                                </React.Fragment>
                            ))}
                        </div>

                        <textarea
                            className="w-full text-[20px] font-semibold border-none outline-none focus:ring-0 p-0 placeholder:text-text-placeholder text-text-primary bg-transparent resize-none leading-tight"
                            placeholder={t('tasks.titlePlaceholder')} aria-label={t('tasks.titlePlaceholder')}
                            rows={1}
                            value={title}
                            onChange={(e) => {
                                setTitle(e.target.value);
                                e.target.style.height = 'auto';
                                e.target.style.height = e.target.scrollHeight + 'px';
                            }}
                            onBlur={() => title !== task.title && handleUpdate({ title })}
                            onFocus={(e) => {
                                e.target.style.height = 'auto';
                                e.target.style.height = e.target.scrollHeight + 'px';
                                e.target.select();
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (title !== task.title) {
                                        handleUpdate({ title });
                                    }
                                    (e.target as HTMLTextAreaElement).blur();
                                }
                            }}
                            ref={(el) => {
                                if (el) {
                                    el.style.height = 'auto';
                                    el.style.height = el.scrollHeight + 'px';
                                }
                            }}
                        />
                    </div>

                    {/* Metadata */}
                    <div className="space-y-4">
                        <div className="grid grid-cols-3 items-center">
                            <div className="text-sm text-text-muted flex items-center gap-2"><User size={16} /> {t('tasks.assignee')}</div>
                            <div className="col-span-2">
                                <select
                                    className="w-full p-2 border-none rounded-sm text-sm bg-transparent text-text-primary hover:bg-hover focus:ring-1 focus:ring-accent transition cursor-pointer"
                                    value={assigneeId}
                                    onChange={(e) => {
                                        setAssigneeId(e.target.value);
                                        handleUpdate({ assigned_to: e.target.value || null });
                                    }}
                                >
                                    <option value="">{t('tasks.nobody')}</option>
                                    {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-3 items-center">
                            <div className="text-sm text-text-muted flex items-center gap-2"><Calendar size={16} /> {t('tasks.due')}</div>
                            <div className="col-span-2">
                                <input
                                    type="date"
                                    className="w-full p-2 border-none rounded-sm text-sm bg-transparent text-text-primary hover:bg-hover focus:ring-1 focus:ring-accent transition cursor-pointer"
                                    value={deadline}
                                    onChange={(e) => {
                                        setDeadline(e.target.value);
                                        handleUpdate({ deadline: e.target.value || null });
                                    }}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 items-center">
                            <div className="text-sm text-text-muted flex items-center gap-2"><Layout size={16} /> {t('projects.project')}</div>
                            <div className="col-span-2 px-2 py-1.5 text-sm font-medium text-text-secondary">
                                {projectId ? (projects.find(p => p.id === projectId)?.title || t('tasks.unknownProject')) : t('tasks.private')}
                            </div>
                        </div>
                    </div>

                    {/* Description */}
                    <div className="space-y-2">
                        <label className="text-[13px] font-semibold text-text-primary">{t('tasks.description')}</label>
                        <div onPaste={handlePaste}>
                            <RichTextEditor
                                value={description}
                                onChange={setDescription}
                                placeholder={t('tasks.descriptionPlaceholder')}
                                minHeight={120}
                                onBlur={() => description !== task.description && handleUpdate({ description })}
                            />

                            {(imageUrls.length > 0 || uploading) && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {imageUrls.map((url, i) => (
                                        <div key={i} className="relative w-20 h-20 group/img">
                                            <img src={url} className="w-full h-full object-cover rounded-sm border border-default" />
                                            <button
                                                aria-label={t('shiftUi.removeImage')}
                                                onClick={() => {
                                                    const updated = imageUrls.filter((_, idx) => idx !== i);
                                                    setImageUrls(updated);
                                                    handleUpdate({ image_urls: updated });
                                                }}
                                                className="absolute -top-1 -right-1 bg-danger text-white rounded-sm p-0.5 opacity-0 group-hover/img:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition"
                                            >
                                                <X size={10} />
                                            </button>
                                        </div>
                                    ))}
                                    {uploading && (
                                        <div className="w-20 h-20 flex items-center justify-center bg-hover rounded-sm animate-pulse">
                                            <ImageIcon size={20} className="text-text-placeholder" />
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="mt-2 flex items-center justify-between">
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary px-2 py-1 rounded-sm hover:bg-hover transition"
                                    title={t('tasks.attachImage')}
                                >
                                    <ImageIcon size={12} /> {t('tasks.attachImage')}
                                </button>
                                <p className="text-[12px] text-text-placeholder">{t('tasks.pasteHint')}</p>
                            </div>
                        </div>
                        <input type="file" ref={fileInputRef} className="hidden" multiple accept="image/*" onChange={(e) => e.target.files && handleUpload(e.target.files)} />
                    </div>

                    {/* Subtasks */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <label className="text-[13px] font-semibold text-text-primary">{t('tasks.subtaskTitle')}</label>
                            <button onClick={handleAddSubtask} className="text-xs text-text-primary font-semibold hover:underline flex items-center gap-1">
                                <Plus size={12} /> {t('common.add')}
                            </button>
                        </div>

                        <div className="space-y-2">
                            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                                <SortableContext items={subtasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                                    {subtasks.map(subtask => (
                                        <SortableSubtask
                                            key={subtask.id}
                                            subtask={subtask}
                                            editingSubtaskId={editingSubtaskId}
                                            pendingIds={pendingIds}
                                            onTaskClick={onTaskClick}
                                            handleToggleSubtaskWithDelay={handleToggleSubtaskWithDelay}
                                            setSubtasks={setSubtasks}
                                            subtasks={subtasks}
                                            setEditingSubtaskId={setEditingSubtaskId}
                                            handleDeleteSubtask={handleDeleteSubtask}
                                        />
                                    ))}
                                </SortableContext>
                            </DndContext>
                            {subtasks.length === 0 && !loadingSubtasks && (
                                <div className="text-[13px] text-text-muted">{t('tasks.noSubtasks')}</div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer / Status indication */}
                <div className="px-6 py-3 border-t border-default flex justify-between items-center">
                    <span className="text-[12px] text-text-placeholder">{t('tasks.autosave')}</span>
                    {isSaving && <div className="text-[12px] text-text-primary font-semibold animate-pulse">{t('tasks.saving')}</div>}
                </div>
            </SidePanel>

            <ConfirmModal
                isOpen={!!subtaskToDelete}
                title={t('tasks.deleteTitle')}
                message={t('tasks.deleteText', { title: subtasks.find(x => x.id === subtaskToDelete)?.title })}
                onConfirm={confirmDeleteSubtask}
                onCancel={() => setSubtaskToDelete(null)}
                type="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
        </>
    );
}

// Internal wrapper for a Sortable subtask item
function SortableSubtask({
    subtask,
    editingSubtaskId,
    pendingIds,
    onTaskClick,
    handleToggleSubtaskWithDelay,
    setSubtasks,
    subtasks,
    setEditingSubtaskId,
    handleDeleteSubtask
}: {
    subtask: any;
    editingSubtaskId: string | null;
    pendingIds: Set<string>;
    onTaskClick?: (task: Todo) => void;
    handleToggleSubtaskWithDelay: (id: string, currentStatus: boolean, e: React.MouseEvent) => void;
    setSubtasks: React.Dispatch<React.SetStateAction<Todo[]>>;
    subtasks: Todo[];
    setEditingSubtaskId: (id: string | null) => void;
    handleDeleteSubtask: (id: string, e: React.MouseEvent) => void;
}) {
    const { t } = useTranslation();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: subtask.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 50 : 'auto',
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`flex items-center gap-2 p-2 hover:bg-subtle rounded-sm group/sub transition cursor-pointer relative ${isDragging ? 'shadow-lg bg-surface rotate-1' : ''}`}
            onClick={() => onTaskClick?.(subtask)}
        >
            {/* Drag Handle */}
            <div
                {...attributes}
                {...listeners}
                className="p-1 text-text-placeholder hover:text-text-muted cursor-grab active:cursor-grabbing opacity-0 group-hover/sub:opacity-100 transition-opacity -ml-1"
                onClick={e => e.stopPropagation()}
            >
                <GripVertical size={14} />
            </div>

            <button
                aria-label={t(subtask.is_done || pendingIds.has(subtask.id) ? 'tasks.markOpen' : 'tasks.markDone')}
                onClick={(e) => handleToggleSubtaskWithDelay(subtask.id, subtask.is_done || pendingIds.has(subtask.id), e)}
                className={`w-5 h-5 rounded-full border-2 transform active:scale-95 transition-all duration-200 flex items-center justify-center flex-shrink-0 group/check_sub ${subtask.is_done || pendingIds.has(subtask.id) ? 'bg-accent border-accent' : 'border-default hover:border-accent'}`}
            >
                <Check size={10} className={`text-white transition-opacity ${subtask.is_done || pendingIds.has(subtask.id) ? 'opacity-100' : 'opacity-0 stroke-[3px]'}`} />
            </button>

            <div className="flex-1 min-w-0">
                {editingSubtaskId === subtask.id ? (
                    <input
                        type="text"
                        className={`w-full bg-surface border border-accent rounded px-1 text-sm p-0 ${subtask.is_done || pendingIds.has(subtask.id) ? 'text-text-placeholder line-through' : 'text-text-secondary'}`}
                        value={subtask.title}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                            const newSub = [...subtasks];
                            const idx = newSub.findIndex(t => t.id === subtask.id);
                            newSub[idx].title = e.target.value;
                            setSubtasks(newSub);
                        }}
                        onFocus={(e) => e.target.select()}
                        onBlur={async () => {
                            await supabase.from('todos').update({ title: subtask.title }).eq('id', subtask.id);
                            setEditingSubtaskId(null);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                    />
                ) : (
                    <span className={`text-sm truncate block ${subtask.is_done || pendingIds.has(subtask.id) ? 'text-text-placeholder line-through' : 'text-text-secondary'}`}>
                        {subtask.title}
                    </span>
                )}
            </div>

            <div className="flex items-center gap-1 opacity-0 group-hover/sub:opacity-100 transition">
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        setEditingSubtaskId(subtask.id);
                    }}
                    className="p-1 text-text-placeholder hover:text-text-primary transition border rounded-sm border-transparent hover:border-accent hover:bg-hover"
                    title={t('common.edit')}
                >
                    <Edit2 size={12} />
                </button>
                <button
                    onClick={(e) => handleDeleteSubtask(subtask.id, e)}
                    className="p-1 text-text-placeholder hover:text-danger transition border rounded-sm border-transparent hover:bg-danger-subtle"
                    title={t('common.delete')}
                >
                    <Trash2 size={12} />
                </button>
                {subtask.employees && (
                    <UserAvatar
                        src={subtask.employees.avatar_url}
                        name={subtask.employees.name}
                        initials={subtask.employees.initials}
                        size="xs"
                        className="ml-1"
                    />
                )}
            </div>
        </div>
    );
}
