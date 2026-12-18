'use client';

import ScreenSkeleton from './UI/ScreenSkeleton';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '../supabaseClient';
import { Project, Client, Employee, Todo, OrganizationFeature, FEATURE_CATALOG, AttendanceEntry, ProjectTimer } from '../types';
import { AppContext } from '../context/AppContext';
import { CalendarDataProvider } from '../context/CalendarDataContext';
import MainSidebar, { SidebarView } from './MainSidebar';
import LoginScreen from './LoginScreen';
import OrgPicker, { MyOrganization } from './OrgPicker';
import GlobalSearch from './GlobalSearch';
import WelcomeModal from './UI/WelcomeModal';
import ImpersonationBanner from './SuperAdmin/ImpersonationBanner';
import FeedbackWidget from './Feedback/FeedbackWidget';
import { Toaster, toast } from 'sonner';
import i18n from '../i18n/config';
import { isLocale } from '../i18n/config';
import { useTheme } from '../hooks/useTheme';
import { validateAttendanceEntry } from '../utils/attendanceValidation';
import { useShift } from '../hooks/useShift';
import { findOwnEmployee } from '../utils/employee';
import { timerSeconds } from '../utils/projectTimer';
import TimerBookingModal from './TimeTracking/TimerBookingModal';
import {
    StoredAccount, getAccounts, upsertAccount, updateAccountMeta,
    removeAccount as removeAccountFromVault, subscribeAccounts,
} from '../utils/accountVault';

// Textschlüssel des Moduls, aus dem man kommt: der Rücksprung in der Detailansicht heißt wie der Menüpunkt.
const MODULES: [string, string][] = [
    ['/dashboard', 'nav.dashboard'], ['/aufgaben', 'nav.tasks'], ['/ressourcen', 'nav.resources'], ['/zeiterfassung', 'nav.timeTracking'],
    ['/kalender', 'nav.calendar'], ['/reporting', 'nav.reporting'], ['/rechnungen', 'nav.invoicesRegister'], ['/abwesenheiten', 'nav.absences'],
    ['/einstellungen', 'nav.settings'], ['/clients/', 'nav.clients'],
];
const moduleLabel = (path: string) => MODULES.find(([prefix]) => path.startsWith(prefix))?.[1] ?? 'nav.projects';

export default function ClientAppShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();

    const [session, setSession] = useState<any>(null);
    const [loadingSession, setLoadingSession] = useState(true);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    // Data
    const [clients, setClients] = useState<Client[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [departments, setDepartments] = useState<any[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [allocations, setAllocations] = useState<any[]>([]);
    const [members, setMembers] = useState<any[]>([]);
    const [timeEntries, setTimeEntries] = useState<any[]>([]);
    const [attendanceToday, setAttendanceToday] = useState<AttendanceEntry[]>([]);
    const [projectTimer, setProjectTimer] = useState<ProjectTimer | null>(null);
    const [bookingDay, setBookingDay] = useState<Date>();
    const [timerBookingOpen, setTimerBookingOpen] = useState(false);
    const [personalTodos, setPersonalTodos] = useState<Todo[]>([]);
    const [agencySettings, setAgencySettings] = useState<any>(null);
    const [orgFeatures, setOrgFeatures] = useState<OrganizationFeature[]>([]);
    const [showWelcome, setShowWelcome] = useState(false);
    const [previousModule, setPreviousModule] = useState<{ path: string; label: string }>({ path: '/uebersicht', label: 'nav.projects' });

    // Multi-Account / Agentur-Switcher (verschiedene E-Mails, separate Sessions im Vault)
    const [accounts, setAccounts] = useState<StoredAccount[]>([]);
    const [addingAccount, setAddingAccount] = useState(false);
    const [switchingAccount, setSwitchingAccount] = useState(false);
    const prevSessionUserIdRef = useRef<string | undefined>(undefined);

    // Multi-Org / Agentur-Auswahl (dieselbe E-Mail, mehrere employees-Zeilen —
    // eine pro Organisations-Mitgliedschaft, siehe supabase/multi_org_migration.sql)
    const [myOrganizations, setMyOrganizations] = useState<MyOrganization[]>([]);
    const [activeOrganizationId, setActiveOrganizationId] = useState<string | undefined>(undefined);
    const [showOrgPicker, setShowOrgPicker] = useState(false);

    const currentUser = findOwnEmployee(employees, session);
    const orgId = activeOrganizationId;

    // Theme — pass employeeId so prefs sync to Supabase
    const { prefs: themePrefs, updateThemePrefs, isSidebarExpanded, setSidebarExpanded, loaded: themeLoaded } = useTheme(currentUser?.id);

    // State mapping for Sidebar highlighting
    const getSidebarView = (): SidebarView => {
        if (!pathname) return 'dashboard';
        if (pathname.startsWith('/uebersicht') || pathname.startsWith('/projekte')) return 'projects_overview';
        if (pathname.startsWith('/aufgaben')) return 'global_tasks';
        if (pathname.startsWith('/ressourcen')) return 'resource_planning';
        if (pathname.startsWith('/zeiterfassung')) return 'time_tracking';
        if (pathname.startsWith('/einstellungen')) return 'settings';
        if (pathname.startsWith('/kalender')) return 'kalender';
        if (pathname.startsWith('/clients')) return 'clients';
        if (pathname.startsWith('/reporting')) return 'reporting';
        if (pathname.startsWith('/rechnungen')) return 'invoices_register';
        if (pathname.startsWith('/abwesenheiten')) return 'absences';
        return 'dashboard';
    };

    // Aktive Session in den Account-Vault übernehmen (Tokens für Switcher)
    const captureSession = useCallback((s: any) => {
        if (!s?.user?.id || !s.access_token || !s.refresh_token) return;
        upsertAccount({
            id: s.user.id,
            email: s.user.email || '',
            accessToken: s.access_token,
            refreshToken: s.refresh_token,
        });
        setAccounts(getAccounts());
    }, []);

    // Daten des vorherigen Accounts verwerfen (Logout / Account-Wechsel), damit
    // nie Inhalte einer anderen Agentur kurz stehen bleiben.
    const resetData = useCallback(() => {
        setClients([]); setEmployees([]); setDepartments([]); setProjects([]);
        setAllocations([]); setMembers([]); setTimeEntries([]); setAttendanceToday([]);
        setPersonalTodos([]); setAgencySettings(null); setOrgFeatures([]);
        setProjectTimer(null); setTimerBookingOpen(false);
        setMyOrganizations([]); setActiveOrganizationId(undefined); setShowOrgPicker(false);
        setLoadError(false);
    }, []);

    // --- INIT & FETCH ---
    useEffect(() => {
        supabase.auth.getSession()
            .then(({ data: { session } }) => {
                setSession(session);
                setLoadingSession(false);
                if (session) {
                    captureSession(session);
                    prevSessionUserIdRef.current = session.user.id;
                }
            })
            .catch(() => setLoadingSession(false));

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            setSession(session);
            if (session) {
                captureSession(session);
                // Tatsächlicher Account-Wechsel (nicht nur Token-Refresh) → Daten neu laden,
                // bis dahin loading=true halten, sonst springt der Gatekeeper auf /onboarding.
                if (session.user.id !== prevSessionUserIdRef.current) {
                    if (prevSessionUserIdRef.current) resetData();
                    setLoading(true);
                    // Nur beim echten Wechsel schließen: SIGNED_IN feuert auch, wenn
                    // ein Browser-Tab wieder in den Vordergrund kommt.
                    setAddingAccount(false);
                }
                prevSessionUserIdRef.current = session.user.id;
            } else {
                prevSessionUserIdRef.current = undefined;
            }
            // Passwort-vergessen-Link angeklickt → immer zur Passwort-Setzen-Seite
            if (event === 'PASSWORD_RECOVERY') router.replace('/reset-password');
        });
        return () => subscription.unsubscribe();
    }, [captureSession, resetData, router]);

    // Vault-Liste laden + auf Änderungen (auch aus anderen Tabs) hören
    useEffect(() => {
        setAccounts(getAccounts());
        return subscribeAccounts(() => setAccounts(getAccounts()));
    }, []);

    // Merkt sich das zuletzt besuchte Modul (nicht die Projekt-Detail-Route),
    // damit der Zurück-Button im Detail „Zurück zu <Modul>" kontextsensitiv zeigt.
    useEffect(() => {
        if (!pathname || pathname.startsWith('/projekte/')) return;
        if (['/login', '/onboarding', '/reset-password', '/set-password', '/auth/callback'].includes(pathname)) return;
        setPreviousModule({ path: pathname, label: moduleLabel(pathname) });
    }, [pathname]);

    // ── Per-table refetchers (memoized so subscriptions can call them) ──
    const fetchClients = useCallback(async (organizationId: string) => {
        const { data } = await supabase.from('clients').select('*').eq('organization_id', organizationId).order('name');
        if (data) setClients(data);
    }, []);

    const fetchEmployees = useCallback(async (organizationId: string) => {
        const { data } = await supabase.from('employees').select('*').eq('organization_id', organizationId).order('name');
        if (data) setEmployees(data);
    }, []);

    const fetchDepartments = useCallback(async (organizationId: string) => {
        const { data } = await supabase.from('departments').select('*').eq('organization_id', organizationId).order('name');
        if (data) setDepartments(data);
    }, []);

    const fetchAllocations = useCallback(async (organizationId: string, employeeId: string) => {
        const { data } = await supabase.from('resource_allocations').select('*')
            .eq('organization_id', organizationId)
            .eq('employee_id', employeeId)
            .gte('year', new Date().getFullYear() - 1);
        if (data) setAllocations(data);
    }, []);

    const fetchMembers = useCallback(async () => {
        const { data } = await supabase.from('project_members').select('*');
        if (data) setMembers(data);
    }, []);

    const fetchProjects = useCallback(async (organizationId: string) => {
        // projects hat zwei FKs auf employees (project_manager_id + commissioned_by).
        // Ohne expliziten FK-Hint ist der Embed mehrdeutig und PostgREST bricht ab.
        const { data, error } = await supabase.from('projects').select(`
            *,
            employees:project_manager_id ( id, name, initials, email, phone, avatar_url ),
            clients ( * ),
            todos ( * ),
            positions:project_positions ( * )
        `).eq('organization_id', organizationId).order('created_at', { ascending: false });
        if (error) console.error('fetchProjects failed:', error.message);
        if (data) {
            const withStats = data.map((proj: any) => {
                const totalTodos = proj.todos ? proj.todos.length : 0;
                const doneTodos = proj.todos ? proj.todos.filter((t: Todo) => t.is_done).length : 0;
                const openTodosPreview = proj.todos ? proj.todos.filter((t: Todo) => !t.is_done).slice(0, 3) : [];
                return { ...proj, totalTodos, doneTodos, openTodosPreview };
            });
            setProjects(withStats as any);
        }
    }, []);

    const fetchTimeEntries = useCallback(async (employeeId: string) => {
        const { data } = await supabase.from('time_entries').select(`*, projects(job_number, title, clients(name)), positions:agency_positions(title)`)
            .eq('employee_id', employeeId)
            .gte('date', new Date(new Date().setDate(new Date().getDate() - 30)).toISOString())
            .order('date', { ascending: false });
        if (data) setTimeEntries(data as any);
    }, []);

    // Stempeluhr: heutige Sessions + jede offene Session (auch falls gestern
    // gestartet und vergessen auszustempeln).
    const fetchAttendanceToday = useCallback(async (employeeId: string) => {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const { data } = await supabase.from('attendance_entries')
            .select('*')
            .eq('employee_id', employeeId)
            .or(`clock_out.gte.${todayStart.toISOString()},clock_out.is.null`)
            .order('clock_in', { ascending: true });
        if (data) setAttendanceToday(data as AttendanceEntry[]);
    }, []);

    const fetchPersonalTodos = useCallback(async (organizationId: string, employeeId: string) => {
        const { data } = await supabase.from('todos').select(`*, employees(id, name, initials, avatar_url)`)
            .is('project_id', null).eq('organization_id', organizationId).eq('assigned_to', employeeId)
            .order('created_at', { ascending: false });
        if (data) setPersonalTodos(data as any);
    }, []);

    const fetchAgencySettings = useCallback(async (organizationId: string) => {
        const { data } = await supabase.from('agency_settings').select('*').eq('organization_id', organizationId).single();
        if (data) setAgencySettings(data);
    }, []);

    const fetchOrgFeatures = useCallback(async (organizationId: string) => {
        const { data } = await supabase.from('organization_features').select('*').eq('organization_id', organizationId);
        setOrgFeatures((data as OrganizationFeature[]) || []);
    }, []);

    // Stempeluhr: laufende Session (clock_out === null), falls vorhanden
    const openAttendance = attendanceToday.find(a => !a.clock_out) ?? null;

    const clockIn = useCallback(async (at?: Date): Promise<boolean> => {
        const empId = currentUser?.id;
        if (!empId || !orgId) return false;
        if (attendanceToday.some(a => !a.clock_out)) return true; // bereits eingestempelt
        const { error } = await supabase.from('attendance_entries').insert([{
            organization_id: orgId,
            employee_id: empId,
            clock_in: (at ?? new Date()).toISOString(),
        }]);
        if (error) { toast.error(i18n.t('clock.inError')); return false; }
        await fetchAttendanceToday(empId);
        return true;
    }, [orgId, currentUser?.id, attendanceToday, fetchAttendanceToday]);

    const clockOut = useCallback(async (at?: Date): Promise<boolean> => {
        const empId = currentUser?.id;
        const open = attendanceToday.find(a => !a.clock_out);
        if (!empId || !open) return false;
        const end = at ?? new Date();
        if (at) {
            const validation = validateAttendanceEntry({
                draft: { clockIn: new Date(open.clock_in), clockOut: end },
                editingId: open.id, existing: attendanceToday,
            });
            if (validation) { toast.error(validation); return false; }
            // The daily list omits closed intervals from previous days.
            const { data: overlaps, error: checkError } = await supabase.from('attendance_entries')
                .select('id').eq('employee_id', empId).neq('id', open.id)
                .lt('clock_in', end.toISOString()).or(`clock_out.gt.${open.clock_in},clock_out.is.null`).limit(1);
            if (checkError) { toast.error(i18n.t('clock.outError')); return false; }
            if (overlaps?.length) { toast.error(i18n.t('shiftUi.overlap')); return false; }
        }
        const { error } = await supabase.from('attendance_entries')
            .update({ clock_out: end.toISOString() })
            .eq('employee_id', empId).eq('id', open.id).eq('clock_in', open.clock_in)
            .is('clock_out', null).select('id').single();
        if (error) {
            toast.error(i18n.t('clock.outError'));
            await fetchAttendanceToday(empId);
            return false;
        }
        await fetchAttendanceToday(empId);
        return true;
    }, [currentUser?.id, attendanceToday, fetchAttendanceToday]);

    const shift = useShift({ employeeId: currentUser?.id, openAttendance, clockIn, clockOut });

    const refreshAttendance = useCallback(async () => {
        if (currentUser?.id) await fetchAttendanceToday(currentUser.id);
    }, [currentUser?.id, fetchAttendanceToday]);

    // ── Projekt-Timer ──
    // Läuft nie ohne Arbeitszeit: Start stempelt ein, Pause/Ausstempeln hält ihn an.
    const fetchProjectTimer = useCallback(async (employeeId: string) => {
        const { data, error } = await supabase.from('project_timers')
            .select('*').eq('employee_id', employeeId).maybeSingle();
        if (!error) setProjectTimer((data as ProjectTimer) ?? null);
    }, []);

    const pauseProjectTimer = useCallback(async (at?: Date) => {
        if (!projectTimer?.started_at) return true;
        const next = { started_at: null, accumulated_seconds: timerSeconds(projectTimer, at?.getTime()) };
        const { error } = await supabase.from('project_timers').update(next).eq('id', projectTimer.id)
            .eq('started_at', projectTimer.started_at).select('id').single();
        if (error) { toast.error(i18n.t('timer.pauseError')); return false; }
        setProjectTimer({ ...projectTimer, ...next });
        return true;
    }, [projectTimer]);

    const startProjectTimer = useCallback(async (projectId: string) => {
        if (!currentUser?.id || !orgId) return;
        // Anderes Projekt läuft noch → erst buchen, sonst ginge dessen Zeit verloren.
        if (projectTimer && projectTimer.project_id !== projectId) {
            toast.info(i18n.t('timer.bookFirst'));
            setTimerBookingOpen(true);
            return;
        }
        const started_at = projectTimer?.started_at ?? new Date().toISOString();
        const { data, error } = projectTimer
            ? await supabase.from('project_timers').update({ started_at }).eq('id', projectTimer.id).select().single()
            : await supabase.from('project_timers').insert([{
                organization_id: orgId, employee_id: currentUser.id, project_id: projectId, started_at,
            }]).select().single();
        if (error) {
            // PGRST205 / 42P01: Tabelle fehlt noch
            const missing = error.code === 'PGRST205' || error.code === '42P01';
            toast.error(i18n.t(missing ? 'timer.migrationMissing' : 'timer.startError'));
            return;
        }
        setProjectTimer(data as ProjectTimer);
        if (shift.shiftStatus === 'idle') await shift.startShift();
        else if (shift.shiftStatus === 'paused') await shift.resumeShift();
    }, [currentUser?.id, orgId, projectTimer, shift]);

    const pauseShift = useCallback(async () => {
        const ok = await shift.pauseShift();
        if (ok) await pauseProjectTimer();
        return ok;
    }, [shift, pauseProjectTimer]);

    const resumeShift = useCallback(async () => {
        const ok = await shift.resumeShift();
        if (ok && projectTimer && !projectTimer.started_at) {
            // Direkt fortsetzen, nicht über startProjectTimer: das würde noch den
            // Zustand „pausiert" sehen und ein zweites Mal einstempeln.
            const started_at = new Date().toISOString();
            const { error } = await supabase.from('project_timers').update({ started_at }).eq('id', projectTimer.id);
            if (error) toast.error(i18n.t('timer.startError'));
            else setProjectTimer({ ...projectTimer, started_at });
        }
        return ok;
    }, [shift, projectTimer]);

    const stopShift = useCallback(async (at?: Date) => {
        const ok = await shift.stopShift(at);
        if (ok && projectTimer && await pauseProjectTimer(at)) {
            setBookingDay(at);
            setTimerBookingOpen(true);
        }
        return ok;
    }, [shift, projectTimer, pauseProjectTimer]);

    const openTimerBooking = useCallback(() => setTimerBookingOpen(true), []);

    // Feature-Flag-Check: explizit gesetzter Wert, sonst Katalog-Default
    const isFeatureEnabled = useCallback((key: string): boolean => {
        const f = orgFeatures.find(x => x.feature_key === key);
        if (f) return f.enabled;
        return FEATURE_CATALOG.find(c => c.key === key)?.defaultEnabled ?? false;
    }, [orgFeatures]);

    // Cold-load: fetches everything in parallel
    const sessionRef = useRef<any>(null);
    sessionRef.current = session;

    const fetchData = useCallback(async () => {
        const session = sessionRef.current;
        if (!session?.user?.email) {
            setLoading(false);
            return;
        }

        setLoading(true);
        setLoadError(false);

        // Self-Heal: Account zuverlässig serverseitig verknüpfen (Service-Role).
        // Ersetzt die alte link_invited_employee-RPC — die hing an einer manuellen
        // Migration und kollidierte bei Duplikat-Zeilen mit dem user_id-Unique-
        // Constraint (409). Nötig u.a. wenn ein Account über den Agentur-Switcher
        // hinzugefügt wurde und damit /onboarding (= Linking) übersprang.
        const linkAccount = () => fetch('/api/link-account', {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token ?? ''}` },
        }).catch(() => null); // best-effort, unten via Query gegengeprüft

        // Aktive Organisation auflösen (Multi-Org: ein User kann mehrere
        // employees-Zeilen haben — eine pro Organisations-Mitgliedschaft).
        const loadOrgs = () => Promise.all([
            supabase.from('user_active_organization').select('organization_id').eq('user_id', session.user.id).maybeSingle(),
            supabase.rpc('get_my_organizations'),
        ]);
        let [activeRes, orgsRes] = await loadOrgs();

        // Noch keine Mitgliedschaft → Einladung jetzt verknüpfen und neu laden.
        // Sonst im Hintergrund: der Login wartet nicht darauf, neue Einladungen
        // weiterer Agenturen tauchen trotzdem im Switcher auf.
        if (!orgsRes.error && !((orgsRes.data as MyOrganization[]) || []).length) {
            await linkAccount();
            [activeRes, orgsRes] = await loadOrgs();
        } else if (!orgsRes.error) {
            const known = ((orgsRes.data as MyOrganization[]) || []).length;
            linkAccount().then(async res => {
                const body = res?.ok ? await res.json().catch(() => null) : null;
                if ((body?.organizationIds?.length ?? 0) <= known) return;
                const { data } = await supabase.rpc('get_my_organizations');
                if (data && sessionRef.current?.user?.id === session.user.id) setMyOrganizations(data as MyOrganization[]);
            });
        }

        // Netz-/Serverfehler ist NICHT „kein Zugang": Retry-Screen statt Onboarding.
        if (orgsRes.error || activeRes.error) {
            console.error('Organisationen laden fehlgeschlagen:', orgsRes.error || activeRes.error);
            setLoadError(true);
            setLoading(false);
            return;
        }

        const activeRow = activeRes.data;
        const orgList = (orgsRes.data as MyOrganization[]) || [];
        setMyOrganizations(orgList);

        // Stale Referenz (Mitgliedschaft wurde inzwischen entfernt) ignorieren.
        let organizationId: string | undefined =
            activeRow?.organization_id && orgList.some(o => o.organization_id === activeRow.organization_id)
                ? activeRow.organization_id
                : undefined;

        if (!organizationId && orgList.length > 1) {
            // Mehrdeutig und noch nie explizit gewählt → Auswahl-Screen zeigen.
            setShowOrgPicker(true);
            setLoading(false);
            return;
        }
        setShowOrgPicker(false);

        if (!organizationId && orgList.length === 1) {
            // Genau eine Mitgliedschaft → automatisch als aktiv persistieren.
            organizationId = orgList[0].organization_id;
            await supabase.rpc('switch_active_organization', { p_org_id: organizationId });
        }

        setActiveOrganizationId(organizationId);

        if (!organizationId) {
            setLoading(false);
            return;
        }

        // Mitarbeiter-Eintrag für die aktive Organisation auflösen.
        const { data: currentUserData, error: currentUserError } = await supabase.from('employees')
            .select('*')
            .eq('user_id', session.user.id)
            .eq('organization_id', organizationId)
            .maybeSingle();

        if (currentUserError || !currentUserData) {
            if (currentUserError) setLoadError(true);
            setLoading(false);
            return;
        }

        const employeeId = currentUserData.id;

        try {
            await Promise.all([
                fetchClients(organizationId),
                fetchEmployees(organizationId),
                fetchDepartments(organizationId),
                fetchAllocations(organizationId, employeeId),
                fetchMembers(),
                fetchProjects(organizationId),
                fetchTimeEntries(employeeId),
                fetchAttendanceToday(employeeId),
                fetchProjectTimer(employeeId),
                fetchPersonalTodos(organizationId, employeeId),
                fetchAgencySettings(organizationId),
                fetchOrgFeatures(organizationId),
            ]);
        } catch (error) {
            console.error('Error fetching data:', error);
        } finally {
            setLoading(false);
        }
    }, [fetchClients, fetchEmployees, fetchDepartments, fetchAllocations, fetchMembers, fetchProjects, fetchTimeEntries, fetchAttendanceToday, fetchProjectTimer, fetchPersonalTodos, fetchAgencySettings, fetchOrgFeatures]);

    // Nur beim Nutzerwechsel laden. Das session-Objekt wird auch bei jedem
    // Token-Refresh und Tab-Fokus ersetzt — das darf die App nicht neu laden.
    const sessionUserId: string | undefined = session?.user?.id;
    useEffect(() => {
        if (sessionUserId) fetchData();
    }, [sessionUserId, fetchData]);

    // ── Per-table realtime subscriptions ──
    // Each subscription refetches ONLY its own table (with joins) on change.
    // No more "any change → refetch everything".
    const currentUserIdRef = useRef<string | undefined>(currentUser?.id);
    currentUserIdRef.current = currentUser?.id;

    useEffect(() => {
        if (!orgId) return;
        const channels = [
            supabase.channel(`shell:clients:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'clients', filter: `organization_id=eq.${orgId}` },
                    () => fetchClients(orgId))
                .subscribe(),

            supabase.channel(`shell:employees:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'employees', filter: `organization_id=eq.${orgId}` },
                    () => fetchEmployees(orgId))
                .subscribe(),

            supabase.channel(`shell:departments:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'departments', filter: `organization_id=eq.${orgId}` },
                    () => fetchDepartments(orgId))
                .subscribe(),

            supabase.channel(`shell:projects:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'projects', filter: `organization_id=eq.${orgId}` },
                    () => fetchProjects(orgId))
                .subscribe(),

            // todos affects both personalTodos and projects (joined). Refetch both.
            supabase.channel(`shell:todos:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'todos', filter: `organization_id=eq.${orgId}` },
                    () => {
                        const empId = currentUserIdRef.current;
                        if (empId) fetchPersonalTodos(orgId, empId);
                        fetchProjects(orgId);
                    })
                .subscribe(),

            // project_positions affects the joined projects payload
            supabase.channel(`shell:project_positions:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'project_positions' },
                    () => fetchProjects(orgId))
                .subscribe(),

            supabase.channel(`shell:project_members`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'project_members' },
                    () => fetchMembers())
                .subscribe(),

            supabase.channel(`shell:resource_allocations:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'resource_allocations', filter: `organization_id=eq.${orgId}` },
                    () => {
                        const empId = currentUserIdRef.current;
                        if (empId) fetchAllocations(orgId, empId);
                    })
                .subscribe(),

            // time_entries: filter by employee at the DB level — each user only cares about own
            supabase.channel(`shell:time_entries:${currentUser?.id}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'time_entries' },
                    () => {
                        const empId = currentUserIdRef.current;
                        if (empId) fetchTimeEntries(empId);
                    })
                .subscribe(),

            // attendance_entries: nur die eigenen Stempel-Sessions interessieren
            supabase.channel(`shell:attendance_entries:${currentUser?.id}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'attendance_entries' },
                    () => {
                        const empId = currentUserIdRef.current;
                        if (empId) fetchAttendanceToday(empId);
                    })
                .subscribe(),

            supabase.channel(`shell:project_timers:${currentUser?.id}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'project_timers' },
                    () => {
                        const empId = currentUserIdRef.current;
                        if (empId) fetchProjectTimer(empId);
                    })
                .subscribe(),

            supabase.channel(`shell:agency_settings:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'agency_settings', filter: `organization_id=eq.${orgId}` },
                    () => fetchAgencySettings(orgId))
                .subscribe(),

            // Feature-Flags: Super-Admin-Toggles greifen sofort, ohne Neu-Login
            supabase.channel(`shell:organization_features:${orgId}`)
                .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'organization_features', filter: `organization_id=eq.${orgId}` },
                    () => fetchOrgFeatures(orgId))
                .subscribe(),
        ];

        return () => {
            for (const ch of channels) supabase.removeChannel(ch);
        };
    }, [orgId, currentUser?.id, fetchClients, fetchEmployees, fetchDepartments, fetchProjects, fetchPersonalTodos, fetchMembers, fetchAllocations, fetchTimeEntries, fetchAttendanceToday, fetchProjectTimer, fetchAgencySettings, fetchOrgFeatures]);

    // GATEKEEPER: Passwort-Pflicht + Employee-Zuordnung prüfen.
    // Läuft zentral hier statt nur in /auth/callback, weil der Supabase-Client
    // die Session global aus dem URL-Hash parst (detectSessionInUrl) — landet der
    // Magic-Link-Klick z.B. wegen Redirect-URL-Mismatch nicht exakt auf /auth/callback,
    // wäre die Passwort-Pflicht sonst komplett umgehbar.
    useEffect(() => {
        if (loadingSession || !session || loading || loadError || showOrgPicker) return;
        if (['/onboarding', '/reset-password', '/set-password', '/auth/callback'].includes(pathname || '')) return;

        if (session.user?.user_metadata?.password_set !== true) {
            router.replace('/set-password');
            return;
        }

        if (!currentUser) router.replace('/onboarding');
    }, [loadingSession, session, loading, loadError, showOrgPicker, pathname, router, currentUser]);

    // Welcome modal: show once for users who haven't seen it
    useEffect(() => {
        if (currentUser && !currentUser.dashboard_config?.has_seen_welcome) {
            setShowWelcome(true);
        }
    }, [currentUser?.id]);

    // UI-Sprache an die gespeicherte Nutzer-Sprache angleichen (geräteübergreifend).
    useEffect(() => {
        const loc = currentUser?.locale;
        if (isLocale(loc) && i18n.language !== loc) {
            i18n.changeLanguage(loc);
            try { window.localStorage.setItem('vela_locale', loc); } catch { /* ignore */ }
        }
    }, [currentUser?.locale]);

    const handleWelcomeDismiss = async () => {
        setShowWelcome(false);
        if (!currentUser) return;
        const newConfig = {
            ...currentUser.dashboard_config,
            has_seen_welcome: true,
        };
        await supabase.from('employees').update({ dashboard_config: newConfig }).eq('id', currentUser.id);
    };

    // Anzeige-Infos (Agenturname, Logo, Nutzername) für den Switcher nachtragen
    useEffect(() => {
        const id = session?.user?.id;
        if (!id) return;
        updateAccountMeta(id, {
            agencyName: agencySettings?.company_name || undefined,
            logoUrl: agencySettings?.logo_url || null,
            userName: currentUser?.name || undefined,
        });
        setAccounts(getAccounts());
    }, [session?.user?.id, agencySettings?.company_name, agencySettings?.logo_url, currentUser?.name]);

    // Zu gespeichertem Account wechseln (ohne erneutes Anmelden)
    const switchAccount = useCallback(async (id: string) => {
        if (id === session?.user?.id) return;
        const acc = getAccounts().find(a => a.id === id);
        if (!acc) return;

        setSwitchingAccount(true);
        setLoading(true); // Gatekeeper blockieren, bis Daten der neuen Agentur geladen sind
        if (session) captureSession(session); // aktuellen Stand sichern

        const { data, error } = await supabase.auth.setSession({
            access_token: acc.accessToken,
            refresh_token: acc.refreshToken,
        });

        if (error || !data.session) {
            setSwitchingAccount(false);
            setLoading(false); // Wechsel fehlgeschlagen — aktive Agentur bleibt, App wieder freigeben
            removeAccountFromVault(id);
            setAccounts(getAccounts());
            toast.error(i18n.t('auth.sessionExpired'));
            return;
        }

        setSession(data.session);
        captureSession(data.session); // ggf. rotierte Tokens speichern
        toast.success(i18n.t('auth.switched', { name: acc.agencyName || acc.email }));
        setSwitchingAccount(false);
    }, [session, captureSession]);

    const startAddAccount = useCallback(() => setAddingAccount(true), []);

    // Zwischen eigenen Organisations-Mitgliedschaften wechseln (gleicher Login,
    // kein Session-Tausch nötig — im Gegensatz zu switchAccount oben).
    const switchOrganization = useCallback(async (organizationId: string) => {
        if (organizationId === activeOrganizationId) return;
        setLoading(true);
        const { error } = await supabase.rpc('switch_active_organization', { p_org_id: organizationId });
        if (error) {
            setLoading(false);
            toast.error(`${i18n.t('auth.switchError')} ${error.message}`);
            return;
        }
        await fetchData();
    }, [activeOrganizationId, fetchData]);

    // Erste Wahl im Org-Picker (mehrdeutiger Login, noch nie explizit entschieden).
    const handlePickOrg = useCallback(async (organizationId: string) => {
        setShowOrgPicker(false);
        setLoading(true);
        await supabase.rpc('switch_active_organization', { p_org_id: organizationId });
        await fetchData();
    }, [fetchData]);

    const handleLogout = async () => {
        const currentId = session?.user?.id;
        await supabase.auth.signOut({ scope: 'local' });
        if (currentId) removeAccountFromVault(currentId);

        const remaining = getAccounts();
        setAccounts(remaining);

        // Noch andere Agenturen gespeichert? → direkt dorthin wechseln
        if (remaining.length > 0) {
            const next = remaining[0];
            const { data, error } = await supabase.auth.setSession({
                access_token: next.accessToken,
                refresh_token: next.refreshToken,
            });
            if (!error && data.session) {
                setSession(data.session);
                captureSession(data.session);
                toast.success(i18n.t('auth.switched', { name: next.agencyName || next.email }));
                return;
            }
            // Token unbrauchbar → ebenfalls entfernen und normal ausloggen
            removeAccountFromVault(next.id);
            setAccounts(getAccounts());
        }

        setSession(null);
        resetData();
        router.push('/');
    };

    const isResetPassword = pathname === '/reset-password';

    const appRoute = /^\/(dashboard|kalender|ressourcen|projekte|uebersicht|einstellungen|zeiterfassung|rechnungen|clients|aufgaben|abwesenheiten|reporting)(\/|$)/.test(pathname || '');
    if (loadingSession && appRoute) return <div className="pt-14 md:pt-0 md:pl-[232px]">
        <div className="fixed left-0 top-0 h-14 w-full md:h-screen md:w-[232px] bg-surface border-r border-default"/>
        <ScreenSkeleton/>
    </div>;
    if (loadingSession) return (
        <div className="flex h-screen items-center justify-center text-sm font-medium" style={{ color: 'var(--text-muted)', background: 'var(--bg-app)' }}>
            {i18n.t('common.loading')}
        </div>
    );
    const isAuthCallback = pathname === '/auth/callback';
    if (!session && !isResetPassword && !isAuthCallback) return <LoginScreen />;

    // Standalone-Seiten ohne Sidebar-Chrome (Login/Onboarding/Passwort/Callback):
    // dürfen kein linkes Sidebar-Padding bekommen, sonst sind sie nicht zentriert.
    const isChromeless = ['/login', '/onboarding', '/reset-password', '/set-password', '/auth/callback'].includes(pathname || '');

    // Auf den Auth-Chromeless-Routen NIE übers eigene Screen legen — /auth/callback
    // setzt die aktive Org bereits selbst (per ?org-Parameter) und leitet gezielt
    // weiter. Erst danach (auf einer normalen Seite) greift die Auswahl, falls die
    // Mehrdeutigkeit dann noch besteht.
    if (showOrgPicker && !isChromeless) {
        return <OrgPicker organizations={myOrganizations} onPick={handlePickOrg} />;
    }

    if (loadError && !isChromeless) {
        return (
            <div className="flex h-screen flex-col items-center justify-center gap-2 text-center p-6" style={{ background: 'var(--bg-app)' }}>
                <h1 className="ds-title">{i18n.t('auth.loadErrorTitle')}</h1>
                <p className="ds-callout max-w-sm">{i18n.t('auth.loadErrorText')}</p>
                <div className="flex gap-2 mt-4">
                    <button className="btn-secondary" onClick={handleLogout}>{i18n.t('auth.logout')}</button>
                    <button className="btn-primary" onClick={fetchData}>{i18n.t('auth.retry')}</button>
                </div>
            </div>
        );
    }

    return (
        <AppContext.Provider value={{
            session,
            projects,
            clients,
            employees,
            currentUser,
            departments,
            allocations,
            members,
            agencySettings,
            loading,
            isFeatureEnabled,
            accounts,
            activeAccountId: session?.user?.id,
            switchAccount,
            startAddAccount,
            switchingAccount,
            myOrganizations,
            activeOrganizationId,
            switchOrganization,
            setProjects,
            setClients,
            setEmployees,
            fetchData,
            handleLogout,
            timeEntries,
            setTimeEntries,
            attendanceToday,
            openAttendance,
            shiftStatus: shift.shiftStatus,
            startShift: shift.startShift,
            pauseShift,
            resumeShift,
            stopShift,
            refreshAttendance,
            projectTimer,
            startProjectTimer,
            openTimerBooking,
            personalTodos,
            setPersonalTodos,
            themePrefs,
            updateThemePrefs,
            isSidebarExpanded,
            setSidebarExpanded,
            previousModule,
        }}>
            <CalendarDataProvider currentUser={currentUser} organizationId={orgId}>
                <ImpersonationBanner />
                <div
                    className="flex h-screen w-screen overflow-hidden antialiased"
                    style={{ background: 'var(--bg-app)', color: 'var(--text-primary)', fontFamily: 'var(--font-family)' }}
                >
                    {!isChromeless && !pathname?.startsWith('/admin') && (
                        <MainSidebar
                            currentView={getSidebarView()}
                            onLogout={handleLogout}
                            isSidebarExpanded={isSidebarExpanded}
                            setIsSidebarExpanded={setSidebarExpanded}
                            agencySettings={agencySettings}
                            activeUser={currentUser}
                        />
                    )}

                    {/* Globale Suche (inkl. Cmd+K) gehört zur Haupt-App — im
                        Super-Admin-Bereich bewusst nicht, damit er sich wie ein
                        eigenes, abgetrenntes System anfühlt. */}
                    {!pathname?.startsWith('/admin') && <GlobalSearch />}
                    <Toaster position="bottom-right" richColors duration={3500} closeButton toastOptions={{ style: { fontFamily: 'var(--font-family)', fontSize: '13px', fontWeight: '500' } }} />
                    {showWelcome && currentUser && !pathname?.startsWith('/admin') && (
                        <WelcomeModal userName={currentUser.name} onDismiss={handleWelcomeDismiss} />
                    )}

                    {currentUser && orgId && isFeatureEnabled('feedback_button')
                        && !isChromeless
                        && !pathname?.startsWith('/admin') && (
                        <FeedbackWidget currentUser={currentUser} organizationId={orgId} />
                    )}

                    <main
                        className={`flex-1 flex flex-col min-w-0 overflow-y-auto overflow-x-hidden relative transition-all duration-300 ${pathname?.startsWith('/admin') || isChromeless ? '' : (isSidebarExpanded ? 'pt-14 md:pt-0 md:pl-[232px]' : 'pt-14 md:pt-0 md:pl-[72px]')}`}
                        style={{ background: 'var(--bg-app)' }}
                    >
                        {loading && !currentUser && appRoute ? <ScreenSkeleton/> : children}
                    </main>
                </div>

                {projectTimer && currentUser && (
                    <TimerBookingModal
                        isOpen={timerBookingOpen}
                        timer={projectTimer}
                        defaultDate={bookingDay}
                        onClose={() => { setTimerBookingOpen(false); setBookingDay(undefined); }}
                        onDone={() => {
                            setTimerBookingOpen(false);
                            setBookingDay(undefined);
                            setProjectTimer(null);
                            fetchTimeEntries(currentUser.id);
                        }}
                    />
                )}

                {addingAccount && (
                    <div className="fixed inset-0 z-[200]" style={{ background: 'var(--bg-app)' }}>
                        <LoginScreen isAddingAccount onCancel={() => setAddingAccount(false)} />
                    </div>
                )}
            </CalendarDataProvider>
        </AppContext.Provider>
    );
}
