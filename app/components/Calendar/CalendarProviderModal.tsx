'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Checkbox from '../UI/Checkbox';
import Dialog, { Field } from '../UI/Dialog';
import { Employee, CalendarProviderType } from '../../types';
import { supabase } from '../../supabaseClient';
import { authFetch, currentAccessToken } from '../../utils/authFetch';

interface DiscoveredCalendar {
    url: string;
    displayName: string;
    color?: string;
    isWritable: boolean;
}

// Farben der Kalender: gespeicherte Werte, keine Oberfläche.
const COLORS = ['#3B82F6', '#7C3AED', '#F43F5E', '#10B981', '#F59E0B', '#06B6D4', '#64748B'];

type Source = 'google' | 'apple' | 'troi' | 'custom' | 'ical';
const SOURCES: { value: Source; color: string; server?: string }[] = [
    { value: 'google', color: '#3B82F6' },
    { value: 'apple', color: '#64748B', server: 'https://caldav.icloud.com' },
    { value: 'troi', color: '#7C3AED', server: 'https://app.troi.software' },
    { value: 'custom', color: '#06B6D4', server: '' },
    { value: 'ical', color: '#06B6D4' },
];

interface Props {
    currentUser: Employee;
    organizationId: string;
    onClose: () => void;
    onAdded: () => void;
}

export default function CalendarProviderModal({ currentUser, organizationId, onClose, onAdded }: Props) {
    const { t } = useTranslation();
    const [source, setSource] = useState<Source>('google');
    const [color, setColor] = useState(SOURCES[0].color);
    const [name, setName] = useState('');
    const [icalUrl, setIcalUrl] = useState('');
    const [serverUrl, setServerUrl] = useState('');
    const [calPath, setCalPath] = useState('');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [connecting, setConnecting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    // Nach der Anmeldung am Server: gefundene Kalender zur Auswahl.
    const [discovered, setDiscovered] = useState<DiscoveredCalendar[] | null>(null);
    const [selectedUrls, setSelectedUrls] = useState<Set<string>>(new Set());

    const choose = (value: Source) => {
        const next = SOURCES.find(s => s.value === value)!;
        setSource(value);
        setColor(next.color);
        setServerUrl(next.server ?? '');
        setCalPath('');
        setError('');
        setDiscovered(null);
    };

    const buildCalDavUrl = () => {
        let base = serverUrl.trim().replace(/\/$/, '');
        if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
        const path = calPath.trim();
        return base + (path && !path.startsWith('/') ? '/' + path : path);
    };

    // Step 1: Discover available calendars on the server
    const handleDiscover = async () => {
        if (!serverUrl.trim() || !username.trim() || !password.trim()) {
            setError(t('calendar.link.missing'));
            return;
        }
        setConnecting(true);
        setError('');

        const startUrl = buildCalDavUrl() || serverUrl;

        try {
            const res = await fetch('/api/caldav/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: startUrl, username, password }),
            });
            const data = await res.json();

            if (!data.success) {
                setError(data.error || t('calendar.link.failed'));
                setConnecting(false);
                return;
            }

            const cals: DiscoveredCalendar[] = data.calendars || [];
            setDiscovered(cals);
            // Pre-select all by default
            setSelectedUrls(new Set(cals.map(c => c.url)));
        } catch {
            setError(t('calendar.link.unreachable'));
        }
        setConnecting(false);
    };

    // Step 2: Save selected calendars to DB (server-side will encrypt password)
    const handleSaveSelected = async () => {
        if (!discovered || selectedUrls.size === 0) {
            setError(t('calendar.link.chooseOne'));
            return;
        }
        setSaving(true);
        setError('');

        const providerType: CalendarProviderType = source === 'troi' ? 'troi' : source === 'apple' ? 'apple' : 'ical';

        // Save via dedicated endpoint so password gets encrypted server-side
        try {
            const res = await authFetch('/api/caldav/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    providerType,
                    username: username.trim(),
                    password,
                    color,
                    calendars: discovered
                        .filter(c => selectedUrls.has(c.url))
                        .map(c => ({ url: c.url, displayName: c.displayName, isWritable: c.isWritable, color: c.color || color })),
                }),
            });
            // Try JSON, fall back to text so we never swallow a real server error message
            const raw = await res.text();
            let data: any = null;
            try { data = JSON.parse(raw); } catch { /* not JSON */ }
            if (!res.ok || !data?.success) {
                const msg = data?.error || raw.slice(0, 200) || `HTTP ${res.status}`;
                setError(`${t('calendar.link.saveError')} ${msg}`);
                setSaving(false);
                return;
            }
        } catch (e: any) {
            setError(`${t('calendar.link.saveError')} ${e?.message ?? ''}`);
            setSaving(false);
            return;
        }

        setSaving(false);
        onAdded();
        onClose();
    };

    const toggleCalendar = (url: string) => {
        setSelectedUrls(prev => {
            const next = new Set(prev);
            if (next.has(url)) next.delete(url); else next.add(url);
            return next;
        });
    };

    const handleSaveIcal = async () => {
        if (!name.trim() || !icalUrl.trim()) {
            setError(t('calendar.link.missingLink'));
            return;
        }
        setSaving(true);
        const { error: saveError } = await supabase.from('external_calendars').insert({
            organization_id: organizationId,
            employee_id: currentUser.id,
            name: name.trim(),
            url: icalUrl.trim(),
            color,
            is_visible: true,
            provider_type: 'ical',
            is_writable: false,
        });
        setSaving(false);
        if (saveError) { setError(`${t('calendar.link.saveError')} ${saveError.message}`); return; }
        onAdded();
        onClose();
    };

    const handleConnectGoogle = async () => {
        // Access-Token mitgeben → Init-Route leitet Identität aus der Session ab.
        const at = await currentAccessToken();
        const params = new URLSearchParams({
            at,
            name: name.trim() || 'Google Kalender',
            color,
            returnUrl: '/kalender',
        });
        window.location.href = `/api/auth/google-calendar?${params}`;
    };

    const busy = connecting || saving;
    const submit = () => {
        if (busy) return;
        if (source === 'google') handleConnectGoogle();
        else if (source === 'ical') handleSaveIcal();
        else if (discovered) handleSaveSelected();
        else handleDiscover();
    };
    const label = busy ? t('calendar.link.busy') : source === 'google' ? t('calendar.link.withGoogle') : discovered ? t('calendar.link.add', { count: selectedUrls.size }) : t(source === 'ical' ? 'calendar.link.subscribe' : 'calendar.link.next');

    return (
        <Dialog
            title={t('calendar.link.title')} onClose={onClose} onSubmit={submit} dismissable={!busy} className="space-y-5"
            footer={<>
                {discovered && <button type="button" onClick={() => { setDiscovered(null); setError(''); }} disabled={busy} className="btn-ghost px-4 mr-auto">{t('common.back')}</button>}
                <button type="button" onClick={onClose} disabled={busy} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={busy || (!!discovered && !selectedUrls.size)} className="btn-dark disabled:opacity-40">{label}</button>
            </>}
        >
            {discovered ? (
                <div className="-mx-2">
                    {!discovered.length && <p className="px-2 text-[13px] text-text-muted">{t('calendar.link.none')}</p>}
                    {discovered.map(c => (
                        <button key={c.url} type="button" role="checkbox" aria-checked={selectedUrls.has(c.url)} onClick={() => toggleCalendar(c.url)} className="w-full flex items-center gap-3 min-h-[44px] px-2 rounded-sm text-left hover:bg-hover">
                            <Checkbox checked={selectedUrls.has(c.url)} size={18} />
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color || color }} />
                            <span className="flex-1 min-w-0 truncate text-[14px] text-text-primary">{c.displayName}</span>
                            {!c.isWritable && <span className="text-[12px] text-text-muted">{t('calendar.link.readOnly')}</span>}
                        </button>
                    ))}
                </div>
            ) : <>
                <Field label={t('calendar.link.source')} hint={t(`calendar.link.hint.${source}`)}>
                    <select className="input-field" value={source} onChange={e => choose(e.target.value as Source)}>
                        {SOURCES.map(s => <option key={s.value} value={s.value}>{t(`calendar.link.sources.${s.value}`)}</option>)}
                    </select>
                </Field>
                {(source === 'google' || source === 'ical') && <Field label={t('calendar.link.name')}><input className="input-field" value={name} placeholder={source === 'google' ? 'Google Kalender' : undefined} onChange={e => setName(e.target.value)} /></Field>}
                {source === 'ical' && <Field label={t('calendar.link.link')}><input className="input-field" placeholder="https://" value={icalUrl} onChange={e => setIcalUrl(e.target.value)} /></Field>}
                {source === 'custom' && <Field label={t('calendar.link.server')}><input className="input-field" placeholder="https://" value={serverUrl} onChange={e => setServerUrl(e.target.value)} /></Field>}
                {(source === 'custom' || source === 'troi') && <Field label={t('calendar.link.path')}><input className="input-field" placeholder="/remote.php/dav/calendars/…" value={calPath} onChange={e => setCalPath(e.target.value)} /></Field>}
                {source !== 'google' && source !== 'ical' && (
                    <div className="grid grid-cols-2 gap-5">
                        <Field label={t(source === 'apple' ? 'calendar.link.appleId' : 'calendar.link.user')}><input className="input-field" autoComplete="off" value={username} onChange={e => setUsername(e.target.value)} /></Field>
                        <Field label={t('calendar.link.password')}><input type="password" className="input-field" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
                    </div>
                )}
                <div>
                    <span className="block mb-2.5 text-[12px] font-medium text-text-muted">{t('calendar.link.color')}</span>
                    <div role="radiogroup" aria-label={t('calendar.link.color')} className="flex gap-3">
                        {COLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`${t('calendar.link.color')} ${i + 1}`} onClick={() => setColor(c)} className="w-6 h-6 rounded-full" style={{ background: c, outline: color === c ? '2px solid var(--text-primary)' : 'none', outlineOffset: 2 }} />)}
                    </div>
                </div>
            </>}
            {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
        </Dialog>
    );
}
