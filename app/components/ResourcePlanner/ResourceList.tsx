import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, Plus, Search, X, Home } from 'lucide-react';
import { Employee, Project, Client, ResourceAllocation, AllocationRow, Absence, AbsenceType, ABSENCE_TYPE_COLOR, ABSENCE_TYPE_LABEL } from '../../types';
import UserAvatar from '../UI/UserAvatar';
import AbsenceIcon from '../Absences/AbsenceIcon';
import { isDateCovered } from '../../utils/absences';
import { projectColor } from '../../utils/projectColor';
import { ALLOCATION_STATUS_OPTIONS, STATUS_CONFIG, getStatusConfig, dayCapacity } from './shared';

// Einzige Ressourcenplan-Ansicht: Struktur der ehemaligen Tabelle (volle Breite,
// Zeilen untereinander), Inhalt/Feinheiten der ehemaligen Karten (Farb-Bubble
// pro Projekt, Notizfeld). Pro Zeile: Bubble → Projekt(+Jobnr/Kunde) → Notizen
// → Status → Zeiteintragungen Mo–Fr → Summe.

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const;
const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];

// Gemeinsame Spaltenbreiten — Header, Zeilen und Add-Zeile bleiben so exakt ausgerichtet.
const COL = {
    bubble: 'w-2',
    project: 'w-56 shrink-0',
    status: 'w-40 shrink-0',
    day: 'w-9 shrink-0',
    sum: 'w-12 shrink-0',
    delete: 'w-6 shrink-0',
};

function dateForDay(weekStart: string, dayIdx: number): string {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + dayIdx);
    return d.toISOString().slice(0, 10);
}

function buildAbsenceMap(employeeId: string, weekStart: string | undefined, absences: Absence[]): (Absence | null)[] {
    const out: (Absence | null)[] = [null, null, null, null, null];
    if (!weekStart) return out;
    const monday = new Date(weekStart);
    const priority: Record<AbsenceType, number> = { vacation: 0, unpaid_vacation: 1, zeitausgleich: 2, sick: 3, other: 4, home_office: 5 };
    for (let i = 0; i < 5; i++) {
        const day = new Date(monday);
        day.setDate(monday.getDate() + i);
        const dayAbsences = absences.filter(a =>
            a.employee_id === employeeId && a.status === 'approved' && isDateCovered(day, a)
        );
        if (dayAbsences.length === 0) continue;
        dayAbsences.sort((a, b) => priority[a.type] - priority[b.type]);
        out[i] = dayAbsences[0];
    }
    return out;
}

// ─── Debounced text input (Notizen) ────────────────────────────────────────────
function DebouncedInput({ initialValue, onSave, placeholder, className }: {
    initialValue: string; onSave: (val: string) => void; placeholder?: string; className?: string;
}) {
    const [local, setLocal] = useState(initialValue);
    const timer = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => { setLocal(initialValue); }, [initialValue]);

    const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setLocal(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (v !== initialValue) onSave(v); }, 1500);
    };
    const onBlur = () => {
        if (timer.current) clearTimeout(timer.current);
        if (local !== initialValue) onSave(local);
    };

    return (
        <input
            type="text"
            className={className}
            value={local}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
        />
    );
}

// ─── Stunden-Zelle mit Hover +/- ────────────────────────────────────────────────
function HourChip({ day, value, onSave }: { day: string; value: number; onSave: (v: number) => void }) {
    const inputRef = useRef<HTMLInputElement>(null);

    const step = (delta: number) => {
        const cur = parseFloat(inputRef.current?.value || '0') || value;
        const next = Math.max(0, Math.min(24, Math.round((cur + delta) * 2) / 2));
        if (inputRef.current) inputRef.current.value = next > 0 ? String(next) : '';
        if (next !== value) onSave(next);
    };

    return (
        <div className={`relative h-8 flex items-center justify-center group/cell rounded-lg ${value > 0 ? 'bg-subtle' : ''}`}>
            <button
                className="absolute left-0 text-[10px] leading-none text-text-muted/50 hover:text-accent opacity-0 group-hover/cell:opacity-100 transition-opacity z-10 select-none font-bold"
                onMouseDown={e => { e.preventDefault(); step(-0.5); }}
                tabIndex={-1}
            >−</button>
            <input
                ref={inputRef}
                key={`${day}-${value}`}
                type="number"
                min="0" max="24" step="0.5"
                className={`appearance-none w-9 h-full text-center bg-transparent focus:bg-accent/10 focus:outline-none rounded-lg font-bold text-[11px] transition-colors ${value > 0 ? 'text-text-primary' : 'text-text-placeholder/50'}`}
                defaultValue={value || ''}
                placeholder="—"
                onBlur={e => { const v = parseFloat(e.target.value) || 0; if (v !== value) onSave(v); }}
                onKeyDown={e => { if (e.key === 'Tab' || e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
            <button
                className="absolute right-0 text-[10px] leading-none text-text-muted/50 hover:text-accent opacity-0 group-hover/cell:opacity-100 transition-opacity z-10 select-none font-bold"
                onMouseDown={e => { e.preventDefault(); step(0.5); }}
                tabIndex={-1}
            >+</button>
        </div>
    );
}

// ─── Eine Zuweisungs-Zeile ──────────────────────────────────────────────────────
function AllocationListRow({ alloc, absenceMap, onUpdate, onDelete }: {
    alloc: ResourceAllocation;
    absenceMap: (Absence | null)[];
    onUpdate: (id: string, field: string, value: any) => Promise<void>;
    onDelete: (id: string) => void;
}) {
    const sc = getStatusConfig(alloc.allocation_status);
    const rowTotal = DAYS.reduce((s, d) => s + ((alloc as any)[d] || 0), 0);

    return (
        <div className="flex items-center gap-3 px-4 py-2 border-b border-default hover:bg-hover/40 group transition-colors">
            <span className={`h-2 rounded-full shrink-0 ${COL.bubble} ${projectColor(alloc.project_id)}`} />

            <div className={`${COL.project} min-w-0`}>
                <div className="text-[12px] font-semibold text-text-primary truncate leading-tight">
                    {alloc.projects?.title || '—'}
                </div>
                {(alloc.projects?.clients?.name || alloc.projects?.job_number) && (
                    <div className="text-[10px] text-text-muted truncate leading-tight mt-0.5">
                        {alloc.projects?.clients?.name && <span>{alloc.projects.clients.name}</span>}
                        {alloc.projects?.clients?.name && alloc.projects?.job_number && <span className="opacity-40 mx-1">·</span>}
                        {alloc.projects?.job_number && <span className="font-mono opacity-70">{alloc.projects.job_number}</span>}
                    </div>
                )}
            </div>

            <DebouncedInput
                className="flex-1 min-w-[140px] text-[11px] text-text-secondary bg-transparent outline-none placeholder:text-text-placeholder focus:text-text-primary transition-colors"
                placeholder="Aufgabe beschreiben..."
                initialValue={alloc.task_description || ''}
                onSave={val => onUpdate(alloc.id, 'task_description', val)}
            />

            <select
                className={`${COL.status} appearance-none px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer outline-none text-center truncate ${sc.badge}`}
                value={alloc.allocation_status || 'Geplant'}
                onChange={e => onUpdate(alloc.id, 'allocation_status', e.target.value)}
            >
                {ALLOCATION_STATUS_OPTIONS.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
            </select>

            <div className="flex items-center gap-1 shrink-0">
                {DAYS.map((day, i) => {
                    const dayAbsence = absenceMap[i];
                    return (
                        <div key={day} className={COL.day} title={dayAbsence ? ABSENCE_TYPE_LABEL[dayAbsence.type] : undefined}
                            style={dayAbsence ? { background: ABSENCE_TYPE_COLOR[dayAbsence.type].bg, borderRadius: 8 } : undefined}>
                            <HourChip day={day} value={(alloc as any)[day] || 0} onSave={v => onUpdate(alloc.id, day, v)} />
                        </div>
                    );
                })}
            </div>

            <span className={`${COL.sum} text-center text-[11px] tabular-nums ${rowTotal > 0 ? 'font-bold text-text-primary' : 'text-text-placeholder opacity-40'}`}>
                {rowTotal > 0 ? rowTotal : '—'}
            </span>

            <button
                onClick={() => onDelete(alloc.id)}
                className={`${COL.delete} flex items-center justify-center text-text-muted hover:text-danger transition-colors opacity-0 group-hover:opacity-100`}
            >
                <Trash2 size={12} />
            </button>
        </div>
    );
}

// ─── Zeile: neuen Eintrag hinzufügen ────────────────────────────────────────────
function AddListRow({ employeeId, projects, allClients, onCreate }: {
    employeeId: string;
    projects: Project[];
    allClients: Client[];
    onCreate: (uid: string, data: any) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const selRef = useRef(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const [menuRect, setMenuRect] = useState<{ left: number; top: number; width: number } | null>(null);
    const updateRect = () => {
        const el = inputRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const width = 384;
        const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12));
        setMenuRect({ left, top: r.bottom + 4, width });
    };

    useEffect(() => {
        if (!open) return;
        updateRect();
        const handler = () => updateRect();
        window.addEventListener('scroll', handler, true);
        window.addEventListener('resize', handler);
        return () => {
            window.removeEventListener('scroll', handler, true);
            window.removeEventListener('resize', handler);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const filtered = useMemo(() => {
        if (query.length < 1) return [];
        const q = query.toLowerCase();
        return projects
            .filter(p => p.job_number && (
                p.title.toLowerCase().includes(q) ||
                p.job_number.toLowerCase().includes(q) ||
                p.clients?.name?.toLowerCase().includes(q)
            ))
            .slice(0, 7);
    }, [query, projects]);

    const select = (proj: Project) => {
        selRef.current = true;
        onCreate(employeeId, { type: 'existing', projectId: proj.id });
        setQuery('');
        setOpen(false);
        setTimeout(() => { selRef.current = false; inputRef.current?.focus(); }, 200);
    };

    const handleBlur = () => {
        setTimeout(() => {
            setOpen(false);
            if (selRef.current) return;
            if (!query.trim()) { setExpanded(false); return; }
            const exact = projects.find(p => p.job_number && p.title.toLowerCase() === query.trim().toLowerCase());
            if (exact) {
                onCreate(employeeId, { type: 'existing', projectId: exact.id });
                setQuery('');
            } else {
                setShowModal(true);
            }
        }, 250);
    };

    const cancel = () => { setExpanded(false); setQuery(''); setOpen(false); };

    if (!expanded) {
        return (
            <button
                className="w-full flex items-center gap-1.5 px-4 py-2 text-[11px] text-text-placeholder hover:text-accent hover:bg-accent-subtle/10 transition-colors text-left border-b border-default"
                onClick={() => { setExpanded(true); setTimeout(() => inputRef.current?.focus(), 50); }}
            >
                <Plus size={11} className="shrink-0" />
                Eintrag hinzufügen
            </button>
        );
    }

    return (
        <>
            <div className="flex items-center gap-2 px-4 h-10 border-b border-default bg-accent-subtle/5 relative">
                <Search size={11} className="text-accent shrink-0" />
                <input
                    ref={inputRef}
                    className="flex-1 bg-transparent focus:outline-none text-[11px] text-text-primary placeholder:text-text-placeholder font-medium"
                    placeholder="Projekt suchen oder neu anlegen..."
                    value={query}
                    onChange={e => { setQuery(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    onBlur={handleBlur}
                    onKeyDown={e => { if (e.key === 'Escape') cancel(); }}
                />
                <button
                    className="text-text-muted hover:text-text-secondary text-[10px] flex items-center gap-1 opacity-60 hover:opacity-100 transition-opacity shrink-0"
                    onMouseDown={e => e.preventDefault()}
                    onClick={cancel}
                >
                    <X size={10} /> Abbrechen
                </button>

                {open && query.length >= 1 && menuRect && createPortal(
                    <div
                        className="fixed bg-surface shadow-xl border border-default rounded-xl z-[120] overflow-hidden"
                        style={{ left: menuRect.left, top: menuRect.top, width: menuRect.width }}
                    >
                        {filtered.map(proj => (
                            <button
                                key={proj.id}
                                className="w-full text-left px-3 py-2 hover:bg-hover border-b border-default last:border-none flex flex-col gap-0.5"
                                onMouseDown={() => select(proj)}
                            >
                                <span className="text-[11px] font-semibold text-text-primary truncate">{proj.title}</span>
                                <div className="flex items-center gap-2">
                                    <span className="text-[9px] font-mono text-text-muted">{proj.job_number}</span>
                                    {proj.clients?.name && <span className="text-[9px] text-text-muted">{proj.clients.name}</span>}
                                </div>
                            </button>
                        ))}
                        {filtered.length === 0 && (
                            <div className="px-3 py-2.5 text-[10px] text-text-muted italic flex items-center gap-1.5">
                                <Plus size={10} className="opacity-60" />
                                Neu anlegen: „{query}"
                            </div>
                        )}
                    </div>,
                    document.body,
                )}
            </div>

            {showModal && (
                <NewProjectModal
                    projectTitle={query}
                    allClients={allClients}
                    onSave={clientName => {
                        setShowModal(false);
                        onCreate(employeeId, { type: 'new', clientName, projectTitle: query });
                        setQuery('');
                        setTimeout(() => inputRef.current?.focus(), 300);
                    }}
                    onCancel={() => { setShowModal(false); cancel(); }}
                />
            )}
        </>
    );
}

// ─── Neues-Projekt-Modal ────────────────────────────────────────────────────────
function NewProjectModal({ projectTitle, allClients, onSave, onCancel }: {
    projectTitle: string;
    allClients: Client[];
    onSave: (clientName: string) => void;
    onCancel: () => void;
}) {
    const [localClient, setLocalClient] = useState('');
    const [clientOpen, setClientOpen] = useState(false);

    const filtered = useMemo(() => {
        if (!localClient) return [];
        return allClients.filter(c => c.name.toLowerCase().includes(localClient.toLowerCase())).slice(0, 5);
    }, [localClient, allClients]);

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-surface rounded-2xl shadow-2xl border border-default p-8 w-full max-w-sm m-4 animate-in zoom-in-95 duration-200">
                <h3 className="text-xl font-bold mb-1 text-text-primary">Neues Projekt anlegen</h3>
                <p className="text-sm text-text-secondary mb-6 leading-relaxed">Die Jobnummer wird automatisch vergeben.</p>

                <div className="space-y-4">
                    <div>
                        <label className="block text-[10px] font-bold text-text-muted mb-1.5 uppercase tracking-wider">Projekttitel</label>
                        <div className="w-full border border-default rounded-xl px-4 py-2.5 text-sm text-text-secondary bg-subtle font-medium truncate">
                            {projectTitle || '—'}
                        </div>
                    </div>
                    <div className="relative">
                        <label className="block text-[10px] font-bold text-text-muted mb-1.5 uppercase tracking-wider">Kunde</label>
                        <input
                            autoFocus
                            className="appearance-none w-full border border-default rounded-xl px-4 py-2.5 text-sm text-text-primary bg-subtle focus:ring-2 focus:ring-accent focus:border-accent outline-none transition-all"
                            placeholder="Kunden suchen oder neu anlegen..."
                            value={localClient}
                            onChange={e => { setLocalClient(e.target.value); setClientOpen(true); }}
                            onFocus={() => setClientOpen(true)}
                        />
                        {clientOpen && filtered.length > 0 && (
                            <div className="absolute top-full left-0 w-full bg-surface shadow-xl border border-default rounded-xl mt-1 z-50 overflow-hidden">
                                {filtered.map(c => (
                                    <button key={c.id} className="w-full text-left px-4 py-2 hover:bg-hover border-b border-default last:border-none text-sm text-text-primary font-medium" onClick={() => { setLocalClient(c.name); setClientOpen(false); }}>
                                        {c.name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex justify-end gap-3 mt-8">
                    <button onClick={onCancel} className="px-5 py-2.5 text-sm font-bold text-text-secondary hover:bg-hover rounded-xl transition-colors">Abbrechen</button>
                    <button
                        onClick={() => onSave(localClient)}
                        disabled={!localClient.trim()}
                        className="px-6 py-2.5 text-sm font-bold bg-text-primary text-surface hover:opacity-90 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
                    >
                        Anlegen
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Mitarbeiter-Gruppe (Header + Zeilen + Add-Zeile) ──────────────────────────
function EmployeeGroup({ row, projects, allClients, absences, weekStart, onToggleHomeoffice, onUpdateAllocation, onCreateAllocation, onDeleteAllocation }: {
    row: AllocationRow;
    projects: Project[];
    allClients: Client[];
    absences: Absence[];
    weekStart?: string;
    onToggleHomeoffice?: (employeeId: string, isoDate: string, existing: Absence | null) => Promise<void>;
    onUpdateAllocation: (id: string, field: string, value: any) => Promise<void>;
    onCreateAllocation: (uid: string, data: any) => Promise<void>;
    onDeleteAllocation: (id: string) => void;
}) {
    const dayTotals = DAYS.map(d => row.allocations.reduce((s, a) => s + ((a as any)[d] || 0), 0));
    const empTotal = dayTotals.reduce((s, v) => s + v, 0);
    const dayCaps = DAYS.map((_, i) => dayCapacity(row.employee, i));
    const weekCap = dayCaps.reduce((s, v) => s + v, 0);
    const anyDayOver = dayTotals.some((t, i) => t > dayCaps[i]);
    const empOver = anyDayOver || empTotal > weekCap;
    const absenceMap = buildAbsenceMap(row.employee.id, weekStart, absences);

    const handleHomeofficeFor = (i: number, existing: Absence | null) => {
        if (!onToggleHomeoffice || !weekStart) return;
        onToggleHomeoffice(row.employee.id, dateForDay(weekStart, i), existing);
    };

    return (
        <div>
            {/* ── Mitarbeiter-Header ── */}
            <div className="flex items-center gap-3 px-4 pt-2.5 pb-2" style={{ background: 'var(--bg-subtle)', borderTop: '1px solid var(--border-default)' }}>
                <UserAvatar src={row.employee.avatar_url} name={row.employee.name} initials={row.employee.initials} size="sm" />
                <div className="flex-1 min-w-0 flex items-baseline gap-2">
                    <span className="font-bold text-sm text-text-primary truncate">{row.employee.name}</span>
                    {row.employee.job_title && (
                        <span className="text-[10px] text-text-muted uppercase tracking-wide shrink-0">{row.employee.job_title}</span>
                    )}
                    {row.allocations.length > 0 && (
                        <span className="text-[10px] text-text-muted shrink-0">{row.allocations.length} Einträge</span>
                    )}
                </div>
                <div className="px-2.5 py-1 bg-surface rounded-lg border border-default shadow-sm shrink-0" title={empOver ? 'Mehr Stunden eingetragen als Soll-Kapazität' : undefined}>
                    <span className={`text-[11px] font-bold ${empTotal === 0 ? 'text-text-placeholder' : empOver ? 'text-danger' : 'text-success'}`}>
                        {empTotal > 0 ? `${empTotal}h` : '—'}
                    </span>
                </div>
            </div>

            {/* ── Zeit-Balken: Mo–Fr, Farbsegmente je Projekt ── */}
            <div className="px-4 pb-3" style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-default)' }}>
                <div className="grid grid-cols-5 gap-3">
                    {DAYS.map((day, i) => {
                        const total = dayTotals[i];
                        const cap = dayCaps[i];
                        const over = total > cap;
                        const denom = cap > 0 ? cap : Math.max(total, 1);
                        const pct = Math.min((total / denom) * 100, 100);
                        const segments = row.allocations
                            .map(a => ({ color: projectColor(a.project_id), h: (a as any)[day] || 0 }))
                            .filter(s => s.h > 0);

                        const absence = absenceMap[i];
                        const absenceType = absence?.type ?? null;
                        const absenceColor = absenceType ? ABSENCE_TYPE_COLOR[absenceType] : null;
                        const blocksCapacity = absenceType === 'vacation' || absenceType === 'unpaid_vacation' || absenceType === 'sick' || absenceType === 'other';
                        const isHomeoffice = absenceType === 'home_office';
                        const canToggleHO = onToggleHomeoffice && weekStart && (!absenceType || isHomeoffice);

                        return (
                            <div key={day} className="group">
                                <div className="flex justify-between items-baseline mb-1 min-h-[14px]">
                                    <span className="text-[10px] font-bold text-text-muted">{DAY_LABELS[i]}</span>
                                    {absenceType && !isHomeoffice ? (
                                        <span className="inline-flex items-center" title={ABSENCE_TYPE_LABEL[absenceType]} style={{ color: absenceColor!.fg }}>
                                            <AbsenceIcon type={absenceType} size={11} />
                                        </span>
                                    ) : isHomeoffice ? (
                                        <button type="button" onClick={() => handleHomeofficeFor(i, absence)} title="Homeoffice entfernen"
                                            className="inline-flex items-center rounded-md p-0.5 transition"
                                            style={{ color: absenceColor!.fg, background: absenceColor!.bg }}>
                                            <Home size={10} strokeWidth={2} />
                                        </button>
                                    ) : (
                                        <span className="inline-flex items-center gap-1">
                                            <span className={`text-[10px] font-bold tabular-nums ${over ? 'text-danger' : total > 0 ? 'text-text-secondary' : 'text-text-placeholder'}`}>
                                                {total > 0 ? `${total}h` : '—'}
                                            </span>
                                            {canToggleHO && (
                                                <button type="button" onClick={() => handleHomeofficeFor(i, null)} title="Homeoffice eintragen"
                                                    className="opacity-0 group-hover:opacity-100 transition rounded-md p-0.5"
                                                    style={{ color: 'var(--text-muted)' }}
                                                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)'; (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'; }}
                                                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)'; (e.currentTarget as HTMLElement).style.background = ''; }}>
                                                    <Home size={10} strokeWidth={2} />
                                                </button>
                                            )}
                                        </span>
                                    )}
                                </div>

                                <div className="h-2 rounded-full overflow-hidden flex relative" style={{ background: blocksCapacity ? absenceColor!.bg : 'var(--bg-surface)' }}>
                                    {!blocksCapacity && segments.map((seg, si) => (
                                        <div key={si} className={`h-full ${seg.color} ${si > 0 ? 'ml-px' : ''} transition-all duration-300`}
                                            style={{ width: `${Math.min((seg.h / denom) * 100, 100 / segments.length)}%` }} />
                                    ))}
                                    {!blocksCapacity && total > 0 && segments.length === 0 && (
                                        <div className="h-full bg-accent/50 rounded-full" style={{ width: `${pct}%` }} />
                                    )}
                                    {blocksCapacity && (
                                        <div className="h-full" style={{ width: '100%', background: absenceColor!.border }} />
                                    )}
                                </div>

                                {isHomeoffice && <div className="h-0.5 mt-0.5 rounded-full" style={{ background: absenceColor!.border }} />}
                                {over && !blocksCapacity && <div className="text-[9px] text-danger font-bold mt-0.5">+{(total - cap).toFixed(1)}h</div>}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* ── Zuweisungs-Zeilen ── */}
            {row.allocations.map(alloc => (
                <AllocationListRow
                    key={alloc.id}
                    alloc={alloc}
                    absenceMap={absenceMap}
                    onUpdate={onUpdateAllocation}
                    onDelete={onDeleteAllocation}
                />
            ))}

            <AddListRow employeeId={row.employee.id} projects={projects} allClients={allClients} onCreate={onCreateAllocation} />
        </div>
    );
}

// ─── Root ────────────────────────────────────────────────────────────────────
interface ResourceListProps {
    rows: AllocationRow[];
    projects: Project[];
    allClients: Client[];
    absences?: Absence[];
    weekStart?: string;
    onToggleHomeoffice?: (employeeId: string, isoDate: string, existing: Absence | null) => Promise<void>;
    onUpdateAllocation: (id: string, field: string, value: any) => Promise<void>;
    onCreateAllocation: (employeeId: string, data: { type: 'existing'; projectId: string } | { type: 'new'; clientName: string; projectTitle: string }) => Promise<void>;
    onDeleteAllocation: (id: string) => void;
    emptyMessage?: string;
}

export default function ResourceList({ rows, projects, allClients, absences = [], weekStart, onToggleHomeoffice, onUpdateAllocation, onCreateAllocation, onDeleteAllocation, emptyMessage }: ResourceListProps) {
    const globalTotals = useMemo(() => {
        const t = [0, 0, 0, 0, 0];
        rows.forEach(r => r.allocations.forEach(a => {
            DAYS.forEach((d, i) => { t[i] += (a as any)[d] || 0; });
        }));
        return t;
    }, [rows]);
    const globalTotal = globalTotals.reduce((s, v) => s + v, 0);
    const globalCaps = useMemo(
        () => DAYS.map((_, i) => rows.reduce((s, r) => s + dayCapacity(r.employee, i), 0)),
        [rows],
    );
    const globalWeekCap = globalCaps.reduce((s, v) => s + v, 0);
    const globalAnyOver = globalTotals.some((v, i) => v > globalCaps[i]);

    if (rows.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-text-muted text-sm">
                {emptyMessage || 'Keine Mitarbeiter in dieser Abteilung.'}
            </div>
        );
    }

    return (
        <div className="overflow-x-auto max-h-[calc(100vh-140px)]">
            <div className="min-w-[900px]">
                {/* ── Spalten-Header ── */}
                <div className="flex items-center gap-3 px-4 h-9 sticky top-0 z-20 bg-subtle border-b border-default text-text-muted">
                    <span className={COL.bubble} />
                    <span className={`${COL.project} text-left font-bold uppercase tracking-wider text-[10px]`}>Projekt</span>
                    <span className="flex-1 min-w-[140px] text-left font-bold uppercase tracking-wider text-[10px]">Notizen</span>
                    <span className={`${COL.status} text-center font-bold uppercase tracking-wider text-[10px]`}>Status</span>
                    <span className="flex items-center gap-1 shrink-0">
                        {DAY_LABELS.map(d => (
                            <span key={d} className={`${COL.day} text-center font-bold text-[10px] text-accent`}>{d}</span>
                        ))}
                    </span>
                    <span className={`${COL.sum} text-center font-bold text-[10px]`}>Σ</span>
                    <span className={COL.delete} />
                </div>

                {rows.map(row => (
                    <EmployeeGroup
                        key={row.employee.id}
                        row={row}
                        projects={projects}
                        allClients={allClients}
                        absences={absences}
                        weekStart={weekStart}
                        onToggleHomeoffice={onToggleHomeoffice}
                        onUpdateAllocation={onUpdateAllocation}
                        onCreateAllocation={onCreateAllocation}
                        onDeleteAllocation={onDeleteAllocation}
                    />
                ))}

                {/* ── Gesamt-Fußzeile ── */}
                <div className="flex items-center gap-3 px-4 h-11 sticky bottom-0 z-10 bg-text-primary text-surface font-bold">
                    <span className={COL.bubble} />
                    <span className="flex-1 min-w-[140px] text-right text-[10px] uppercase tracking-[0.2em] font-black opacity-80">
                        Gesamt {globalTotal > 0 ? `· ${globalTotal}h` : ''}
                    </span>
                    <span className={`${COL.status}`} />
                    <span className="flex items-center gap-1 shrink-0">
                        {globalTotals.map((v, i) => {
                            const over = v > globalCaps[i];
                            return (
                                <span key={i} className={`${COL.day} text-center text-[12px] tabular-nums`} title={over ? `Über Team-Soll (${globalCaps[i]}h)` : undefined}>
                                    {v > 0 ? <span className={over ? 'text-danger font-black' : ''}>{v}</span> : <span className="opacity-30">—</span>}
                                </span>
                            );
                        })}
                    </span>
                    <span className={`${COL.sum} text-center text-[12px] tabular-nums font-black`} title={(globalAnyOver || globalTotal > globalWeekCap) ? `Über Team-Soll (${globalWeekCap}h)` : undefined}>
                        {globalTotal > 0 ? <span className={(globalAnyOver || globalTotal > globalWeekCap) ? 'text-danger' : ''}>{globalTotal}</span> : <span className="opacity-30">—</span>}
                    </span>
                    <span className={COL.delete} />
                </div>
            </div>
        </div>
    );
}
