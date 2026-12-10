import React from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { spaLinkClick } from '../../lib/navlink';
import { Employee, Todo } from '../../types';
import { Task, bucketOf, dueLabel } from '../../utils/tasks';
import UserAvatar from '../UI/UserAvatar';

export function TaskCheck({ done, onClick }: { done: boolean; onClick: () => void }) {
    const { t } = useTranslation();
    return (
        <button
            type="button" role="checkbox" aria-checked={done} aria-label={t(done ? 'tasks.markOpen' : 'tasks.markDone')}
            onClick={e => { e.stopPropagation(); onClick(); }}
            className={`relative w-[18px] h-[18px] shrink-0 rounded-full border-[1.5px] flex items-center justify-center transition-colors before:absolute before:-inset-2.5 before:content-[''] ${done ? 'bg-text-primary border-text-primary text-surface' : 'border-strong hover:border-text-primary'}`}
        >
            {done && <Check size={11} strokeWidth={3} />}
        </button>
    );
}

export function Due({ task, done }: { task: Todo; done: boolean }) {
    const { t, i18n } = useTranslation();
    if (done) return <span className="text-text-placeholder">{t('tasks.done')}</span>;
    if (!task.deadline) return null;
    const bucket = bucketOf(task.deadline, new Date());
    return (
        <span className={bucket === 'overdue' ? 'font-semibold text-danger-text' : bucket === 'today' ? 'font-semibold text-text-primary' : 'text-text-secondary'}>
            {dueLabel(task.deadline, new Date(), i18n.language, t)}
        </span>
    );
}

/** Dateien und Unteraufgaben, nur wenn es welche gibt. */
export function TaskExtras({ task }: { task: Task }) {
    const { t } = useTranslation();
    const files = task.image_urls?.length ?? 0;
    const subs = task.project?.todos?.filter(x => x.parent_id === task.id) ?? [];
    const pill = 'inline-flex items-center h-5 px-2.5 rounded-full bg-hover text-[11px] text-text-secondary whitespace-nowrap shrink-0';
    return (
        <>
            {files > 0 && <span className={pill}>{t('tasks.files', { count: files })}</span>}
            {subs.length > 0 && <span className={pill} title={t('tasks.subtasks')}>{subs.filter(x => x.is_done).length}/{subs.length}</span>}
        </>
    );
}

export default function TaskRow({ task, done, person, onToggle, onOpen }: {
    task: Task;
    done: boolean;
    person?: Employee;
    onToggle: () => void;
    onOpen: () => void;
}) {
    const { t } = useTranslation();
    const router = useRouter();
    const href = task.project && `/projekte/${task.project.id}?highlight_task_id=${task.id}`;
    return (
        <li
            onClick={onOpen}
            className="grid grid-cols-[18px_minmax(0,1fr)_auto] md:grid-cols-[18px_minmax(0,1.5fr)_minmax(0,1.6fr)_88px_24px] items-center gap-x-4 min-h-[56px] py-2 -mx-3 px-3 rounded-xl cursor-pointer hover:bg-hover transition-colors text-[14px]"
        >
            <TaskCheck done={done} onClick={onToggle} />
            <span className="min-w-0">
                <span className="flex items-center gap-3 min-w-0">
                    <button type="button" onClick={e => { e.stopPropagation(); onOpen(); }} className={`truncate text-left ${done ? 'text-text-placeholder line-through' : 'text-text-primary'}`} title={task.title}>
                        {task.title}
                    </button>
                    <TaskExtras task={task} />
                </span>
                {task.parent && <span className="block truncate text-[12px] text-text-muted">{task.parent.title}</span>}
            </span>
            <span className="hidden md:block truncate text-[13px] text-text-muted">
                {href
                    ? <a href={href} onClick={e => spaLinkClick(e, () => router.push(href), { stopPropagation: true })} className="hover:text-text-primary hover:underline underline-offset-4">{task.project!.title}</a>
                    : t('tasks.private')}
            </span>
            <span className="text-[13px] whitespace-nowrap"><Due task={task} done={done} /></span>
            <span className="hidden md:block">{person && <UserAvatar src={person.avatar_url} name={person.name} initials={person.initials} size="xs" />}</span>
        </li>
    );
}
