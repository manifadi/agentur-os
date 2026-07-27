import React from 'react';
import { Pencil, Trash2, Clock } from 'lucide-react';
import { TimeEntry, Employee } from '../../types';
import { projectColor } from '../../utils/projectColor';
import { dayCapacity } from '../ResourcePlanner/shared';

// Zeiterfassung — dasselbe visuelle Vokabular wie der Ressourcenplan (Farb-Bubble
// pro Projekt, volle Breite, Zeilen untereinander), angepasst auf einzelne
// Zeit-Einträge: statt Mo–Fr-Stundenfeldern gibt es hier Bearbeiten/Löschen,
// die Verteilung des Tages steckt im Balken oben ("Projektzeit").

interface ProjectTimeCardProps {
    entries: TimeEntry[];
    currentUser?: Employee | null;
    selectedDate: Date;
    onEdit: (entry: TimeEntry) => void;
    onDelete: (id: string) => void;
}

export default function ProjectTimeCard({ entries, currentUser, selectedDate, onEdit, onDelete }: ProjectTimeCardProps) {
    const totalHours = entries.reduce((s, e) => s + Number(e.hours || 0), 0);

    // 0 = Mo … 6 = So, matcht employees.weekly_schedule (dayCapacity-Konvention)
    const dayIdx = (selectedDate.getDay() + 6) % 7;
    const target = currentUser ? dayCapacity(currentUser, dayIdx) : 8;
    const denom = target > 0 ? target : Math.max(totalHours, 1);

    const isToday = new Date().toDateString() === selectedDate.toDateString();
    const dayLabel = isToday
        ? 'Heute'
        : selectedDate.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });

    const segments = entries
        .filter(e => Number(e.hours) > 0)
        .map(e => ({ color: projectColor(e.project_id), h: Number(e.hours) }));

    return (
        <div className="bg-surface rounded-2xl border border-default shadow-sm overflow-hidden">
            {/* ── Kopf: Projektzeit + Tages-Balken ── */}
            <div className="flex items-center gap-6 px-5 py-4 border-b border-default flex-wrap">
                <span className="text-sm font-bold text-text-primary shrink-0">Projektzeit</span>

                <div className="flex-1 min-w-[200px]">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-1.5">{dayLabel}</div>
                    <div className="h-2 rounded-full overflow-hidden flex" style={{ background: 'var(--bg-subtle)' }}>
                        {segments.map((seg, i) => (
                            <div
                                key={i}
                                className={`h-full ${seg.color} ${i > 0 ? 'ml-px' : ''} transition-all duration-300`}
                                style={{ width: `${Math.min((seg.h / denom) * 100, 100)}%` }}
                            />
                        ))}
                    </div>
                </div>

                <div className="text-right shrink-0">
                    <span className="text-lg font-black text-text-primary tabular-nums">
                        {totalHours.toLocaleString('de-DE', { maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-sm text-text-muted"> / {target}h</span>
                </div>
            </div>

            {/* ── Liste der Zeit-Einträge ── */}
            {entries.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="w-14 h-14 bg-subtle rounded-full flex items-center justify-center mb-3 text-text-muted">
                        <Clock size={22} />
                    </div>
                    <p className="text-sm font-semibold text-text-primary">Noch keine Zeit erfasst</p>
                    <p className="text-xs text-text-muted mt-1">Starte den Tag und erfasse deine erste Aufgabe.</p>
                </div>
            ) : (
                <div>
                    {entries.map(entry => (
                        <div
                            key={entry.id}
                            className="flex items-center gap-3 px-5 py-3 border-b border-default last:border-none hover:bg-hover/40 group transition-colors"
                        >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${projectColor(entry.project_id)}`} />

                            <div className="w-56 shrink-0 min-w-0">
                                <div className="text-[13px] font-semibold text-text-primary truncate leading-tight">
                                    {entry.projects?.title || 'Unbekanntes Projekt'}
                                </div>
                                <div className="text-[11px] text-text-muted truncate leading-tight mt-0.5">
                                    {entry.projects?.clients?.name && <span>{entry.projects.clients.name}</span>}
                                    {entry.projects?.clients?.name && entry.projects?.job_number && <span className="opacity-40 mx-1">·</span>}
                                    {entry.projects?.job_number && <span className="font-mono opacity-70">{entry.projects.job_number}</span>}
                                </div>
                            </div>

                            <p className="flex-1 min-w-[140px] text-[13px] text-text-secondary truncate">
                                {entry.description || 'Keine Beschreibung'}
                            </p>

                            {entry.positions?.title && (
                                <span className="hidden md:inline-block shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-lg" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                    {entry.positions.title}
                                </span>
                            )}

                            <span className="shrink-0 w-12 text-right text-[12px] font-bold text-text-secondary tabular-nums">
                                {Number(entry.hours).toLocaleString('de-DE')}h
                            </span>

                            <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button onClick={() => onEdit(entry)} className="p-1.5 rounded-lg text-text-muted hover:text-accent hover:bg-surface transition-all" title="Bearbeiten">
                                    <Pencil size={14} />
                                </button>
                                <button onClick={() => onDelete(entry.id)} className="p-1.5 rounded-lg text-text-muted hover:text-danger hover:bg-surface transition-all" title="Löschen">
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
