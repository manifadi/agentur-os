import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { TaskActions } from '../../hooks/useTaskActions';
import { Todo } from '../../types';
import ConfirmModal from '../Modals/ConfirmModal';
import TaskDetailSidebar from './TaskDetailSidebar';

/** Aufgabe im Detail, samt Nachfrage vor dem Löschen. */
export default function TaskPanel({ task, onChange, actions }: {
    task: Todo | null;
    onChange: (task: Todo | null) => void;
    actions: TaskActions;
}) {
    const { t } = useTranslation();
    const { employees, projects, fetchData } = useApp();
    const [deleting, setDeleting] = useState(false);
    // Beim Schließen wird noch gespeichert: Die Antwort darf das Panel nicht wieder öffnen.
    const openId = useRef<string | null>(null);
    useEffect(() => { openId.current = task?.id ?? null; return () => { openId.current = null; }; }, [task?.id]);
    if (!task) return null;

    return (
        <>
            <TaskDetailSidebar
                task={task} employees={employees} projects={projects}
                onClose={() => onChange(null)} onTaskClick={onChange} onRefresh={fetchData}
                onUpdate={async (id, patch) => { const saved = await actions.update(id, patch); if (saved && id === openId.current) onChange(saved); }}
                onDelete={async () => setDeleting(true)}
            />
            <ConfirmModal
                isOpen={deleting} type="danger"
                title={t('tasks.deleteTitle')} message={t('tasks.deleteText', { title: task.title })}
                confirmText={t('common.delete')} cancelText={t('common.cancel')}
                onConfirm={async () => { setDeleting(false); if (await actions.remove(task.id)) onChange(null); }}
                onCancel={() => setDeleting(false)}
            />
        </>
    );
}
