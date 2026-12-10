import { Employee } from '../types';

/**
 * Eigener Mitarbeiter-Eintrag zur Session.
 *
 * Primär über die eindeutige user_id. E-Mail nur als Fallback und ohne
 * Groß-/Kleinschreibung: Supabase speichert Adressen klein, eingeladen wird
 * aber oft als "Max.Muster@…" — ein strikter Vergleich sperrt solche Nutzer aus.
 */
export function findOwnEmployee(employees: Employee[], session: any): Employee | undefined {
    const userId = session?.user?.id;
    if (!userId) return undefined;
    const byId = employees.find(e => e.user_id === userId);
    if (byId) return byId;
    const email = session?.user?.email?.trim().toLowerCase();
    return email ? employees.find(e => e.email?.trim().toLowerCase() === email) : undefined;
}
