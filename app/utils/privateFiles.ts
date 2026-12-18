/** Stable database URLs and short-lived read URLs for confidential attachments. */
export function storageDocument(value: unknown, origin: string): { bucket: string; path: string } | null {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value);
        if (url.origin !== origin) return null;
        const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(documents|feedback)\/(.+)$/);
        return match ? {bucket: match[1], path: decodeURIComponent(match[2])} : null;
    } catch { return null; }
}
export function canonicalFile(value: string, origin: string): string {
    const ref = storageDocument(value, origin);
    return ref ? origin + '/storage/v1/object/public/' + ref.bucket + '/' + ref.path.split('/').map(encodeURIComponent).join('/') : value;
}
export async function mapFileValues(value: unknown, convert: (value: string) => Promise<string>): Promise<unknown> {
    if (typeof value === 'string') return convert(value);
    if (Array.isArray(value)) return Promise.all(value.map(v => mapFileValues(v, convert)));
    if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, val]) => [key, await mapFileValues(val, convert)])));
    return value;
}
