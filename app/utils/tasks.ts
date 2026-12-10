import { Project, Todo } from '../types';
import { addDays, isoLocal, mondayOf, parseIsoLocal } from './date';

export interface Task extends Todo {
    project: Project | null;    // null = privat
    parent: Todo | null;
}

export const BUCKETS = ['overdue', 'today', 'week', 'later'] as const;
export type Bucket = typeof BUCKETS[number];

/** Projektaufgaben und private Aufgaben in einer Liste, die dringendste zuerst. */
export function collectTasks(projects: Project[], personal: Todo[], keep: (t: Todo, p: Project | null) => boolean): Task[] {
    const list: Task[] = [];
    const add = (todos: Todo[], project: Project | null) => {
        const byId = new Map(todos.map(t => [t.id, t]));
        for (const t of todos) {
            if (keep(t, project)) list.push({ ...t, project, parent: (t.parent_id && byId.get(t.parent_id)) || null });
        }
    };
    for (const p of projects) add(p.todos ?? [], p);
    add(personal, null);
    return list.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999')
        || (a.order_index ?? 0) - (b.order_index ?? 0)
        || (a.created_at || '').localeCompare(b.created_at || ''));
}

/** „Diese Woche" reicht bis Sonntag. Ohne Termin zählt eine Aufgabe zu „Später". */
export function bucketOf(deadline: string | null | undefined, today: Date): Bucket {
    if (!deadline) return 'later';
    const due = deadline.slice(0, 10);
    const now = isoLocal(today);
    if (due < now) return 'overdue';
    if (due === now) return 'today';
    return due <= isoLocal(addDays(mondayOf(today), 6)) ? 'week' : 'later';
}

/**
 * Neuer Termin, wenn eine Karte im Board in eine Spalte gezogen wird.
 * null = dort nicht ablegbar: überfällig macht man nichts, und am Sonntag hat
 * die Woche keinen Tag mehr übrig.
 */
export function dateForBucket(bucket: Bucket, today: Date): string | null {
    const monday = mondayOf(today);
    if (bucket === 'today') return isoLocal(today);
    if (bucket === 'later') return isoLocal(addDays(monday, 7));
    if (bucket === 'overdue' || today.getDay() === 0) return null;
    const friday = addDays(monday, 4);
    return isoLocal(isoLocal(friday) > isoLocal(today) ? friday : addDays(monday, 6));
}

/** „Heute", „Gestern", Wochentag für die nächsten Tage, sonst Datum. */
export function dueLabel(deadline: string, today: Date, lang: string, t: (key: string) => string): string {
    const due = parseIsoLocal(deadline);
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const days = Math.round((due.getTime() - start.getTime()) / 86400000);
    if (days === 0) return t('tasks.today');
    if (days === -1) return t('tasks.yesterday');
    if (days === 1) return t('tasks.tomorrow');
    if (days > 1 && days < 7) return due.toLocaleDateString(lang, { weekday: 'short' });
    return due.toLocaleDateString(lang, { day: 'numeric', month: 'short', ...(due.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
}

/** Das gerade getippte „@Person" oder „#Projekt" am Ende der Eingabe. */
export function activeToken(text: string): { kind: '@' | '#'; query: string; start: number } | null {
    const m = /(^|\s)([@#])([^\s@#]*)$/.exec(text);
    return m ? { kind: m[2] as '@' | '#', query: m[3].toLowerCase(), start: m.index + m[1].length } : null;
}
