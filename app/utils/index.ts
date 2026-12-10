export const getStatusStyle = (status: string) => {
    switch (status) {
        case 'Priorisierung': return 'bg-[var(--color-violet-subtle)] text-[var(--color-violet-text)] border-transparent';
        case 'Bearbeitung': return 'bg-info-subtle text-info-text border-transparent';
        case 'Warten auf Mitarbeiter':
        case 'Warten auf Kundenfeedback': return 'bg-warning-subtle text-warning-text border-transparent';
        case 'Erledigt': return 'bg-success-subtle text-success-text border-transparent';
        case 'Abgebrochen': return 'bg-danger-subtle text-danger-text border-transparent';
        default: return 'bg-hover text-text-secondary border-transparent';
    }
};

/** Projekte mit diesem Status sind abgeschlossen. */
export const CLOSED_STATUS = ['Erledigt', 'Abgebrochen'];

export const STATUS_OPTIONS = [
    'Priorisierung',
    'Bearbeitung',
    'Geplant',
    'Warten auf Mitarbeiter',
    'Warten auf Kundenfeedback',
    'Erledigt',
    'Abgebrochen'
];

export const STATUS_SORT_ORDER: Record<string, number> = {
    'Priorisierung': 1,
    'Bearbeitung': 2,
    'Geplant': 3,
    'Warten auf Mitarbeiter': 4,
    'Warten auf Kundenfeedback': 5,
    'Erledigt': 6,
    'Abgebrochen': 7,
};

export const getStatusSortRank = (status: string | null | undefined) => {
    if (!status) return 99;
    return STATUS_SORT_ORDER[status] ?? 50;
};

export const getStatusDot = (status: string | null | undefined): string => {
    switch (status) {
        case 'Priorisierung': return 'bg-[var(--color-violet)]';
        case 'Bearbeitung': return 'bg-info';
        case 'Warten auf Mitarbeiter':
        case 'Warten auf Kundenfeedback': return 'bg-warning';
        case 'Erledigt': return 'bg-success';
        case 'Abgebrochen': return 'bg-danger';
        default: return 'bg-text-placeholder';
    }
};

export const getDeadlineColorClass = (dateString?: string | null) => {
    if (!dateString) return 'text-text-placeholder';
    const diffDays = Math.ceil((new Date(dateString).getTime() - Date.now()) / 86_400_000);
    if (diffDays <= 3) return 'text-danger-text font-semibold';
    if (diffDays <= 7) return 'text-warning-text';
    return 'text-text-secondary';
};
