export const ACTION_LABEL: Record<string, string> = {
    'organization.create': 'Agentur angelegt',
    'organization.update': 'Agentur bearbeitet',
    'organization.delete': 'Agentur gelöscht',
    'organization.restore': 'Agentur wiederhergestellt',
    'organization.backup': 'Backup exportiert',
    'employee.invite': 'Person eingeladen',
    'employee.role': 'Rolle geändert',
    'employee.remove': 'Person entfernt',
    'feature.set': 'Funktion umgestellt',
    'impersonation.start': 'Support-Zugriff gestartet',
    'impersonation.stop': 'Support-Zugriff beendet',
    'request.delete': 'Anfrage gelöscht',
    'trial.extend': 'Trial verlängert',
    'backup.save': 'Backup gespeichert',
    'backup.restore': 'Backup wiederhergestellt',
    'backup.delete': 'Backup gelöscht',
};
export const actionLabel = (action: string) => ACTION_LABEL[action] || action;
