'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import type { ThemeMode, AccentColor, FontFamily, BackgroundStyle } from '../../hooks/useTheme';
import ViewSwitcher from '../UI/ViewSwitcher';
import { Row, SettingsSection } from './settingsUi';

// ─────────────────────────────────────────────
// Font data — grouped
// ─────────────────────────────────────────────
const FONT_GROUPS: { key: string; fonts: { id: FontFamily; name: string }[] }[] = [
    {
        key: 'standard',
        fonts: [
            { id: 'vela-sans',    name: 'Vela Sans' },
        ],
    },
    {
        key: 'modern',
        fonts: [
            { id: 'inter',        name: 'Inter' },
            { id: 'dm-sans',      name: 'DM Sans' },
            { id: 'outfit',       name: 'Outfit' },
            { id: 'manrope',      name: 'Manrope' },
            { id: 'plus-jakarta', name: 'Plus Jakarta' },
            { id: 'figtree',      name: 'Figtree' },
            { id: 'sora',         name: 'Sora' },
            { id: 'nunito',       name: 'Nunito' },
            { id: 'space-grotesk',name: 'Space Grotesk' },
        ],
    },
    {
        key: 'elegant',
        fonts: [
            { id: 'playfair',  name: 'Playfair' },
            { id: 'cormorant', name: 'Cormorant' },
            { id: 'fraunces',  name: 'Fraunces' },
            { id: 'italiana',  name: 'Italiana' },
            { id: 'cinzel',    name: 'Cinzel' },
        ],
    },
    {
        key: 'mono',
        fonts: [
            { id: 'geist-mono', name: 'Geist Mono' },
        ],
    },
];

// ─────────────────────────────────────────────
// Accent color presets
// ─────────────────────────────────────────────
const ACCENTS: { id: AccentColor; color: string }[] = [
    { id: 'default', color: '#17171A' },
    { id: 'blue',    color: '#3B82F6' },
    { id: 'indigo',  color: '#6366F1' },
    { id: 'violet',  color: '#7C3AED' },
    { id: 'pink',    color: '#EC4899' },
    { id: 'rose',    color: '#F43F5E' },
    { id: 'orange',  color: '#F97316' },
    { id: 'amber',   color: '#D97706' },
    { id: 'emerald', color: '#10B981' },
    { id: 'teal',    color: '#14B8A6' },
    { id: 'cyan',    color: '#0891B2' },
    { id: 'slate',   color: '#475569' },
];

export default function AppearanceSettings() {
    const { t } = useTranslation();
    const { themePrefs, updateThemePrefs } = useApp();
    const custom = themePrefs.accentColor === 'custom';
    const customColor = themePrefs.customAccentColor || '#3B82F6';
    const swatch = (color: string, active: boolean) => ({ background: color, boxShadow: active ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--text-primary)' : undefined });

    return (
        <SettingsSection title={t('settings.appearance')}>
            <Row title={t('settings.theme')}>
                <ViewSwitcher<ThemeMode>
                    options={(['light', 'dark', 'system'] as ThemeMode[]).map(v => ({ value: v, label: t(`settings.themes.${v}`) }))}
                    value={themePrefs.themeMode}
                    onChange={themeMode => updateThemePrefs({ themeMode })}
                />
            </Row>
            <Row title={t('settings.background')}>
                <ViewSwitcher<BackgroundStyle>
                    options={(['clean', 'subtle', 'canvas'] as BackgroundStyle[]).map(v => ({ value: v, label: t(`settings.backgrounds.${v}`) }))}
                    value={themePrefs.backgroundStyle}
                    onChange={backgroundStyle => updateThemePrefs({ backgroundStyle })}
                />
            </Row>
            <Row title={t('settings.font')}>
                <select
                    aria-label={t('settings.font')} className="input-field !w-60" value={themePrefs.fontFamily}
                    onChange={e => updateThemePrefs({ fontFamily: e.target.value as FontFamily })}
                >
                    {FONT_GROUPS.map(g => (
                        <optgroup key={g.key} label={t(`settings.fonts.${g.key}`)}>
                            {g.fonts.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </optgroup>
                    ))}
                </select>
            </Row>
            <Row title={t('settings.accent')} sub={t('settings.accentHint')}>
                <div className="flex flex-wrap gap-3 py-2" role="radiogroup" aria-label={t('settings.accent')}>
                    {ACCENTS.map(({ id, color }) => {
                        const active = themePrefs.accentColor === id;
                        const label = t(`settings.accents.${id}`);
                        return <button key={id} type="button" role="radio" aria-checked={active} aria-label={label} title={label} onClick={() => updateThemePrefs({ accentColor: id })} className="w-6 h-6 rounded-full" style={swatch(color, active)} />;
                    })}
                    <label
                        title={t('settings.accents.custom')} className="relative w-6 h-6 rounded-full cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2"
                        style={swatch(custom ? customColor : 'conic-gradient(#f43f5e, #f97316, #facc15, #10b981, #3b82f6, #7c3aed, #ec4899, #f43f5e)', custom)}
                    >
                        <input type="color" aria-label={t('settings.accents.custom')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" value={customColor} onChange={e => updateThemePrefs({ accentColor: 'custom', customAccentColor: e.target.value })} />
                    </label>
                </div>
            </Row>
        </SettingsSection>
    );
}
