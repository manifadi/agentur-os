import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Employee, Todo } from '../../types';
import { BUCKETS, Bucket, Task, bucketOf, dateForBucket } from '../../utils/tasks';
import UserAvatar from '../UI/UserAvatar';
import { Due, TaskCheck, TaskExtras } from './TaskRow';

/** Aufgaben nach Fälligkeit. Karte in eine andere Spalte ziehen ändert den Termin. */
export default function TaskBoard({ groups, employees, isDone, onToggle, onOpen, onMove }: {
    groups: Record<Bucket, Task[]>;
    employees: Employee[];
    isDone: (t: Todo) => boolean;
    onToggle: (t: Task) => void;
    onOpen: (t: Task) => void;
    onMove: (t: Task, deadline: string) => void;
}) {
    const { t } = useTranslation();
    const [dragged, setDragged] = useState<string | null>(null);
    const [over, setOver] = useState<Bucket | null>(null);
    const today = new Date();

    const drop = (bucket: Bucket) => {
        const task = BUCKETS.flatMap(b => groups[b]).find(x => x.id === dragged);
        const deadline = dateForBucket(bucket, today);
        setDragged(null); setOver(null);
        if (task && deadline && bucketOf(task.deadline, today) !== bucket) onMove(task, deadline);
    };

    return (
        <div className="flex gap-4 overflow-x-auto pb-4 items-start">
            {BUCKETS.filter(b => b !== 'overdue' || groups.overdue.length > 0).map(bucket => {
                const droppable = !!dateForBucket(bucket, today);
                return (
                    <section
                        key={bucket}
                        onDragOver={e => { if (droppable) { e.preventDefault(); setOver(bucket); } }}
                        onDragLeave={() => setOver(null)}
                        onDrop={() => drop(bucket)}
                        className={`w-[290px] shrink-0 rounded-2xl p-2 min-h-[160px] transition-colors ${over === bucket ? 'bg-hover' : ''}`}
                    >
                        <h2 className={`flex items-center gap-2 px-2 pt-1 pb-3 text-[13px] font-semibold ${bucket === 'overdue' ? 'text-danger-text' : 'text-text-primary'}`}>
                            {t(`tasks.bucket.${bucket}`)} <span className="font-normal text-text-muted">{groups[bucket].length}</span>
                        </h2>
                        <div className="space-y-2">
                            {groups[bucket].map(task => {
                                const done = isDone(task);
                                const person = employees.find(e => e.id === task.assigned_to);
                                return (
                                    <article
                                        key={task.id} draggable onClick={() => onOpen(task)}
                                        onDragStart={() => setDragged(task.id)} onDragEnd={() => { setDragged(null); setOver(null); }}
                                        className={`card p-4 cursor-grab active:cursor-grabbing ${dragged === task.id ? 'opacity-40' : ''}`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <span className="pt-0.5"><TaskCheck done={done} onClick={() => onToggle(task)} /></span>
                                            <button type="button" onClick={e => { e.stopPropagation(); onOpen(task); }} className={`text-left text-[14px] leading-snug min-w-0 break-words ${done ? 'text-text-placeholder line-through' : 'text-text-primary'}`}>
                                                {task.title}
                                            </button>
                                        </div>
                                        <p className="mt-1 ml-[30px] text-[12px] text-text-muted truncate">{task.project?.title ?? t('tasks.private')}</p>
                                        <div className="flex items-center gap-2 mt-3 ml-[30px] h-6 text-[12px]">
                                            <Due task={task} done={done} />
                                            <TaskExtras task={task} />
                                            {person && <UserAvatar src={person.avatar_url} name={person.name} initials={person.initials} size="xs" className="ml-auto" />}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
