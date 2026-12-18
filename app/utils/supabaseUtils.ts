import { supabase } from '../supabaseClient';

// Ermittelt den Organisations-Prefix des aktuellen Users für Storage-Pfade.
// Dateien werden unter `<organization_id>/<datei>` abgelegt, damit eine spätere
// pfadbasierte Storage-RLS Mandanten sauber trennen kann. get_my_organization_id()
// respektiert die aktive Multi-Org-Auswahl (statt einer eigenen employees-Query,
// die bei mehreren Org-Mitgliedschaften nicht mehr eindeutig wäre).
async function orgPrefix(): Promise<string> {
    const { data: organizationId, error } = await supabase.rpc('get_my_organization_id');
    if (error || !organizationId) throw new Error('Organisation konnte nicht bestimmt werden.');
    return organizationId ? `${organizationId}/` : '';
}

export const uploadFileToSupabase = async (file: File, bucket: string): Promise<string> => {
    const fileExt = file.name.split('.').pop();
    const rand = `${Math.random().toString(36).substring(2)}.${fileExt}`;
    const path = `${await orgPrefix()}${rand}`;
    const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file);
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    if (bucket === 'documents' || bucket === 'feedback') {
        const result = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
        if (result.error || !result.data?.signedUrl) throw result.error || new Error('Datei nicht verfügbar.');
        return result.data.signedUrl;
    }
    return data.publicUrl;
};

export const deleteFileFromSupabase = async (fullUrl: string, bucket: string): Promise<void> => {
    if (!fullUrl) return;
    try {
        // Objekt-Pfad ist alles nach `/<bucket>/` — funktioniert für alte (flache)
        // und neue (org-prefixed) Dateien.
        const marker = `/${bucket}/`;
        const idx = fullUrl.indexOf(marker);
        const path = idx >= 0 ? fullUrl.slice(idx + marker.length).split('?')[0] : fullUrl.split('/').pop();
        if (path) await supabase.storage.from(bucket).remove([decodeURIComponent(path)]);
    } catch (e) {
        console.warn(e);
    }
};
