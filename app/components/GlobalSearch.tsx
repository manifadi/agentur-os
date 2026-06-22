import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Briefcase, Users, User, FileText, X, Layout, CheckSquare, ChevronRight, Plus, Clock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Project, Client, Employee, Todo } from '../types';
import { supabase } from '../supabaseClient';
import { spaLinkClick } from '../lib/navlink';
import ClientLogo from './UI/ClientLogo';

export default function GlobalSearch() {
    const router = useRouter();
    const { projects, clients, employees, currentUser } = useApp();
    const [query, setQuery] = useState('');
    const [isOpen, setIsOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<{
        projects: Project[];
        clients: Client[];
        employees: Employee[];
        todos: Todo[];
        logs: any[];
    }>({ projects: [], clients: [], employees: [], todos: [], logs: [] });

    const wrapperRef = useRef<HTMLDivElement>(null);

    // Close on click outside or escape
    useEffect(() => {
        function handleKeydown(event: KeyboardEvent) {
            if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
                event.preventDefault();
                setIsOpen(prev => !prev);
            }
            if (event.key === 'Escape') {
                setIsOpen(false);
            }
        }

        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }

        const handleOpenSearch = () => setIsOpen(true);

        document.addEventListener("keydown", handleKeydown);
        document.addEventListener("mousedown", handleClickOutside);
        window.addEventListener("agentur-os-open-search", handleOpenSearch);
        return () => {
            document.removeEventListener("keydown", handleKeydown);
            document.removeEventListener("mousedown", handleClickOutside);
            window.removeEventListener("agentur-os-open-search", handleOpenSearch);
        };
    }, []);

    // Focus input when modal opens
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (isOpen) {
            setTimeout(() => inputRef.current?.focus(), 50);
        } else {
            setQuery('');
        }
    }, [isOpen]);

    // Search Logic
    useEffect(() => {
        if (!query.trim()) {
            setResults({ projects: [], clients: [], employees: [], todos: [], logs: [] });
            return;
        }

        const timer = setTimeout(async () => {
            setLoading(true);
            const lowerQuery = query.toLowerCase();

            // 1. Filter Clients
            const matchedClients = clients.filter(c =>
                c.name.toLowerCase().includes(lowerQuery)
            );

            // 2. Filter Projects (Title, JobNr, or Client name match)
            const matchedProjects = projects.filter(p =>
                p.title.toLowerCase().includes(lowerQuery) ||
                p.job_number.toLowerCase().includes(lowerQuery) ||
                matchedClients.some(c => c.id === p.client_id)
            );

            // 3. Filter Todos (assigned to current organization)
            const matchedTodos = (currentUser?.organization_id) ? (
                // We'd ideally fetch todos across internal/client projects or globally
                // If AppContext has all todos, we can filter them here.
                // For now, let's assume we can search by title in what we have.
                [] // Placeholder for more complex cross-project todo search if needed
            ) : [];

            // 4. Fetch Logs and Todos from Supabase
            let matchedLogs: any[] = [];
            let fetchedTodos: Todo[] = [];

            if (currentUser?.organization_id) {
                const [logsRes, todosRes] = await Promise.all([
                    supabase
                        .from('project_logs')
                        .select('*, projects(title)')
                        .eq('organization_id', currentUser.organization_id)
                        .or(`title.ilike.%${query}%,content.ilike.%${query}%`)
                        .limit(10),
                    supabase
                        .from('todos')
                        .select('*, projects(title)')
                        .eq('organization_id', currentUser.organization_id)
                        .ilike('title', `%${query}%`)
                        .limit(10)
                ]);

                if (logsRes.data) matchedLogs = logsRes.data;
                if (todosRes.data) fetchedTodos = todosRes.data.map(t => ({
                    ...t,
                    project_title: t.projects?.title
                }));
            }

            setResults({
                projects: matchedProjects,
                clients: matchedClients,
                employees: [],
                todos: fetchedTodos,
                logs: matchedLogs
            });
            setLoading(false);
        }, 300);

        return () => clearTimeout(timer);
    }, [query, projects, clients, currentUser]);

    const handleSelect = (path: string) => {
        setIsOpen(false);
        setQuery('');
        router.push(path);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4 backdrop-blur-sm bg-black/40 animate-in fade-in duration-200">
            <div
                className="relative w-full max-w-2xl bg-surface rounded-3xl shadow-2xl border border-default overflow-hidden animate-in zoom-in-95 duration-200"
                ref={wrapperRef}
            >
                {/* Search Input Area */}
                <div className="relative border-b border-default p-4 flex items-center gap-4 bg-surface">
                    <Search className="text-text-muted" size={24} strokeWidth={2.5} />
                    <input
                        ref={inputRef}
                        type="text"
                        className="flex-1 bg-transparent border-none text-xl outline-none placeholder:text-text-placeholder text-text-primary font-medium py-2"
                        placeholder="Suche nach Projekten, Kunden, Aufgaben..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    <div className="flex items-center gap-2">
                        {loading && <div className="w-5 h-5 border-2 border-accent-subtle border-t-accent rounded-full animate-spin" />}
                        <div className="bg-subtle border border-default text-[10px] font-bold text-text-muted px-2 py-1 rounded-lg shadow-sm tracking-widest uppercase">ESC</div>
                    </div>
                </div>

                {/* Results Area */}
                <div className="max-h-[60vh] overflow-y-auto p-2 scrollbar-none">
                    {query ? (
                        <div className="space-y-4 pb-4">
                            {/* CLIENTS */}
                            {results.clients.length > 0 && (
                                <section>
                                    <div className="px-3 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-2">
                                        <Briefcase size={12} /> Kunden
                                    </div>
                                    <div className="grid grid-cols-1 gap-1">
                                        {results.clients.map(c => (
                                            <a
                                                key={c.id}
                                                href={`/clients/${c.id}`}
                                                onClick={(e) => spaLinkClick(e, () => handleSelect(`/clients/${c.id}`))}
                                                className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                            >
                                                <ClientLogo src={c.logo_url} name={c.name} size={40} rounded="rounded-full" />
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-bold text-text-primary group-hover:text-accent transition truncate">{c.name}</div>
                                                    <div className="text-[10px] text-text-muted truncate tracking-wide">KUNDE • {c.address || 'Keine Adresse'}</div>
                                                </div>
                                                <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent opacity-0 group-hover:opacity-100 transition-all -translate-x-2 group-hover:translate-x-0" />
                                            </a>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* PROJECTS */}
                            {results.projects.length > 0 && (
                                <section>
                                    <div className="px-3 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-2">
                                        <Layout size={12} /> Projekte
                                    </div>
                                    <div className="grid grid-cols-1 gap-1">
                                        {results.projects.map(p => (
                                            <a
                                                key={p.id}
                                                href={`/projekte/${p.id}`}
                                                onClick={(e) => spaLinkClick(e, () => handleSelect(`/projekte/${p.id}`))}
                                                className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                            >
                                                <div className="w-10 h-10 rounded-xl bg-accent-subtle/50 flex items-center justify-center text-accent border border-accent/20 group-hover:bg-accent group-hover:text-accent-text transition-all shadow-sm">
                                                    <Layout size={20} />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-bold text-text-primary group-hover:text-accent transition truncate">{p.title}</div>
                                                    <div className="text-[10px] text-text-muted truncate tracking-widest font-mono">{p.job_number} • {p.status}</div>
                                                </div>
                                                <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent opacity-0 group-hover:opacity-100 transition-all -translate-x-2 group-hover:translate-x-0" />
                                            </a>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* TODOS */}
                            {results.todos.length > 0 && (
                                <section>
                                    <div className="px-3 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-2">
                                        <CheckSquare size={12} /> Aufgaben
                                    </div>
                                    <div className="grid grid-cols-1 gap-1">
                                        {results.todos.map(t => (
                                            <a
                                                key={t.id}
                                                href={t.project_id ? `/projekte/${t.project_id}?highlight_task_id=${t.id}` : `/aufgaben?task_id=${t.id}`}
                                                onClick={(e) => spaLinkClick(e, () => handleSelect(t.project_id ? `/projekte/${t.project_id}?highlight_task_id=${t.id}` : `/aufgaben?task_id=${t.id}`))}
                                                className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                            >
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all shadow-sm ${t.is_done ? 'bg-green-500/10 text-green-500 border-green-500/20' : 'bg-orange-500/10 text-orange-500 border-orange-500/20'}`}>
                                                    <CheckSquare size={20} />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className={`font-bold transition truncate ${t.is_done ? 'text-text-muted line-through' : 'text-text-primary group-hover:text-accent'}`}>{t.title}</div>
                                                    <div className="text-[10px] text-text-muted truncate tracking-widest uppercase">
                                                        {t.project_title || 'Private Aufgabe'}
                                                    </div>
                                                </div>
                                                <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent opacity-0 group-hover:opacity-100 transition-all -translate-x-2 group-hover:translate-x-0" />
                                            </a>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* LOGS */}
                            {results.logs.length > 0 && (
                                <section>
                                    <div className="px-3 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest flex items-center gap-2">
                                        <FileText size={12} /> Logbucheinträge
                                    </div>
                                    <div className="grid grid-cols-1 gap-1">
                                        {results.logs.map(l => (
                                            <a
                                                key={l.id}
                                                href={`/projekte/${l.project_id}`}
                                                onClick={(e) => spaLinkClick(e, () => handleSelect(`/projekte/${l.project_id}`))}
                                                className="flex flex-col gap-1 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                            >
                                                <div className="flex justify-between items-center">
                                                    <div className="font-bold text-text-primary group-hover:text-accent transition truncate">{l.title}</div>
                                                    <div className="text-[10px] text-text-muted tracking-wider uppercase font-bold">{new Date(l.entry_date).toLocaleDateString()}</div>
                                                </div>
                                                <div className="text-xs text-text-secondary line-clamp-2">{l.content}</div>
                                                <div className="text-[10px] text-accent font-bold uppercase tracking-widest mt-1">PROJEKT • {l.projects?.title}</div>
                                            </a>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* Fallback Empty */}
                            {results.projects.length === 0 && results.clients.length === 0 && results.todos.length === 0 && results.logs.length === 0 && !loading && (
                                <div className="py-12 text-center">
                                    <div className="text-text-muted mb-2"><Search size={40} className="mx-auto" /></div>
                                    <p className="text-text-secondary font-medium">Keine Ergebnisse für "{query}"</p>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="py-8 scrollbar-none">
                            <div className="px-3 py-2 text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">Vorschläge</div>
                            <div className="grid grid-cols-1 gap-1">
                                <a
                                    href="/uebersicht?action=create"
                                    onClick={(e) => spaLinkClick(e, () => handleSelect('/uebersicht?action=create'))}
                                    className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-text-primary text-surface flex items-center justify-center shadow-default group-hover:scale-110 transition-transform">
                                        <Plus size={20} />
                                    </div>
                                    <div className="flex-1">
                                        <div className="font-bold text-text-primary group-hover:text-accent transition">Neues Projekt erstellen</div>
                                        <div className="text-[10px] text-text-muted uppercase tracking-widest">Schnellaktion</div>
                                    </div>
                                    <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent" />
                                </a>
                                <a
                                    href="/zeiterfassung"
                                    onClick={(e) => spaLinkClick(e, () => handleSelect('/zeiterfassung'))}
                                    className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-accent text-accent-text flex items-center justify-center shadow-default group-hover:scale-110 transition-transform">
                                        <Clock size={20} />
                                    </div>
                                    <div className="flex-1">
                                        <div className="font-bold text-text-primary group-hover:text-accent transition">Zeit erfassen</div>
                                        <div className="text-[10px] text-text-muted uppercase tracking-widest">Stundeneintrag hinzufügen</div>
                                    </div>
                                    <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent" />
                                </a>
                                <a
                                    href="/aufgaben"
                                    onClick={(e) => spaLinkClick(e, () => handleSelect('/aufgaben'))}
                                    className="flex items-center gap-4 p-3 hover:bg-hover rounded-2xl group transition-all text-left cursor-pointer"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-default group-hover:scale-110 transition-transform">
                                        <CheckSquare size={20} />
                                    </div>
                                    <div className="flex-1">
                                        <div className="font-bold text-text-primary group-hover:text-accent transition">Meine Aufgaben</div>
                                        <div className="text-[10px] text-text-muted uppercase tracking-widest">To-Do Liste öffnen</div>
                                    </div>
                                    <ChevronRight size={16} className="text-text-muted/50 group-hover:text-accent" />
                                </a>
                            </div>

                            <div className="mt-8 flex items-center justify-center gap-6">
                                <div className="flex items-center gap-2 text-[10px] text-text-muted font-bold uppercase tracking-widest">
                                    <span className="bg-subtle px-2 py-1 rounded-lg border border-default">Enter</span> wählen
                                </div>
                                <div className="flex items-center gap-2 text-[10px] text-text-muted font-bold uppercase tracking-widest">
                                    <span className="bg-subtle px-2 py-1 rounded-lg border border-default">ESC</span> schließen
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Tip */}
                <div className="bg-subtle p-4 border-t border-default flex justify-center">
                    <p className="text-[10px] text-text-muted font-bold uppercase tracking-[0.2em]">Vela • Spotlight Search</p>
                </div>
            </div>
        </div>
    );
}
