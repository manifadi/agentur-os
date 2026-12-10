import { supabase } from '../supabaseClient';

const PAGE = 1000; // Supabase liefert höchstens 1000 Zeilen pro Anfrage

/** Lädt alle Zeilen mit `column = value`, auch wenn es mehr als 1000 sind. */
export async function fetchAll<T>(table: string, select: string, column: string, value: string): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from(table).select(select)
            .eq(column, value).order('id').range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data as unknown as T[]));
        if (data.length < PAGE) return rows;
    }
}
