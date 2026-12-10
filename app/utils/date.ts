// Lokale Datums-Helfer.
//
// Bewusst NICHT über toISOString(): das rechnet in UTC um. In Österreich und
// Deutschland wird lokale Mitternacht dadurch zum Vortag, Einträge landen dann
// auf dem falschen Tag.

/** Lokales Datum als YYYY-MM-DD. */
export function isoLocal(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYY-MM-DD als lokale Mitternacht. */
export function parseIsoLocal(iso: string): Date {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
}

/** Montag (lokale Mitternacht) der Woche, in der `d` liegt. */
export function mondayOf(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

export function addDays(d: Date, days: number): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** ISO-Kalenderwoche inkl. ISO-Jahr (KW 1 kann im Dezember liegen). */
export function isoWeek(d: Date): { year: number; week: number } {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
    const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
    return {
        year: date.getUTCFullYear(),
        week: Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7),
    };
}
