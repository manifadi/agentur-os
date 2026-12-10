import React from 'react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Trash2 } from 'lucide-react';
import { Todo } from '../../types';
import { isoLocal, parseIsoLocal } from '../../utils/date';
import Checkbox from '../UI/Checkbox';
import UserAvatar from '../UI/UserAvatar';

interface SortableTodoItemProps {
    todo: Todo;
    done: boolean;
    subtasks: Todo[];
    highlighted: boolean;
    onToggle: () => void;
    onDelete: () => void;
    onOpen: () => void;
}

export function SortableTodoItem({ todo, done, subtasks, highlighted, onToggle, onDelete, onOpen }: SortableTodoItemProps) {
    const { t, i18n } = useTranslation();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: todo.id });
    const overdue = !!todo.deadline && !done && todo.deadline.slice(0, 10) < isoLocal(new Date());

    return (
        <div
            ref={setNodeRef}
            style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 10 : undefined }}
            className={`group relative flex items-center gap-3 min-h-[56px] pl-7 pr-5 border-t border-subtle bg-surface hover:bg-hover transition-colors ${highlighted ? 'animate-highlight' : ''} ${isDragging ? 'shadow-lg' : ''}`}
        >
            <span {...attributes} {...listeners} aria-label={t('tasks.move')} className="absolute left-1.5 p-1 text-text-muted cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 focus:opacity-100"><GripVertical size={14} /></span>
            <button type="button" role="checkbox" aria-checked={done} onClick={onToggle} aria-label={`${todo.title}: ${t(done ? 'tasks.markOpen' : 'tasks.markDone')}`} className="p-1.5 -m-1.5 flex"><Checkbox checked={done} size={18} /></button>
            <button type="button" onClick={onOpen} className="flex-1 min-w-0 self-stretch flex items-center gap-2.5 text-left">
                <span className={`truncate text-[14px] ${done ? 'text-text-muted line-through' : 'font-medium text-text-primary'}`}>{todo.title}</span>
                {subtasks.length > 0 && <span className="shrink-0 text-[12px] tabular-nums text-text-muted" title={t('tasks.subtaskTitle')}>{subtasks.filter(s => s.is_done).length}/{subtasks.length}</span>}
            </button>
            <button type="button" onClick={onDelete} className="side-icon-btn !w-8 !h-8 hover:!bg-surface opacity-0 group-hover:opacity-100 focus:opacity-100" title={t('common.delete')} aria-label={`${todo.title}: ${t('common.delete')}`}><Trash2 size={14} /></button>
            {todo.deadline && <span className={`text-[13px] tabular-nums ${overdue ? 'font-semibold text-danger-text' : 'text-text-muted'}`}>{parseIsoLocal(todo.deadline).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })}</span>}
            <span className="w-7 shrink-0">{todo.employees && <UserAvatar src={todo.employees.avatar_url} name={todo.employees.name} initials={todo.employees.initials} size="sm" />}</span>
        </div>
    );
}
