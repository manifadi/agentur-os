import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { supabase } from '../supabaseClient';
import { Todo } from '../types';

/**
 * Abhaken, Ändern und Löschen von Aufgaben.
 *
 * Abhaken wird sofort gespeichert. Die Aufgabe bleibt bis zum Verlassen der
 * Seite durchgestrichen sichtbar, ein zweiter Klick macht es rückgängig.
 */
export function useTaskActions() {
    const { t } = useTranslation();
    const { fetchData } = useApp();
    const [touched, setTouched] = useState<Record<string, boolean>>({});

    const isDone = (task: Todo) => touched[task.id] ?? task.is_done;
    /** Offen oder in dieser Sitzung abgehakt. */
    const isListed = (task: Todo) => !task.is_done || task.id in touched;

    const toggle = async (task: Todo) => {
        const before = isDone(task);
        setTouched(s => ({ ...s, [task.id]: !before }));
        const { error } = await supabase.from('todos').update({ is_done: !before }).eq('id', task.id);
        if (error) {
            setTouched(s => ({ ...s, [task.id]: before }));
            toast.error(t('tasks.saveError'));
            return;
        }
        fetchData();
    };

    const update = async (id: string, patch: Partial<Todo>): Promise<Todo | null> => {
        const { data, error } = await supabase.from('todos').update(patch).eq('id', id).select('*, employees(id, initials, name, avatar_url)').single();
        if (error) { toast.error(t('tasks.saveError')); return null; }
        if (typeof patch.is_done === 'boolean') setTouched(s => ({ ...s, [id]: patch.is_done! }));
        fetchData();
        return data as Todo;
    };

    const remove = async (id: string): Promise<boolean> => {
        const { error } = await supabase.from('todos').delete().eq('id', id);
        if (error) { toast.error(t('tasks.deleteError')); return false; }
        fetchData();
        return true;
    };

    return { isDone, isListed, toggle, update, remove };
}
export type TaskActions = ReturnType<typeof useTaskActions>;
