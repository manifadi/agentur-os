import React, { useMemo, useState, useEffect, useCallback } from 'react';
// @ts-ignore
import { Responsive, WidthProvider } from 'react-grid-layout/legacy';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { Employee, Project, Todo, TimeEntry, AttendanceEntry, DashboardConfig, WidgetId, DashboardWidgetConfig } from '../../types';
import { CheckSquare, Briefcase, Clock, Calendar, ArrowRight, ArrowLeft, Check, Plus, Search, Settings2, Minus, Star, Users, Briefcase as BriefcaseIcon, CheckCircle2, Filter, Layout, FolderOpen, Timer, Play, Square, Pause, Receipt, FileText, X, SlidersHorizontal } from 'lucide-react';
import { getStatusStyle, getDeadlineColorClass } from '../../utils';
import { spaLinkClick } from '../../lib/navlink';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import TimeEntryModal from '../Modals/TimeEntryModal';
import TaskDetailSidebar from '../Tasks/TaskDetailSidebar';
import { useRouter } from 'next/navigation';

import Link from 'next/link';
import ConfirmModal from '../Modals/ConfirmModal';
import { DashboardSkeleton } from '../UI/Skeleton';
import { attendanceHours, buildAttendanceSegments } from '../../utils/reporting';
import AttendanceEntryModal from '../Modals/AttendanceEntryModal';

const ResponsiveGridLayout = WidthProvider(Responsive);

// Define our own LayoutItem interface to avoid type confusion
interface RGLLayoutItem {
    i: string;
    x: number;
    y: number;
    w: number;
    h: number;
    minW?: number;
    minH?: number;
}

interface UserDashboardProps {
    onSelectProject: (p: Project) => void;
    onToggleTodo: (id: string, isDone: boolean) => void;
    onQuickAction: (action: string) => void;
}

// ─── Constants ────────────────────────────────────────────────────
// 12-column grid for maximum flexibility
const GRID_COLS = { lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 };
const ROW_HEIGHT = 60;

// Default layout matching the screenshot:
// Row 1: Tasks (4), Time (4), Deadlines (4)
// Row 2: Resource Planning / Schedule (12)
const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
    { id: 'assigned_todos', x: 0, y: 0, w: 4, h: 6 },
    { id: 'time_tracking', x: 4, y: 0, w: 4, h: 6 },
    { id: 'deadlines', x: 8, y: 0, w: 4, h: 6 },
    { id: 'resource_planning', x: 0, y: 6, w: 12, h: 5 } // Wide bottom widget
];

const MIN_W = 2;
const MIN_H = 3;

// Widget → benötigtes Feature-Flag. Widgets ohne Eintrag sind Kern-Funktionen
// und immer verfügbar. Ist das Feature für die Agentur (über die Admin-Konsole)
// nicht freigeschaltet, erscheint weder Widget noch Galerie-Eintrag.
const WIDGET_FEATURE: Partial<Record<WidgetId, string>> = {
    resource_planning: 'resource_planning',
    calendar: 'calendar_sync',
};

// Widget-Akzentfarben als STATISCHE Klassen (Tailwind-JIT erkennt nur literale
// Klassennamen — dynamisch zusammengebaute wie `text-${color}-500` werden im
// Prod-Build gepurged und fehlen dann). Map hält die Strings literal.
const WIDGET_COLOR: Record<string, { icon: string; tile: string }> = {
    blue:   { icon: 'text-info',    tile: 'bg-info-subtle' },
    orange: { icon: 'text-warning', tile: 'bg-warning-subtle' },
    green:  { icon: 'text-success', tile: 'bg-success-subtle' },
    purple: { icon: 'text-accent',  tile: 'bg-accent-subtle' },
};
const widgetIconColor = (c?: string) => WIDGET_COLOR[c || 'blue']?.icon || 'text-info';
const widgetTileColor = (c?: string) => WIDGET_COLOR[c || 'blue']?.tile || 'bg-info-subtle';

// ─── Helpers ──────────────────────────────────────────────────────
function getGreeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Guten Morgen';
    if (h < 18) return 'Guten Tag';
    return 'Guten Abend';
}

function getISOWeek(date: Date): { year: number; week: number } {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return {
        year: d.getUTCFullYear(),
        week: Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
    };
}

// ─── Migration Helper ─────────────────────────────────────────────
function migrateConfig(savedWidgets: any[]): DashboardWidgetConfig[] {
    if (!Array.isArray(savedWidgets) || savedWidgets.length === 0) return DEFAULT_WIDGETS;

    // Check if completely new schema (x, y, w, h) or old (position, size)
    const isNewSchema = savedWidgets.every(w => 'x' in w && 'y' in w && 'w' in w && 'h' in w);
    if (isNewSchema) return savedWidgets;

    // Migrate old 4x2 grid (position 0-7) to 12-col grid
    return savedWidgets.map((w: any) => {
        // Old size map: small(1x1) -> 3x4 (in 12-col), medium(2x1) -> 6x4, large(2x2) -> 6x8
        let width = 3; // default small
        let height = 4;

        if (w.size === 'medium' || w.w === 2) width = 6;
        if (w.size === 'large' || (w.w === 2 && w.h === 2)) { width = 6; height = 8; }

        // Map position (0-3 row 1, 4-7 row 2) to x/y
        const pos = typeof w.position === 'number' ? w.position : 0;
        const oldCol = pos % 4; // 0-3
        const oldRow = Math.floor(pos / 4); // 0-1

        return {
            id: w.id,
            x: oldCol * 3, // 0->0, 1->3, 2->6, 3->9
            y: oldRow * 5, // Arbitrary spacing
            w: width,
            h: height
        };
    });
}

// ─── Stempeluhr: Schicht-Tracking (Start…Stopp, mit Pausen dazwischen) ─────
// Läuft rein lokal (localStorage) — keine neue DB-Spalte nötig. Ein "Schicht"-
// Fenster merkt sich nur, WANN die aktuelle Schicht begonnen hat und ob sie
// bereits per "Stopp" beendet wurde. Die eigentlichen Zeiten kommen weiterhin
// aus attendance_entries (clock_in/clock_out) — die Schicht ist nur die Klammer,
// die bestimmt, ob der große Timer live zählt/eingefroren ist oder auf 0 steht.
interface ShiftState {
    date: string;           // YYYY-MM-DD (lokal) — Schicht gilt nur für "heute"
    startedAt: string | null;
    ended: boolean;
}
const EMPTY_SHIFT: ShiftState = { date: '', startedAt: null, ended: false };

function localDateStr(d: Date | string): string {
    const date = typeof d === 'string' ? new Date(d) : d;
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftKey(employeeId: string): string {
    return `vela:shift:${employeeId}`;
}

function readShift(employeeId: string): ShiftState {
    try {
        const raw = window.localStorage.getItem(shiftKey(employeeId));
        if (!raw) return EMPTY_SHIFT;
        const parsed = JSON.parse(raw) as ShiftState;
        return parsed.date === localDateStr(new Date()) ? parsed : EMPTY_SHIFT;
    } catch {
        return EMPTY_SHIFT;
    }
}

function writeShift(employeeId: string, shift: ShiftState) {
    try { window.localStorage.setItem(shiftKey(employeeId), JSON.stringify(shift)); } catch { /* ignore */ }
}

// ─── Component ────────────────────────────────────────────────────
export default function UserDashboard({ onSelectProject, onToggleTodo, onQuickAction }: UserDashboardProps) {
    const router = useRouter();
    const { currentUser, employees, projects, allocations, members, timeEntries, fetchData, loading, attendanceToday, openAttendance, clockIn, clockOut, isFeatureEnabled, clients } = useApp();
    const [showAddTimeModal, setShowAddTimeModal] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    // Sammel-Dokument: Kundenauswahl-Modal (per Dashboard-Aktion gestartet)
    const [collectivePicker, setCollectivePicker] = useState<'invoice' | 'offer' | null>(null);
    const [collectiveSearch, setCollectiveSearch] = useState('');
    const [showGallery, setShowGallery] = useState(false); // Widget gallery

    // We keep local state for the layout to ensure smooth dragging
    const [layoutState, setLayoutState] = useState<RGLLayoutItem[]>([]);
    const [entryToEdit, setEntryToEdit] = useState<TimeEntry | undefined>(undefined);
    const [selectedTask, setSelectedTask] = useState<Todo | null>(null);
    const [confirmConfig, setConfirmConfig] = useState<{ title: string; message: string; onConfirm: () => void; } | null>(null);

    const [personalSort, setPersonalSort] = useState<'deadline' | 'recent' | 'manual'>('deadline');
    const [assignedSort, setAssignedSort] = useState<'deadline' | 'recent' | 'manual'>('deadline');
    const [showAssignedSortMenu, setShowAssignedSortMenu] = useState(false);
    const [showPersonalSortMenu, setShowPersonalSortMenu] = useState(false);
    const [showAddMenu, setShowAddMenu] = useState(false);
    const addMenuRef = React.useRef<HTMLDivElement>(null);

    // [FIX] Undo delay for private to-dos
    const pendingTimeouts = React.useRef<Record<string, NodeJS.Timeout>>({});
    const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (addMenuRef.current && !addMenuRef.current.contains(event.target as Node)) {
                setShowAddMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            Object.entries(pendingTimeouts.current).forEach(([id, timeout]) => {
                clearTimeout(timeout);
                onToggleTodo(id, false); // force complete
            });
            pendingTimeouts.current = {};
        };
    }, []);

    const handleToggleTodoWithDelay = async (todoId: string, currentIsDone: boolean) => {
        if (!currentIsDone) {
            // Marking as DONE - ADD DELAY
            if (pendingTimeouts.current[todoId]) return;

            setPendingIds(prev => {
                const newSet = new Set(prev);
                newSet.add(todoId);
                return newSet;
            });

            const timeout = setTimeout(async () => {
                await onToggleTodo(todoId, true);
                delete pendingTimeouts.current[todoId];
                setPendingIds(prev => {
                    const newSet = new Set(prev);
                    newSet.delete(todoId);
                    return newSet;
                });
            }, 3000);

            pendingTimeouts.current[todoId] = timeout;
        } else {
            // Marking as ACTIVE (or Undo)
            if (pendingTimeouts.current[todoId]) {
                // UNDO marking as done
                clearTimeout(pendingTimeouts.current[todoId]);
                delete pendingTimeouts.current[todoId];
                setPendingIds(prev => {
                    const newSet = new Set(prev);
                    newSet.delete(todoId);
                    return newSet;
                });
            } else {
                // REAL unmarking (if it was already done)
                await onToggleTodo(todoId, false);
            }
        }
    };

    // ─── Data Prep ───────────────────────────────────────────────
    const assignedTasks = useMemo(() => {
        if (!currentUser) return [];
        const tasks = projects.flatMap(p =>
            (p.todos || [])
                .filter(t => t.assigned_to === currentUser.id && (!t.is_done))
                .map(t => ({ ...t, project: p }))
        );

        if (assignedSort === 'deadline') {
            return tasks.sort((a, b) => {
                if (!a.deadline) return 1;
                if (!b.deadline) return -1;
                return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
            });
        } else if (assignedSort === 'recent') {
            return tasks.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        } else {
            return tasks.sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
        }
    }, [currentUser, projects, assignedSort]);

    const todayEntries = useMemo(() => {
        const todayStr = new Date().toISOString().split('T')[0];
        return (timeEntries || []).filter((t: any) => t.date === todayStr);
    }, [timeEntries]);

    const todayTotal = useMemo(() => {
        return todayEntries.reduce((acc: number, t: any) => acc + (Number(t.hours) || 0), 0);
    }, [todayEntries]);

    // Stempeluhr: live tickender Timer, nur während einer offenen Session
    const [nowTick, setNowTick] = useState(() => Date.now());
    useEffect(() => {
        if (!openAttendance) return;
        const id = setInterval(() => setNowTick(Date.now()), 1000);
        return () => clearInterval(id);
    }, [openAttendance]);

    // Heute eingestempelte Gesamtzeit (alle Sessions, offene bis jetzt) — für
    // die "Heute gesamt"-Kennzahl, unabhängig von Schicht-Start/Stopp unten.
    const attendanceTotalToday = useMemo(() => {
        const now = new Date(nowTick);
        return (attendanceToday || []).reduce((acc, e) => acc + attendanceHours(e, now), 0);
    }, [attendanceToday, nowTick]);

    // Aktuelle Schicht (Start…Stopp, mit Pausen dazwischen) — für den großen
    // Timer im Widget. Wird aus localStorage geladen/geschrieben (kein DB-Feld
    // nötig) und bei einer offenen Session ohne bekannte Schicht selbstheilend
    // aus deren clock_in übernommen (z.B. nach Login auf einem anderen Gerät).
    const [shift, setShift] = useState<ShiftState>(EMPTY_SHIFT);

    // Ein einziger Effekt, der synchron aus localStorage liest und nur dann
    // heilt, wenn dort wirklich nichts hinterlegt ist — zwei getrennte Effekte
    // (lesen + heilen) liefen sonst bei einem Remount während einer laufenden,
    // bereits fortgesetzten Session (nach Pause→Weiter) in einen Race: der
    // Heil-Effekt sah noch den alten (leeren) `shift`-State aus demselben
    // Render und überschrieb den gerade gelesenen, korrekten Schicht-Start mit
    // dem Start der aktuellen Session — der große Timer zeigte dann nur noch
    // die Zeit seit der Pause statt der gesamten Schicht.
    useEffect(() => {
        if (!currentUser?.id) return;
        const persisted = readShift(currentUser.id);
        if (persisted.startedAt) {
            setShift(persisted);
            return;
        }
        if (openAttendance) {
            const healed: ShiftState = { date: localDateStr(new Date()), startedAt: openAttendance.clock_in, ended: false };
            setShift(healed);
            writeShift(currentUser.id, healed);
        } else {
            setShift(EMPTY_SHIFT);
        }
    }, [currentUser?.id, openAttendance]);

    const persistShift = useCallback((next: ShiftState) => {
        if (!currentUser?.id) return;
        setShift(next);
        writeShift(currentUser.id, next);
    }, [currentUser?.id]);

    const isRunning = !!openAttendance;
    const isPaused = !isRunning && !!shift.startedAt && !shift.ended;
    const isIdle = !isRunning && !isPaused;

    // Heutige Sessions — Quelle der Wahrheit für den großen Timer.
    //
    // Bewusst NICHT mehr über shift.startedAt gefiltert: dieser Wert lebt nur im
    // localStorage und ist unzuverlässig (Reload mit leerem Storage, anderes
    // Gerät, anderer Browser). In diesen Fällen heilt er sich aus der GERADE
    // laufenden Session — also aus der Zeit nach der Pause — und der Vormittag
    // fiel aus der Summe. Die Schicht-Klammer steuert deshalb nur noch den
    // Zustand (läuft / pausiert / gestoppt), die Zahl kommt aus der Datenbank.
    const todaySessions = useMemo(() => {
        const todayStr = localDateStr(new Date());
        return (attendanceToday || []).filter(e => localDateStr(e.clock_in) === todayStr);
    }, [attendanceToday]);

    // Gesamte heute gearbeitete Zeit: Vormittag + Zeit nach der Pause. Die
    // Pausen-Lücken zählen nicht mit, da nur die Dauer der Sessions summiert wird.
    const shiftTotal = useMemo(() => {
        if (isIdle) return 0;
        const now = new Date(nowTick);
        return todaySessions.reduce((acc, e) => acc + attendanceHours(e, now), 0);
    }, [todaySessions, isIdle, nowTick]);

    // „seit HH:MM" = tatsächlicher Arbeitsbeginn heute (erste Session), nicht der
    // im localStorage vermerkte Schicht-Start.
    const firstClockInToday = todaySessions[0]?.clock_in ?? shift.startedAt;

    // Tages-Timeline: Arbeits-Segmente aus den heutigen Sessions, mit einer
    // eingeschobenen Pause für jede Lücke zwischen zwei Sessions.
    const todayAttendanceSegments = useMemo(() => {
        const todayStr = localDateStr(new Date());
        const sessions = (attendanceToday || [])
            .filter(e => localDateStr(e.clock_in) === todayStr)
            .slice()
            .sort((a, b) => new Date(a.clock_in).getTime() - new Date(b.clock_in).getTime());
        return buildAttendanceSegments(sessions);
    }, [attendanceToday]);

    // Klick auf ein Arbeits-Segment im Widget → direkt bearbeiten
    const [attendanceEntryToEdit, setAttendanceEntryToEdit] = useState<AttendanceEntry | null>(null);
    const [showAttendanceModal, setShowAttendanceModal] = useState(false);

    const handleShiftStart = useCallback(() => {
        // Zeitstempel VOR clockIn() nehmen: clockIn setzt clock_in auf "jetzt",
        // und der Schicht-Start muss garantiert <= diesem clock_in liegen —
        // sonst fällt die erste Session aus dem Schicht-Filter unten heraus.
        const startedAt = new Date().toISOString();
        clockIn();
        persistShift({ date: localDateStr(new Date()), startedAt, ended: false });
    }, [clockIn, persistShift]);

    const handleShiftPause = useCallback(() => { clockOut(); }, [clockOut]);

    // Weiterarbeiten startet nur eine neue Session — die Schicht-Klammer bleibt,
    // damit der große Timer die Vormittags-Zeit weiter mitzählt.
    const handleShiftResume = useCallback(() => {
        clockIn();
        if (shift.startedAt) persistShift({ ...shift, ended: false });
    }, [clockIn, persistShift, shift]);

    const handleShiftStop = useCallback(() => {
        if (isRunning) clockOut();
        persistShift({ ...shift, ended: true });
    }, [isRunning, clockOut, persistShift, shift]);

    const deadlines = projects
        .filter(p => {
            if (!p.deadline) return false;
            const deadlineDate = new Date(p.deadline);
            const now = new Date();
            const diffDays = (deadlineDate.getTime() - now.getTime()) / (1000 * 3600 * 24);
            // Show if upcoming OR overdue by less than 3 days
            return diffDays > -3;
        })
        .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
        .slice(0, 5);

    const favoriteProjects = useMemo(() => {
        const favIds = currentUser?.dashboard_config?.favoriteProjectIds || [];
        return projects.filter(p => favIds.includes(p.id));
    }, [projects, currentUser]);

    const { personalTodos } = useApp();
    const userPersonalTodos = useMemo(() => {
        const filtered = (personalTodos || [])
            .filter(t => currentUser ? t.assigned_to === currentUser.id : true)
            .filter(t => !t.is_done);

        if (personalSort === 'deadline') {
            return filtered.sort((a, b) => {
                if (!a.deadline) return 1;
                if (!b.deadline) return -1;
                return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
            });
        } else if (personalSort === 'recent') {
            return filtered.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        } else {
            return filtered.sort((a, b) => (a.order_index || 0) - (b.order_index || 0));
        }
    }, [personalTodos, currentUser, personalSort]);

    const allAvailableWidgets = [
        { id: 'favorite_projects', title: 'Favoriten', icon: Star, color: 'blue' },
        { id: 'deadlines', title: 'Nächste Termine/Deadlines', icon: Calendar, color: 'orange' },
        { id: 'assigned_todos', title: 'Zugewiesene To-Dos', icon: CheckSquare, color: 'blue' },
        { id: 'private_todos', title: 'Private To-Do-Liste', icon: CheckSquare, color: 'green' },
        { id: 'resource_planning', title: 'Wochenplan', icon: Calendar, color: 'purple' },
        { id: 'time_tracking', title: 'Stundenerfassung', icon: Clock, color: 'blue' },
        { id: 'time_clock', title: 'Stempeluhr', icon: Timer, color: 'green' }
    ];

    // ─── Config & Layout ──────────────────────────────────────────
    const currentWidgets = useMemo(() => {
        const widgets = currentUser?.dashboard_config?.widgets;
        if (!widgets || !Array.isArray(widgets) || widgets.length === 0) return DEFAULT_WIDGETS;
        return migrateConfig(widgets);
    }, [currentUser]);

    // Widget nur erlaubt, wenn es kein Feature-Flag braucht oder dieses für die
    // Agentur freigeschaltet ist.
    const allowedWidget = useCallback(
        (id: WidgetId) => { const f = WIDGET_FEATURE[id]; return !f || isFeatureEnabled(f); },
        [isFeatureEnabled],
    );
    // Sichtbar = gespeichert UND freigeschaltet (gesperrte bleiben in der Config
    // erhalten, werden nur nicht gerendert).
    const visibleWidgets = useMemo(
        () => currentWidgets.filter(w => allowedWidget(w.id)),
        [currentWidgets, allowedWidget],
    );
    // Galerie zeigt nur freigeschaltete, noch nicht platzierte Widgets.
    const availableWidgets = useMemo(
        () => allAvailableWidgets.filter(w => allowedWidget(w.id as WidgetId)),
        [allowedWidget],
    );

    // Sync layoutState with currentWidgets on load/change
    useEffect(() => {
        const initialLayout: RGLLayoutItem[] = visibleWidgets.map(w => ({
            i: w.id,
            x: w.x,
            y: w.y,
            w: w.w,
            h: w.h,
            minW: MIN_W,
            minH: MIN_H
        }));
        setLayoutState(initialLayout);
    }, [visibleWidgets]);

    // Persist default config for users with no saved layout
    useEffect(() => {
        if (!currentUser) return;
        const hasConfig = Array.isArray(currentUser.dashboard_config?.widgets) && currentUser.dashboard_config!.widgets!.length > 0;
        if (hasConfig) return;
        supabase
            .from('employees')
            .update({ dashboard_config: { ...currentUser.dashboard_config, widgets: DEFAULT_WIDGETS } })
            .eq('id', currentUser.id);
    }, [currentUser?.id]);

    // ─── Handlers ─────────────────────────────────────────────────
    const handleLayoutChange = (newLayout: RGLLayoutItem[]) => {
        setLayoutState(newLayout); // Update local state immediately for smoothness
    };

    const saveLayout = async (finalLayout: RGLLayoutItem[]) => {
        if (!currentUser) return;

        // Convert Layout[] back to DashboardWidgetConfig[]
        const newWidgets: DashboardWidgetConfig[] = finalLayout.map(l => ({
            id: l.i as WidgetId,
            x: l.x,
            y: l.y,
            w: l.w,
            h: l.h
        }));

        // Gesperrte (nicht gerenderte) Widgets erhalten — sonst gingen sie beim
        // Umsortieren verloren und wären nach Re-Aktivierung des Features weg.
        const hiddenWidgets = currentWidgets.filter(w => !allowedWidget(w.id));
        const merged = [...newWidgets, ...hiddenWidgets];

        const { error } = await supabase
            .from('employees')
            .update({ dashboard_config: { widgets: merged } })
            .eq('id', currentUser.id);

        if (!error) fetchData();
    };

    const handleRemoveWidget = async (id: WidgetId) => {
        const newWidgets = currentWidgets.filter(w => w.id !== id);
        if (!currentUser) return;
        const { error } = await supabase
            .from('employees')
            .update({ dashboard_config: { widgets: newWidgets } })
            .eq('id', currentUser.id);
        if (!error) fetchData();
    };

    const handleAddWidget = async (id: WidgetId) => {
        // Add at top left or find first open spot (react-grid-layout handles collision automatically by pushing down)
        const newWidget: DashboardWidgetConfig = { id, x: 0, y: 0, w: 4, h: 6 };
        const newWidgets = [...currentWidgets, newWidget];

        if (!currentUser) return;
        const { error } = await supabase
            .from('employees')
            .update({ dashboard_config: { widgets: newWidgets } })
            .eq('id', currentUser.id);

        if (!error) {
            fetchData();
            setShowGallery(false);
        }
    };

    // ─── Render Widget Content ────────────────────────────────────
    const renderWidgetContent = (id: string, w: number, h: number) => {
        // Grid-Einheiten (12 Spalten, ROW_HEIGHT=60px) — Widgets können vom Nutzer
        // frei verkleinert werden, daher pro Widget gezielt Sekundäres weglassen
        // bzw. verkleinern statt einfach zu überlaufen/abzuschneiden.
        const isNarrow = w <= 3;
        const isVeryNarrow = w <= 2;
        const isShort = h <= 4;

        switch (id) {
            case 'assigned_todos':
                return (
                    <div className="h-full flex flex-col">
                        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1 space-y-3 custom-scrollbar">
                            {assignedTasks.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-text-placeholder opacity-60">
                                    <CheckSquare size={32} strokeWidth={1.5} />
                                    <span className="text-xs font-medium mt-2">Alles erledigt</span>
                                </div>
                            ) : (
                                (assignedTasks as any[]).map(t => {
                                    const isPending = pendingIds.has(t.id);
                                    const isDoneEffective = t.is_done || isPending;
                                    const isOverdue = t.deadline && new Date(t.deadline) < new Date();

                                    return (
                                        <div
                                            key={t.id}
                                            onClick={() => setSelectedTask(t as any)}
                                            className={`group/item relative flex items-start gap-3 rounded-2xl hover:bg-hover transition-all border border-transparent hover:border-default hover:shadow-sm cursor-pointer ${isShort ? 'p-3' : 'p-4'}`}
                                        >
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleToggleTodoWithDelay(t.id, isDoneEffective); }}
                                                className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all flex-shrink-0 ${isDoneEffective ? 'bg-accent border-accent' : 'border-text-muted group-hover/item:border-accent'}`}
                                                title={isDoneEffective ? 'Als offen markieren' : 'Als erledigt markieren'}
                                            >
                                                {isDoneEffective && <Check size={10} className="text-accent-text" />}
                                            </button>
                                            <div className="flex-1 min-w-0">
                                                <div className={`text-sm font-semibold transition-all leading-tight line-clamp-2 ${isDoneEffective ? 'text-text-placeholder line-through' : 'text-text-primary group-hover/item:text-accent'}`}>
                                                    {t.title}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1">
                                                    {!isNarrow && t.project?.title && (
                                                        <span className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest truncate">{t.project.title}</span>
                                                    )}
                                                    {t.deadline && (
                                                        <span className={`flex items-center gap-1 text-[10px] font-medium shrink-0 ${isOverdue ? 'text-danger' : 'text-text-muted'}`}>
                                                            <Calendar size={10} />
                                                            {new Date(t.deadline).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Hover Action: Zum Projekt — bei schmalen Widgets kein Platz dafür */}
                                            {!isNarrow && t.project_id && (
                                                <a
                                                    href={`/projekte/${t.project_id}?highlight_task_id=${t.id}`}
                                                    onClick={(e) => spaLinkClick(e, () => router.push(`/projekte/${t.project_id}?highlight_task_id=${t.id}`), { stopPropagation: true })}
                                                    title="Zum Projekt"
                                                    className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover/item:opacity-100 transition-all duration-200 z-10 flex items-center gap-1.5 px-2.5 py-1.5 bg-surface border border-default hover:border-accent hover:text-accent rounded-lg text-[10px] font-bold text-text-secondary shadow-md"
                                                >
                                                    <FolderOpen size={11} />
                                                    Zum Projekt
                                                </a>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                );
            case 'time_clock': {
                const fmtHms = (h: number) => {
                    const total = Math.floor(h * 3600);
                    const hh = Math.floor(total / 3600);
                    const mm = Math.floor((total % 3600) / 60);
                    const ss = total % 60;
                    const p = (n: number) => String(n).padStart(2, '0');
                    return `${p(hh)}:${p(mm)}:${p(ss)}`;
                };
                const fmtHm = (iso?: string | null) => iso
                    ? new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
                    : '';
                const statusLabel = isRunning ? 'Eingestempelt' : isPaused ? 'Pausiert' : 'Ausgestempelt';
                const statusDotClass = isRunning ? 'bg-success animate-pulse' : isPaused ? 'bg-warning' : 'bg-text-placeholder';
                return (
                    <div className="h-full flex flex-col items-center text-center px-2 overflow-y-auto custom-scrollbar">
                        <div className="flex-1 flex flex-col items-center justify-center min-h-0">
                            {/* Status-Dot */}
                            <div className={`flex items-center gap-2 ${isShort ? 'mb-1.5' : 'mb-3'}`}>
                                <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
                                <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">{statusLabel}</span>
                            </div>

                            {/* Großer Timer — läuft weiter über Pausen hinweg, nur Stopp setzt zurück */}
                            <div className={`font-black tabular-nums tracking-tight ${isIdle ? 'text-text-placeholder' : 'text-text-primary'} ${isNarrow ? 'text-2xl' : 'text-4xl'}`}>
                                {fmtHms(shiftTotal)}
                            </div>
                            {!isIdle && firstClockInToday && !isVeryNarrow && (
                                <div className="text-[11px] text-text-muted mt-1">
                                    seit {fmtHm(firstClockInToday)} Uhr
                                </div>
                            )}

                            {/* Start/Stopp + Pause/Weiter */}
                            <div className={`flex items-center gap-2 ${isShort ? 'mt-3' : 'mt-5'}`}>
                                <button
                                    onClick={isIdle ? handleShiftStart : handleShiftStop}
                                    className={`flex items-center gap-2 rounded-2xl font-bold transition-all shadow-lg ${isNarrow ? 'px-3 py-2 text-xs' : 'px-5 py-3 text-sm'} ${
                                        isIdle
                                            ? 'bg-success text-white hover:brightness-110 shadow-success/20'
                                            : 'bg-danger text-white hover:brightness-110 shadow-danger/20'
                                    }`}
                                >
                                    {isIdle ? <Play size={isNarrow ? 12 : 15} fill="currentColor" /> : <Square size={isNarrow ? 12 : 15} fill="currentColor" />}
                                    {isIdle ? 'Start' : 'Stopp'}
                                </button>
                                <button
                                    onClick={isRunning ? handleShiftPause : isPaused ? handleShiftResume : undefined}
                                    disabled={isIdle}
                                    title={isIdle ? 'Erst starten, um zu pausieren' : isPaused ? 'Weiterarbeiten' : 'Pausieren'}
                                    className={`flex items-center gap-2 rounded-2xl font-bold transition-all ${isNarrow ? 'px-3 py-2 text-xs' : 'px-5 py-3 text-sm'} ${
                                        isRunning
                                            ? 'bg-warning text-white hover:brightness-110 shadow-lg shadow-warning/20'
                                            : isPaused
                                                ? 'bg-success text-white hover:brightness-110 shadow-lg shadow-success/20'
                                                : 'bg-subtle text-text-placeholder cursor-not-allowed opacity-60'
                                    }`}
                                >
                                    {isPaused ? <Play size={isNarrow ? 12 : 15} fill="currentColor" /> : <Pause size={isNarrow ? 12 : 15} fill="currentColor" />}
                                    {isPaused ? 'Weiter' : 'Pause'}
                                </button>
                            </div>
                        </div>

                        {/* Heute gesamt + Tages-Timeline — Timeline entfällt bei wenig Höhe */}
                        <div className={`border-t border-default w-full shrink-0 ${isShort ? 'mt-2 pt-2' : 'mt-4 pt-4'}`}>
                            <div className="flex items-baseline justify-between">
                                <div className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Heute gesamt</div>
                                <div className="text-base font-black text-text-primary tabular-nums">{attendanceTotalToday.toFixed(2)} h</div>
                            </div>

                            {!isShort && todayAttendanceSegments.length > 0 && (
                                <div className="mt-2.5 flex items-stretch gap-1.5 overflow-x-auto custom-scrollbar pb-1 snap-x snap-mandatory">
                                    {todayAttendanceSegments.map((seg, i) => (
                                        seg.type === 'work' ? (
                                            <button
                                                key={i}
                                                onClick={() => { if (seg.session) { setAttendanceEntryToEdit(seg.session); setShowAttendanceModal(true); } }}
                                                title="Bearbeiten"
                                                className="shrink-0 snap-start flex flex-col items-center gap-1 px-3 py-2 rounded-xl border border-default hover:border-accent hover:bg-hover transition text-center"
                                            >
                                                <span className="flex flex-col items-center">
                                                    <ArrowRight size={10} className="text-success translate-x-0.5" strokeWidth={2.5} />
                                                    <ArrowLeft size={10} className="text-danger -translate-x-0.5" strokeWidth={2.5} />
                                                </span>
                                                <span className="text-[11px] text-text-secondary font-medium tabular-nums whitespace-nowrap">
                                                    {fmtHm(seg.start)}–{seg.end ? fmtHm(seg.end) : '…'}
                                                </span>
                                            </button>
                                        ) : (
                                            <div
                                                key={i}
                                                className="shrink-0 snap-start flex flex-col items-center gap-1 px-3 py-2 rounded-xl border border-transparent text-center"
                                            >
                                                <Pause size={10} className="text-warning" fill="currentColor" />
                                                <span className="text-[11px] text-text-placeholder font-medium tabular-nums whitespace-nowrap">
                                                    {fmtHm(seg.start)}–{seg.end ? fmtHm(seg.end) : '…'}
                                                </span>
                                            </div>
                                        )
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                );
            }
            case 'time_tracking':
                return (
                    <div className="h-full flex flex-col">
                        <div className="flex-1 overflow-y-auto pr-1 space-y-2 custom-scrollbar pb-14">
                            {todayEntries.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-text-placeholder opacity-60 py-8">
                                    <Clock size={32} strokeWidth={1.5} />
                                    <span className="text-xs font-medium mt-2">Noch keine Einträge heute</span>
                                </div>
                            ) : (
                                todayEntries.map((entry: any) => (
                                    <div
                                        key={entry.id}
                                        onClick={() => { setEntryToEdit(entry); setShowAddTimeModal(true); }}
                                        className="group flex items-center justify-between p-3 rounded-xl hover:bg-hover hover:shadow-sm border border-transparent hover:border-default transition-all cursor-pointer"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold text-text-primary">{entry.hours}h</span>
                                                <span className="text-xs text-text-muted truncate">{entry.projects?.title || 'Intern'}</span>
                                            </div>
                                            {!isNarrow && (
                                                <div className="text-[10px] text-text-placeholder truncate mt-0.5">{entry.description || 'Keine Beschreibung'}</div>
                                            )}
                                        </div>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setEntryToEdit(entry); setShowAddTimeModal(true); }}
                                            className="opacity-0 group-hover:opacity-100 p-2 text-text-muted hover:text-accent transition-all"
                                        >
                                            <Settings2 size={14} />
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                        <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between bg-surface/80 backdrop-blur-md p-3 rounded-2xl border border-default shadow-lg">
                            <div className="flex flex-col min-w-0">
                                <span className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Heute Gesamt</span>
                                <span className="text-xl font-black text-text-primary">{todayTotal.toFixed(2)}h</span>
                            </div>
                            <button
                                onClick={() => { setEntryToEdit(undefined); setShowAddTimeModal(true); }}
                                className="w-10 h-10 bg-text-primary text-surface rounded-full flex items-center justify-center hover:scale-105 transition-all shadow-md shadow-gray-200 shrink-0"
                            >
                                <Plus size={18} strokeWidth={3} />
                            </button>
                        </div>
                    </div>
                );
            case 'deadlines':
                return (
                    <div className="h-full flex flex-col">
                        {deadlines.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-text-placeholder opacity-60">
                                <Calendar size={32} strokeWidth={1.5} />
                                <span className="text-xs font-medium mt-2">Keine anstehenden Termine</span>
                            </div>
                        ) : (
                            <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar pr-1">
                                {deadlines.map(p => {
                                    const isOverdue = new Date(p.deadline!) < new Date();
                                    return (
                                        <a
                                            key={p.id}
                                            href={`/projekte/${p.id}`}
                                            onClick={(e) => spaLinkClick(e, () => onSelectProject(p))}
                                            className={`group/item w-full flex items-center gap-3 rounded-2xl bg-warning-subtle border border-warning-border hover:border-accent hover:bg-accent-subtle/30 hover:shadow-sm transition-all text-left cursor-pointer ${isShort ? 'p-2.5' : 'p-3'}`}
                                        >
                                            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${getDeadlineColorClass(p.deadline!)}`} />
                                            <span className="text-sm font-bold text-text-primary truncate flex-1 group-hover/item:text-accent transition-colors">{p.title}</span>
                                            <span className={`text-[10px] font-bold shrink-0 ${isOverdue ? 'text-danger' : 'text-text-muted'}`}>{new Date(p.deadline!).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}.</span>
                                            {!isVeryNarrow && (
                                                <ArrowRight size={12} className="text-text-placeholder opacity-0 group-hover/item:opacity-100 group-hover/item:translate-x-0 -translate-x-1 transition-all flex-shrink-0" />
                                            )}
                                        </a>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            case 'resource_planning': {
                const { year: isoYear, week: isoWeek } = getISOWeek(new Date());
                const weekAllocations = (allocations || []).filter(
                    (a: any) => a.year === isoYear && a.week_number === isoWeek
                );
                const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const;
                const dayLabels = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];

                if (weekAllocations.length === 0) {
                    return (
                        <div className="h-full flex flex-col items-center justify-center gap-3">
                            <Calendar size={32} strokeWidth={1.5} className="text-text-placeholder opacity-40" />
                            <span className="text-sm font-medium text-text-muted">Keine Einplanung diese Woche</span>
                            <Link href="/ressourcen" className="text-xs font-bold text-accent hover:underline">Ressourcenplan öffnen →</Link>
                        </div>
                    );
                }

                const totalHours = weekAllocations.reduce((sum: number, a: any) =>
                    sum + days.reduce((s, d) => s + (Number(a[d]) || 0), 0), 0
                );

                // Bei wenig Breite passt die Mo-Fr-Aufschlüsselung nicht mehr lesbar
                // hin — dann nur Projekt + Wochensumme zeigen, Detail bleibt im
                // vollen Ressourcenplan.
                const compact = w <= 6;

                return (
                    <div className="h-full flex flex-col">
                        {compact ? (
                            <div className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest pb-2 mb-2 border-b border-default">
                                Projekte diese Woche
                            </div>
                        ) : (
                            <div className="grid grid-cols-6 gap-1 text-[10px] font-bold text-text-placeholder uppercase tracking-widest text-center pb-2 mb-2 border-b border-default">
                                <span className="text-left">Projekt</span>
                                {dayLabels.map(d => <span key={d}>{d}</span>)}
                            </div>
                        )}
                        <div className="flex-1 overflow-y-auto space-y-1 custom-scrollbar">
                            {weekAllocations.map((a: any) => {
                                const proj = projects.find(p => p.id === a.project_id);
                                const rowTotal = days.reduce((s, d) => s + (Number(a[d]) || 0), 0);
                                return compact ? (
                                    <div key={a.id} className="flex items-center justify-between gap-2 py-2 px-1 rounded-xl hover:bg-hover transition-colors">
                                        <span className="text-xs font-semibold text-text-primary truncate leading-tight">{proj?.title || '—'}</span>
                                        <span className="text-xs font-bold text-accent bg-accent/10 rounded-lg px-1.5 py-0.5 shrink-0">{rowTotal}h</span>
                                    </div>
                                ) : (
                                    <div key={a.id} className="grid grid-cols-6 gap-1 items-center py-2 px-1 rounded-xl hover:bg-hover transition-colors group">
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-xs font-semibold text-text-primary truncate leading-tight">{proj?.title || '—'}</span>
                                            <span className="text-[10px] text-text-placeholder font-medium">{rowTotal}h</span>
                                        </div>
                                        {days.map(day => {
                                            const h = Number(a[day]) || 0;
                                            return (
                                                <div key={day} className="flex items-center justify-center">
                                                    {h > 0 ? (
                                                        <span className="text-xs font-bold text-accent bg-accent/10 rounded-lg px-1.5 py-0.5 min-w-[28px] text-center">{h}h</span>
                                                    ) : (
                                                        <span className="text-[10px] text-text-placeholder opacity-30">–</span>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                        <div className="pt-3 mt-2 border-t border-default flex items-center justify-between">
                            <span className="text-[10px] font-bold text-text-placeholder uppercase tracking-widest">{totalHours}h diese Woche</span>
                            <Link href="/ressourcen" className="text-[10px] font-bold text-accent hover:underline uppercase tracking-widest">Ressourcenplan →</Link>
                        </div>
                    </div>
                );
            }
            case 'favorite_projects':
                return (
                    <div className="h-full flex flex-col gap-3">
                        {favoriteProjects.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-text-muted py-8">
                                <Star size={32} strokeWidth={1.5} className="opacity-40" />
                                <span className="text-xs font-medium mt-3">Noch keine Favoriten</span>
                            </div>
                        ) : (
                            favoriteProjects.map(p => (
                                <a
                                    key={p.id}
                                    href={`/projekte/${p.id}`}
                                    onClick={(e) => spaLinkClick(e, () => onSelectProject(p))}
                                    className={`group relative flex items-center gap-4 bg-surface/50 backdrop-blur-sm border border-default hover:border-accent/40 hover:bg-accent-subtle/30 rounded-2xl transition-all w-full text-left shadow-sm hover:shadow-md ${isShort ? 'p-3' : 'p-4'}`}
                                >
                                    <div className={`rounded-xl bg-surface border border-default flex items-center justify-center text-warning group-hover:scale-110 transition-transform shrink-0 ${isNarrow ? 'w-8 h-8' : 'w-10 h-10'}`}>
                                        <Star size={isNarrow ? 14 : 18} fill="currentColor" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <span className="block text-sm font-bold text-text-primary truncate">{p.title}</span>
                                        {!isNarrow && p.clients?.name && (
                                            <span className="block text-[10px] font-medium text-text-muted uppercase tracking-widest mt-0.5">{p.clients.name}</span>
                                        )}
                                    </div>
                                    {!isVeryNarrow && (
                                        <ArrowRight size={16} className="text-text-placeholder opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                                    )}
                                </a>
                            ))
                        )}
                    </div>
                );
            case 'private_todos':
                return (
                    <div className="h-full flex flex-col">
                        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1 space-y-3 custom-scrollbar">
                            {userPersonalTodos.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-text-placeholder opacity-60 py-8">
                                    <CheckCircle2 size={32} strokeWidth={1.5} />
                                    <span className="text-xs font-medium mt-2">Private Liste leer</span>
                                </div>
                            ) : (
                                userPersonalTodos.filter(t => !t.parent_id || pendingIds.has(t.id)).map(t => {
                                    const isPending = pendingIds.has(t.id);
                                    const isDoneEffective = t.is_done || isPending;
                                    const isOverdue = t.deadline && new Date(t.deadline) < new Date();

                                    return (
                                        <div
                                            key={t.id}
                                            onClick={() => setSelectedTask(t as any)}
                                            className={`group/item relative flex items-start gap-3 rounded-2xl hover:bg-hover transition-all border border-transparent hover:border-default hover:shadow-sm cursor-pointer ${isShort ? 'p-3' : 'p-4'}`}
                                        >
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleToggleTodoWithDelay(t.id, isDoneEffective); }}
                                                className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all flex-shrink-0 ${isDoneEffective ? 'bg-success border-success' : 'border-text-placeholder group-hover/item:border-success'}`}
                                                title={isDoneEffective ? 'Als offen markieren' : 'Als erledigt markieren'}
                                            >
                                                {isDoneEffective && <Check size={10} className="text-white" />}
                                            </button>
                                            <div className="flex-1 min-w-0">
                                                <div className={`text-sm font-semibold transition-all leading-tight line-clamp-2 ${isDoneEffective ? 'text-text-placeholder line-through' : 'text-text-primary group-hover/item:text-accent'}`}>
                                                    {t.title}
                                                </div>
                                                {t.deadline && (
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <span className={`flex items-center gap-1 text-[10px] font-medium ${isOverdue ? 'text-danger' : 'text-text-muted'}`}>
                                                            <Calendar size={10} />
                                                            {new Date(t.deadline).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Subtle hover indicator */}
                                            {!isVeryNarrow && (
                                                <ArrowRight
                                                    size={14}
                                                    className="text-text-placeholder opacity-0 group-hover/item:opacity-100 group-hover/item:translate-x-0 -translate-x-1 transition-all duration-200 mt-1 flex-shrink-0"
                                                />
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    // ─── Render ───────────────────────────────────────────────────
    if (loading && !currentUser) return <DashboardSkeleton />;
    if (!currentUser) return null;

    return (
        <div className="min-h-screen p-6 md:p-10 max-w-[1920px] mx-auto animate-in fade-in duration-500">

            {/* Header */}
            <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-12">
                <div>
                    <h1 className="text-3xl md:text-4xl font-black text-text-primary tracking-tight leading-none">{getGreeting()}, {currentUser.name.split(' ')[0]}.</h1>
                    <p className="text-text-secondary font-medium mt-2">Hier ist dein Überblick für heute.</p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-3 shrink-0">
                    <button
                        onClick={() => window.dispatchEvent(new CustomEvent('agentur-os-open-search'))}
                        className="w-11 h-11 bg-surface border border-default rounded-xl text-text-muted flex items-center justify-center hover:border-accent hover:text-accent hover:shadow-md transition-all group"
                        title="Suche (Cmd+K)"
                    >
                        <Search size={20} strokeWidth={2.5} />
                    </button>
                    {isEditMode && (
                        <button onClick={() => setShowGallery(true)} className="bg-surface border border-default hover:border-accent text-text-secondary hover:text-accent px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all shadow-sm flex items-center gap-2 animate-in fade-in slide-in-from-right-4">
                            <Plus size={16} strokeWidth={3} /> Widget
                        </button>
                    )}
                    <div className="relative" ref={addMenuRef}>
                        <button
                            onClick={() => setShowAddMenu(!showAddMenu)}
                            className="bg-text-primary hover:bg-black dark:hover:bg-hover text-surface px-6 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all shadow-lg flex items-center gap-2"
                        >
                            <Plus size={16} strokeWidth={3} /> Aktionen
                        </button>

                        {showAddMenu && (
                            <div className="absolute top-full right-0 mt-2 w-64 bg-surface rounded-2xl shadow-xl border border-default py-2 z-[200] animate-in fade-in slide-in-from-top-1">
                                <button
                                    onClick={() => { onQuickAction('create_project'); setShowAddMenu(false); }}
                                    className="w-full text-left px-3 py-2.5 text-[13px] font-medium text-text-primary hover:bg-hover transition-colors flex items-center gap-3"
                                >
                                    <div className="w-8 h-8 rounded-lg bg-accent-subtle/30 text-accent flex items-center justify-center shrink-0">
                                        <BriefcaseIcon size={15} strokeWidth={2.5} />
                                    </div>
                                    Projekt anlegen
                                </button>
                                <button
                                    onClick={() => { onQuickAction('create_client'); setShowAddMenu(false); }}
                                    className="w-full text-left px-3 py-2.5 text-[13px] font-medium text-text-primary hover:bg-hover transition-colors flex items-center gap-3"
                                >
                                    <div className="w-8 h-8 rounded-lg bg-success-subtle text-success flex items-center justify-center shrink-0">
                                        <Users size={15} strokeWidth={2.5} />
                                    </div>
                                    Kunde anlegen
                                </button>
                                <div className="my-1.5 mx-3 border-t border-default" />
                                <div className="px-3 pt-1 pb-1 ds-caption text-text-placeholder">Sammeldokument</div>
                                <button
                                    onClick={() => { setShowAddMenu(false); setCollectiveSearch(''); setCollectivePicker('invoice'); }}
                                    className="w-full text-left px-3 py-2.5 text-[13px] font-medium text-text-primary hover:bg-hover transition-colors flex items-center gap-3"
                                >
                                    <div className="w-8 h-8 rounded-lg bg-accent-subtle/30 text-accent flex items-center justify-center shrink-0">
                                        <Receipt size={15} strokeWidth={2.5} />
                                    </div>
                                    Sammelrechnung
                                </button>
                                <button
                                    onClick={() => { setShowAddMenu(false); setCollectiveSearch(''); setCollectivePicker('offer'); }}
                                    className="w-full text-left px-3 py-2.5 text-[13px] font-medium text-text-primary hover:bg-hover transition-colors flex items-center gap-3"
                                >
                                    <div className="w-8 h-8 rounded-lg bg-info-subtle text-info flex items-center justify-center shrink-0">
                                        <FileText size={15} strokeWidth={2.5} />
                                    </div>
                                    Sammelangebot
                                </button>
                            </div>
                        )}
                    </div>
                    {/* Dashboard-Layout anpassen / fertig */}
                    <button
                        onClick={() => setIsEditMode(!isEditMode)}
                        title={isEditMode ? 'Anpassen beenden' : 'Dashboard-Layout anpassen'}
                        className={`h-11 px-4 rounded-xl flex items-center gap-2 text-[13px] font-semibold transition-all ${isEditMode ? 'bg-accent text-accent-text shadow-lg shadow-accent/20' : 'bg-surface border border-default text-text-secondary hover:text-text-primary hover:border-accent'}`}
                    >
                        {isEditMode ? <><Check size={17} strokeWidth={3} /> Fertig</> : <><SlidersHorizontal size={16} /> Anpassen</>}
                    </button>
                </div>
            </header>

            {/* Grid Layout */}
            <div className="relative">
                <ResponsiveGridLayout
                    className="layout"
                    layouts={{ lg: layoutState }}
                    breakpoints={GRID_COLS}
                    cols={GRID_COLS}
                    rowHeight={ROW_HEIGHT}
                    isDraggable={isEditMode}
                    isResizable={isEditMode}
                    onLayoutChange={(layout) => handleLayoutChange(layout as any)}
                    onDragStop={(layout) => saveLayout(layout as any)}
                    onResizeStop={(layout) => saveLayout(layout as any)}
                    margin={[24, 24]}
                    containerPadding={[0, 0]}
                    draggableHandle=".drag-handle"
                >
                    {visibleWidgets.map(widget => {
                        const info = allAvailableWidgets.find(i => i.id === widget.id);
                        if (!info) return <div key={widget.id} data-grid={{ x: 0, y: 0, w: 4, h: 6 }}>Unknown Widget</div>;

                        const headerNarrow = widget.w <= 3;
                        return (
                            <div key={widget.id} className="group relative flex flex-col bg-surface rounded-3xl shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)] border border-transparent dark:border-default transition-shadow">
                                {/* Header */}
                                <div className={`flex items-center gap-3 shrink-0 drag-handle !opacity-100 hover:!opacity-100 cursor-grab active:cursor-grabbing ${headerNarrow ? 'p-4 pb-2' : 'p-6 pb-2'}`}>
                                    <div className={`rounded-xl bg-accent-subtle/30 ${widgetIconColor(info.color)} flex items-center justify-center shrink-0 ${headerNarrow ? 'w-7 h-7' : 'w-8 h-8'}`}>
                                        <info.icon size={headerNarrow ? 14 : 16} strokeWidth={2.5} />
                                    </div>
                                    <span className="text-base font-bold text-text-primary tracking-tight truncate min-w-0">{info.title}</span>

                                    <div className="ml-auto flex items-center gap-4 shrink-0">
                                        {/* Sort Selection for tasks */}
                                        {(widget.id === 'assigned_todos' || widget.id === 'private_todos') && (
                                            <div className="relative">
                                                <button
                                                    onClick={() => widget.id === 'assigned_todos' ? setShowAssignedSortMenu(!showAssignedSortMenu) : setShowPersonalSortMenu(!showPersonalSortMenu)}
                                                    title="Sortieren"
                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-subtle border border-default text-text-muted hover:text-text-primary hover:border-accent transition-all font-bold text-[10px] uppercase tracking-widest"
                                                >
                                                    <Filter size={12} />
                                                    {!headerNarrow && <span>Sortieren</span>}
                                                </button>

                                                {(widget.id === 'assigned_todos' ? showAssignedSortMenu : showPersonalSortMenu) && (
                                                    <div className="absolute top-full right-0 mt-2 w-40 bg-surface rounded-2xl shadow-xl border border-default py-2 z-[100] animate-in fade-in slide-in-from-top-1">
                                                        {[
                                                            { id: 'deadline', label: 'Nach Datum', icon: Calendar },
                                                            { id: 'recent', label: 'Zuletzt hinzugefügt', icon: Plus },
                                                            { id: 'manual', label: 'Manuell', icon: Layout }
                                                        ].map((option) => (
                                                            <button
                                                                key={option.id}
                                                                onClick={() => {
                                                                    if (widget.id === 'assigned_todos') {
                                                                        setAssignedSort(option.id as any);
                                                                        setShowAssignedSortMenu(false);
                                                                    } else {
                                                                        setPersonalSort(option.id as any);
                                                                        setShowPersonalSortMenu(false);
                                                                    }
                                                                }}
                                                                className={`w-full text-left px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center justify-between ${(widget.id === 'assigned_todos' ? assignedSort : personalSort) === option.id
                                                                    ? 'text-accent bg-accent-subtle/30'
                                                                    : 'text-text-muted hover:bg-hover'
                                                                    }`}
                                                            >
                                                                <span className="flex items-center gap-2">
                                                                    <option.icon size={12} />
                                                                    {option.label}
                                                                </span>
                                                                {(widget.id === 'assigned_todos' ? assignedSort : personalSort) === option.id && <Check size={10} />}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {widget.id === 'assigned_todos' && (
                                            <span className="w-6 h-6 rounded-full bg-text-primary text-surface text-[10px] font-black flex items-center justify-center shadow-lg">
                                                {assignedTasks.length}
                                            </span>
                                        )}
                                        {widget.id === 'private_todos' && (
                                            <span className="w-6 h-6 rounded-full bg-text-primary text-surface text-[10px] font-black flex items-center justify-center shadow-lg">
                                                {userPersonalTodos.length}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Content */}
                                <div className={`flex-1 overflow-hidden ${headerNarrow ? 'p-4 pt-2' : 'p-6 pt-2'}`}>
                                    {renderWidgetContent(widget.id, widget.w, widget.h)}
                                </div>

                                {/* Edit Mode Controls */}
                                {isEditMode && (
                                    <>
                                        <div className="absolute inset-0 border-2 border-accent/20 rounded-3xl pointer-events-none" />
                                        <button
                                            onClick={() => handleRemoveWidget(widget.id)}
                                            className="absolute -top-2 -right-2 w-8 h-8 bg-danger text-white rounded-full flex items-center justify-center shadow-md hover:scale-110 transition-transform cursor-pointer z-50"
                                        >
                                            <Minus size={16} strokeWidth={4} />
                                        </button>
                                        {/* Resize Handle Override - react-grid-layout adds its own handle, but we can style it or overlay */}
                                    </>
                                )}
                            </div>
                        );
                    })}
                </ResponsiveGridLayout>

                {/* Empty State — shown only when user has explicitly removed every widget */}
                {visibleWidgets.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-24 border-2 border-dashed border-default rounded-3xl gap-6 animate-in fade-in duration-300">
                        <div className="w-16 h-16 rounded-3xl bg-subtle border border-default flex items-center justify-center">
                            <Layout size={28} className="text-text-placeholder" />
                        </div>
                        <div className="text-center">
                            <p className="text-base font-bold text-text-primary mb-1">Dashboard ist leer</p>
                            <p className="text-sm text-text-muted">Füge Widgets hinzu um deinen Arbeitsbereich zu gestalten.</p>
                        </div>
                        <button
                            onClick={() => { setIsEditMode(true); setShowGallery(true); }}
                            className="flex items-center gap-2 bg-accent text-accent-text px-6 py-3 rounded-xl text-sm font-bold hover:brightness-110 transition-all shadow-sm"
                        >
                            <Plus size={16} strokeWidth={3} /> Widgets hinzufügen
                        </button>
                    </div>
                )}
            </div>

            {/* Widget Gallery Modal */}
            {showGallery && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-8 bg-black/40 backdrop-blur-md animate-in fade-in">
                    <div className="bg-surface rounded-3xl shadow-2xl w-full max-w-4xl overflow-hidden animate-in zoom-in-95 p-12 border border-default">
                        <div className="flex justify-between items-center mb-10">
                            <h2 className="text-3xl font-black text-text-primary">Widget hinzufügen</h2>
                            <button onClick={() => setShowGallery(false)} className="w-10 h-10 rounded-full bg-subtle flex items-center justify-center hover:bg-hover"><Plus size={24} className="rotate-45" /></button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {availableWidgets.filter(w => !currentWidgets.find(cw => cw.id === w.id)).map(w => (
                                <button key={w.id} onClick={() => handleAddWidget(w.id as WidgetId)} className="flex items-center gap-4 p-6 rounded-3xl border-2 border-default hover:border-accent hover:bg-accent-subtle/30 transition-all text-left group">
                                    <div className={`w-12 h-12 rounded-2xl ${widgetTileColor(w.color)} ${widgetIconColor(w.color)} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                                        <w.icon size={24} />
                                    </div>
                                    <span className="font-bold text-text-primary">{w.title}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            <TimeEntryModal isOpen={showAddTimeModal} onClose={() => setShowAddTimeModal(false)} currentUser={currentUser} projects={projects} entryToEdit={entryToEdit} onEntryCreated={() => { fetchData(); setShowAddTimeModal(false); }} />

            {currentUser?.organization_id && (
                <AttendanceEntryModal
                    isOpen={showAttendanceModal}
                    onClose={() => setShowAttendanceModal(false)}
                    organizationId={currentUser.organization_id}
                    employeeId={currentUser.id}
                    entryToEdit={attendanceEntryToEdit}
                    onSaved={() => { fetchData(); setShowAttendanceModal(false); }}
                />
            )}

            {/* Sammeldokument: Kunde auswählen → zur Projektauswahl im Kunden-Cockpit */}
            {collectivePicker && (
                <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] px-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setCollectivePicker(null)}>
                    <div className="w-full max-w-md bg-surface rounded-2xl shadow-2xl border border-default overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        <div className="px-5 py-4 border-b border-default flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <span className="w-8 h-8 rounded-lg bg-accent-subtle flex items-center justify-center text-accent">
                                    {collectivePicker === 'invoice' ? <Receipt size={16} /> : <FileText size={16} />}
                                </span>
                                <div>
                                    <div className="text-[15px] font-semibold text-text-primary leading-tight">{collectivePicker === 'invoice' ? 'Sammelrechnung' : 'Sammelangebot'}</div>
                                    <div className="text-[12px] text-text-muted">Für welchen Kunden?</div>
                                </div>
                            </div>
                            <button onClick={() => setCollectivePicker(null)} className="btn-ghost"><X size={18} /></button>
                        </div>
                        <div className="p-3">
                            <input
                                autoFocus
                                value={collectiveSearch}
                                onChange={e => setCollectiveSearch(e.target.value)}
                                placeholder="Kunde suchen…"
                                className="input-field mb-2"
                            />
                            <div className="max-h-[44vh] overflow-y-auto -mx-1 px-1 space-y-1">
                                {(clients || [])
                                    .filter(c => c.name.toLowerCase().includes(collectiveSearch.toLowerCase()))
                                    .map(c => (
                                        <button
                                            key={c.id}
                                            onClick={() => { const t = collectivePicker; setCollectivePicker(null); router.push(`/clients/${c.id}?collective=${t}`); }}
                                            className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-hover transition-colors text-left"
                                        >
                                            <span className="w-9 h-9 rounded-lg bg-subtle border border-default flex items-center justify-center text-[12px] font-bold text-text-secondary shrink-0 overflow-hidden">
                                                {c.logo_url ? <img src={c.logo_url} alt="" className="w-full h-full object-contain" /> : c.name.substring(0, 2).toUpperCase()}
                                            </span>
                                            <span className="flex-1 min-w-0 text-[14px] font-semibold text-text-primary truncate">{c.name}</span>
                                            <ArrowRight size={15} className="text-text-placeholder shrink-0" />
                                        </button>
                                    ))}
                                {(clients || []).filter(c => c.name.toLowerCase().includes(collectiveSearch.toLowerCase())).length === 0 && (
                                    <div className="text-center py-8 text-[13px] text-text-placeholder">Keine Kunden gefunden.</div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {selectedTask && (
                <TaskDetailSidebar
                    task={selectedTask}
                    employees={employees}
                    projects={projects}
                    onClose={() => setSelectedTask(null)}
                    onTaskClick={(t) => setSelectedTask(t)}
                    onUpdate={async (id, updates) => {
                        const { error } = await supabase.from('todos').update(updates).eq('id', id);
                        if (!error) fetchData();
                    }}
                    onDelete={async (id) => {
                        setConfirmConfig({
                            title: 'Aufgabe löschen?',
                            message: 'Möchtest du diese Aufgabe wirklich unwiderruflich löschen?',
                            onConfirm: async () => {
                                const { error } = await supabase.from('todos').delete().eq('id', id);
                                if (!error) {
                                    setSelectedTask(null);
                                    fetchData();
                                }
                                setConfirmConfig(null);
                            }
                        });
                    }}
                    onRefresh={fetchData}
                />
            )}

            <ConfirmModal
                isOpen={!!confirmConfig}
                onCancel={() => setConfirmConfig(null)}
                onConfirm={confirmConfig?.onConfirm || (() => { })}
                title={confirmConfig?.title || ''}
                message={confirmConfig?.message || ''}
            />
        </div>
    );
}
