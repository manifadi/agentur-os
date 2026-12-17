import React, { createContext, useContext } from 'react';
import { Project, Client, Employee, Department, TimeEntry, Todo, AgencySettings, AttendanceEntry, ProjectTimer } from '../types';
import { ThemePreferences } from '../hooks/useTheme';
import { StoredAccount } from '../utils/accountVault';
import { ShiftStatus } from '../hooks/useShift';
import { MyOrganization } from '../components/OrgPicker';

interface AppContextType {
    session: any;
    projects: Project[];
    clients: Client[];
    employees: Employee[];
    departments: any[];
    allocations: any[];
    members: any[]; // Project Members
    timeEntries: TimeEntry[];
    currentUser?: Employee;

    // Stempeluhr / Anwesenheitszeit (aktueller Nutzer, heute)
    attendanceToday: AttendanceEntry[];
    openAttendance: AttendanceEntry | null; // laufende Session (clock_out === null)
    shiftStatus: ShiftStatus;
    /** startAt: früherer Beginn, falls das Einstempeln vergessen wurde. */
    startShift: (startAt?: Date) => Promise<boolean>;
    pauseShift: () => Promise<boolean>;
    resumeShift: () => Promise<boolean>;
    stopShift: (at?: Date) => Promise<boolean>;
    /** Stempel-Sessions neu laden, z. B. nach einer Korrektur. */
    refreshAttendance: () => Promise<void>;

    // Projekt-Timer — unabhängig von der Anwesenheit, höchstens einer läuft
    projectTimer: ProjectTimer | null;
    startProjectTimer: (projectId: string) => Promise<void>;
    openTimerBooking: () => void;

    personalTodos: Todo[];
    setPersonalTodos: (todos: Todo[]) => void;
    agencySettings: AgencySettings | null;
    loading: boolean;

    // Feature-Flags (pro Organisation, vom Super-Admin gesteuert)
    isFeatureEnabled: (key: string) => boolean;

    // Multi-Account / Agentur-Switcher (verschiedene E-Mails, separate Sessions)
    accounts: StoredAccount[];
    activeAccountId?: string;
    switchAccount: (id: string) => Promise<void>;
    startAddAccount: () => void;
    switchingAccount: boolean;

    // Multi-Org (gleiche E-Mail, mehrere Agentur-Mitgliedschaften)
    myOrganizations: MyOrganization[];
    activeOrganizationId?: string;
    switchOrganization: (organizationId: string) => Promise<void>;

    // Setters / Refreshers
    setProjects: (projects: any[]) => void;
    setClients: (clients: Client[]) => void;
    setEmployees: (employees: Employee[]) => void;
    setTimeEntries: (entries: TimeEntry[]) => void;
    fetchData: () => Promise<void>;

    // Actions that might be global
    handleLogout: () => Promise<void>;

    // Theme
    themePrefs: ThemePreferences;
    updateThemePrefs: (patch: Partial<ThemePreferences>) => void;
    isSidebarExpanded: boolean;
    setSidebarExpanded: (expanded: boolean) => void;

    // Navigations-Kontext: das zuletzt besuchte Modul vor einer Detail-Route
    // (z.B. Projekt-Detail). Treibt den kontextsensitiven Zurück-Button.
    previousModule: { path: string; label: string };
}

const defaultTheme: ThemePreferences = {
    themeMode: 'light',
    accentColor: 'default',
    fontFamily: 'vela-sans',
    backgroundStyle: 'clean',
    isSidebarExpanded: true,
};

export const AppContext = createContext<AppContextType>({
    session: null,
    projects: [],
    clients: [],
    employees: [],
    departments: [],
    allocations: [],
    members: [],
    timeEntries: [],
    attendanceToday: [],
    openAttendance: null,
    shiftStatus: 'idle',
    startShift: async () => false,
    pauseShift: async () => false,
    resumeShift: async () => false,
    stopShift: async () => false,
    refreshAttendance: async () => { },
    projectTimer: null,
    startProjectTimer: async () => { },
    openTimerBooking: () => { },
    personalTodos: [],
    agencySettings: null,
    loading: true,
    isFeatureEnabled: () => false,
    accounts: [],
    activeAccountId: undefined,
    switchAccount: async () => { },
    startAddAccount: () => { },
    switchingAccount: false,
    myOrganizations: [],
    activeOrganizationId: undefined,
    switchOrganization: async () => { },
    setProjects: () => { },
    setClients: () => { },
    setEmployees: () => { },
    setTimeEntries: () => { },
    setPersonalTodos: () => { },
    fetchData: async () => { },
    handleLogout: async () => { },
    themePrefs: defaultTheme,
    updateThemePrefs: () => { },
    isSidebarExpanded: false,
    setSidebarExpanded: () => { },
    previousModule: { path: '/uebersicht', label: 'nav.projects' },
});

export function useApp() {
    const context = useContext(AppContext);
    if (!context) {
        throw new Error('useApp must be used within an AppProvider');
    }
    return context;
}
