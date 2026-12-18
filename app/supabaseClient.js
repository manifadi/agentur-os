import { storageDocument, canonicalFile, mapFileValues } from './utils/privateFiles';
import { createClient } from '@supabase/supabase-js';

// HIER DEINE DATEN EINFÜGEN:
const supabaseUrl = 'https://lkyqohkdxmchrjicvurn.supabase.co';
const supabaseKey =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxreXFvaGtkeG1jaHJqaWN2dXJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQxNjYyMTUsImV4cCI6MjA3OTc0MjIxNX0.9MxfYRGbFWZyCI-u-zoWOhW9bIJofFWQ9XPfIUde-Ys';

// All attachment URLs are authorized by Storage RLS, including legacy references.
// Signed URLs are for display only. Writes retain stable references in the database.
const mediaTables = new Set(['projects', 'project_logs', 'client_logs', 'clients', 'agency_settings', 'todos', 'user_feedback']);
const privateFetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const table = url.pathname.match(/^\/rest\/v1\/([^/]+)$/)?.[1];
  if (!url.pathname.startsWith('/rest/v1/')) return fetch(input, init);
  let options = init;
  if (typeof init?.body === 'string') {
    try {
      const body = await mapFileValues(JSON.parse(init.body), async value => canonicalFile(value, supabaseUrl));
      options = { ...init, body: JSON.stringify(body) };
    } catch { /* Non-JSON request bodies pass through unchanged. */ }
  }
  const response = await fetch(input, options);
  if (!mediaTables.has(table) || !response.ok || response.status === 204 || !response.headers.get('content-type')?.includes('application/json')) return response;
  const data = await response.json();
  const signed = await resolvePrivateFiles(data);
  const headers = new Headers(response.headers);
  headers.delete('content-length'); headers.delete('content-encoding');
  return new Response(JSON.stringify(signed), { status: response.status, statusText: response.statusText, headers });
};
export async function resolvePrivateFiles(data) {
  const pending = new Map();
  return mapFileValues(data, async value => {
    const ref = storageDocument(value, supabaseUrl);
    if (!ref) return value;
    const key = ref.bucket + '/' + ref.path;
    if (!pending.has(key)) pending.set(key, supabase.storage.from(ref.bucket).createSignedUrl(ref.path, 3600).then(({ data, error }) => error ? '' : data.signedUrl).catch(() => ''));
    return pending.get(key);
  });
}
export const supabase = createClient(supabaseUrl, supabaseKey, {global: {fetch: privateFetch}});

const originalChannel = supabase.channel.bind(supabase);
supabase.channel = (...args) => {
  const channel = originalChannel(...args);
  const originalOn = channel.on.bind(channel);
  channel.on = (type, filter, callback) => originalOn(type, filter, type === 'postgres_changes' ? async payload => {
    const hydrated = await resolvePrivateFiles(payload);
    callback(hydrated);
  } : callback);
  return channel;
};
