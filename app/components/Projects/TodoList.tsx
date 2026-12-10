import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { closestCenter, DndContext, DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Employee, Todo } from '../../types';
import { SortableTodoItem } from './SortableTodoItem';

interface TodoListProps {
    todos: Todo[];
    employees: Employee[];
    // false = nicht angelegt, die Eingabe bleibt dann stehen.
    onAdd: (title: string, assigneeId: string | null, deadline: string | null, orderIndex: number) => Promise<boolean>;
    onToggle: (id: string, currentStatus: boolean) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onReorder: (newTodos: Todo[]) => Promise<void>;
    onTaskClick?: (task: Todo) => void;
    highlightId?: string | null;
}

export default function TodoList({ todos, employees, onAdd, onToggle, onDelete, onReorder, onTaskClick, highlightId }: TodoListProps) {
    const { t } = useTranslation();
    const [title, setTitle] = useState('');
    const [assignee, setAssignee] = useState('');
    const [deadline, setDeadline] = useState('');
    const [busy, setBusy] = useState(false);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const sorted = useMemo(() => [...todos].sort((a, b) => (a.order_index || 0) - (b.order_index || 0)), [todos]);
    const top = sorted.filter(x => !x.parent_id);

    const create = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || busy) return;
        setBusy(true);
        const ok = await onAdd(title.trim(), assignee || null, deadline || null, Math.max(0, ...todos.map(x => x.order_index || 0)) + 1);
        setBusy(false);
        if (ok) { setTitle(''); setDeadline(''); }
    };

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return;
        const from = sorted.findIndex(x => x.id === active.id);
        const to = sorted.findIndex(x => x.id === over.id);
        if (from !== -1 && to !== -1) onReorder(arrayMove(sorted, from, to));
    };

    // Abhaken wirkt sofort, gespeichert wird nach 3 Sekunden: so lässt es sich mit einem Klick zurücknehmen.
    const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
    const [pending, setPending] = useState<string[]>([]);
    const toggleRef = useRef(onToggle);
    toggleRef.current = onToggle;
    useEffect(() => () => {
        Object.entries(timers.current).forEach(([id, timer]) => { clearTimeout(timer); toggleRef.current(id, false); });
        timers.current = {};
    }, []);

    const toggle = (todo: Todo) => {
        const release = () => { delete timers.current[todo.id]; setPending(prev => prev.filter(id => id !== todo.id)); };
        if (timers.current[todo.id]) { clearTimeout(timers.current[todo.id]); release(); return; }
        if (todo.is_done) { onToggle(todo.id, true); return; }
        setPending(prev => [...prev, todo.id]);
        timers.current[todo.id] = setTimeout(() => { toggleRef.current(todo.id, false); release(); }, 3000);
    };

    return (
        <section className="card">
            <form onSubmit={create} className="flex flex-wrap items-center gap-2 px-7 py-5">
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('tasks.newTask')} aria-label={t('tasks.newTask')} className="input-field flex-1 !w-auto min-w-[220px]" />
                <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} aria-label={t('tasks.due')} className="input-field !w-40" />
                <select value={assignee} onChange={e => setAssignee(e.target.value)} aria-label={t('tasks.assignee')} className="input-field !w-44">
                    <option value="">{t('tasks.nobody')}</option>
                    {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
                <button type="submit" disabled={!title.trim() || busy} className="btn-dark disabled:opacity-40">{t('tasks.create')}</button>
            </form>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={top.map(x => x.id)} strategy={verticalListSortingStrategy}>
                    {top.map(todo => (
                        <SortableTodoItem
                            key={todo.id} todo={todo} done={todo.is_done || pending.includes(todo.id)} highlighted={highlightId === todo.id}
                            subtasks={todos.filter(x => x.parent_id === todo.id)}
                            onToggle={() => toggle(todo)} onDelete={() => onDelete(todo.id)} onOpen={() => onTaskClick?.(todo)}
                        />
                    ))}
                </SortableContext>
            </DndContext>
        </section>
    );
}
