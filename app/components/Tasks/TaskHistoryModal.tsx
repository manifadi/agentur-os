import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { Todo, Project } from '../../types';
import Checkbox from '../UI/Checkbox';
import Dialog from '../UI/Dialog';

interface TaskHistoryModalProps {
    projects: Project[];
    personalTodos: Todo[];
    onClose: () => void;
    onToggle: (id: string, status: boolean) => Promise<void>;
    onTaskClick?: (task: Todo) => void;
}

interface GroupedData {
    customerName: string;
    projects: {
        projectName: string;
        jobNumber: string;
        tasks: Todo[];
    }[];
}

export default function TaskHistoryModal({ projects, personalTodos, onClose, onToggle, onTaskClick }: TaskHistoryModalProps) {
    const { t: tr, i18n } = useTranslation();
    const [searchQuery, setSearchQuery] = useState('');

    const groupedTasks = useMemo(() => {
        const query = searchQuery.toLowerCase();
        const dataMap: { [customer: string]: { [project: string]: { name: string, job: string, tasks: Todo[] } } } = {};
        const personalList: Todo[] = [];

        // Process project tasks
        projects.forEach(proj => {
            const customerName = proj.clients?.name || '–';
            const projectName = proj.title;
            const jobNumber = proj.job_number;

            const completedInProj = proj.todos?.filter(t => t.is_done && (
                t.title.toLowerCase().includes(query) ||
                projectName.toLowerCase().includes(query) ||
                customerName.toLowerCase().includes(query)
            )) || [];

            if (completedInProj.length > 0) {
                if (!dataMap[customerName]) dataMap[customerName] = {};
                if (!dataMap[customerName][projectName]) {
                    dataMap[customerName][projectName] = { name: projectName, job: jobNumber, tasks: [] };
                }
                dataMap[customerName][projectName].tasks.push(...completedInProj);
            }
        });

        // Process personal tasks
        personalTodos.filter(t => t.is_done && t.title.toLowerCase().includes(query)).forEach(t => {
            personalList.push(t);
        });

        // Convert map to array and sort
        const sortedGroups: GroupedData[] = Object.keys(dataMap).sort().map(cust => ({
            customerName: cust,
            projects: Object.values(dataMap[cust]).map(p => ({
                projectName: p.name,
                jobNumber: p.job,
                tasks: p.tasks.sort((a, b) => b.id.localeCompare(a.id))
            })).sort((a, b) => a.projectName.localeCompare(b.projectName))
        }));

        return { groups: sortedGroups, personal: personalList.sort((a, b) => b.id.localeCompare(a.id)) };
    }, [projects, personalTodos, searchQuery]);

    const totalCount = groupedTasks.groups.reduce((acc, g) => acc + g.projects.reduce((pa, p) => pa + p.tasks.length, 0), 0) + groupedTasks.personal.length;

    const row = (todo: Todo) => (
        <div key={todo.id} className="group flex items-center gap-3 min-h-[44px] px-2 rounded-sm hover:bg-hover">
            <button type="button" onClick={() => onToggle(todo.id, true)} title={tr('tasks.markOpen')} aria-label={`${todo.title}: ${tr('tasks.markOpen')}`} className="p-1.5 -m-1.5 flex"><Checkbox checked size={18} /></button>
            <button type="button" onClick={() => onTaskClick?.(todo)} className="flex-1 min-w-0 self-stretch text-left truncate text-[14px] text-text-muted">{todo.title}</button>
            {todo.deadline && <span className="text-[12px] tabular-nums text-text-muted">{new Date(todo.deadline).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>}
        </div>
    );

    return (
        <Dialog title={`${tr('tasks.history')} (${totalCount})`} onClose={onClose} width={680} className="h-[60vh]">
            <div className="sticky top-0 z-10 pb-4 bg-surface">
                <div className="relative">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                    <input autoFocus className="input-field !pl-9" placeholder={tr('tasks.search')} aria-label={tr('tasks.search')} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                </div>
            </div>
            {!totalCount && <p className="py-16 text-center text-[13px] text-text-muted">{tr('tasks.noHistory')}</p>}
            {groupedTasks.groups.flatMap(g => g.projects.map(p => (
                <section key={`${g.customerName}-${p.jobNumber}`} className="mb-5">
                    <h3 className="px-2 py-2 text-[13px] text-text-muted"><span className="font-semibold text-text-primary">{p.projectName}</span> · {g.customerName}</h3>
                    {p.tasks.map(row)}
                </section>
            )))}
            {groupedTasks.personal.length > 0 && (
                <section>
                    <h3 className="px-2 py-2 text-[13px] font-semibold text-text-primary">{tr('tasks.private')}</h3>
                    {groupedTasks.personal.map(row)}
                </section>
            )}
        </Dialog>
    );
}
