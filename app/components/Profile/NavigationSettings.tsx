'use client';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { Employee, SidebarItemId, ALL_SIDEBAR_ITEMS, DEFAULT_SIDEBAR_ITEMS, visibleSidebarItems } from '../../types';
import { supabase } from '../../supabaseClient';
import { toast } from 'sonner';
import { SaveButton, SettingsSection, Switch } from './settingsUi';

const LABEL: Record<SidebarItemId, string> = {
    dashboard: 'nav.dashboard', projects_overview: 'nav.projects', clients: 'nav.clients', global_tasks: 'nav.tasks',
    resource_planning: 'nav.resources', time_tracking: 'nav.timeTracking', kalender: 'nav.calendar', absences: 'nav.absences',
    reporting: 'nav.reporting', invoices_register: 'nav.invoicesRegister',
};

interface Props {
    currentUser: Employee;
    onUpdate: () => void;
}

export default function NavigationSettings({ currentUser, onUpdate }: Props) {
    const { t } = useTranslation();
    // Aktuelle Sidebar-Items + nicht-aktive (für reorder-toggle)
    const initial = visibleSidebarItems(currentUser.dashboard_config);
    const [items, setItems] = useState<SidebarItemId[]>(initial);
    const [saving, setSaving] = useState(false);
    const [savedFlash, setSavedFlash] = useState(false);

    useEffect(() => {
        setItems(visibleSidebarItems(currentUser.dashboard_config));
    }, [currentUser.id]);

    const hiddenItems = ALL_SIDEBAR_ITEMS.filter(i => !items.includes(i.id));

    const move = (idx: number, by: -1 | 1) => {
        const copy = [...items];
        [copy[idx + by], copy[idx]] = [copy[idx], copy[idx + by]];
        setItems(copy);
    };

    const toggleItem = (id: SidebarItemId) => {
        if (items.includes(id)) {
            setItems(items.filter(i => i !== id));
        } else {
            setItems([...items, id]);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        const newConfig = {
            ...(currentUser.dashboard_config || { widgets: [] }),
            sidebar_items: items,
            sidebar_v3: true,
        };
        const { error } = await supabase.from('employees')
            .update({ dashboard_config: newConfig })
            .eq('id', currentUser.id);
        setSaving(false);
        if (error) {
            toast.error(t('settings.saveError'));
            return;
        }
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 2000);
        onUpdate();
    };

    return (
        <SettingsSection title={t('settings.navigation')}>
            {[...items, ...hiddenItems.map(i => i.id)].map((id, idx) => {
                const on = idx < items.length;
                const label = t(LABEL[id]);
                return (
                    <div key={id} className="group flex items-center gap-2 min-h-[52px] border-t border-subtle first:border-0">
                        <span className={`flex-1 text-[14px] ${on ? 'text-text-primary' : 'text-text-muted'}`}>{label}</span>
                        {on && (
                            <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} className="side-icon-btn !w-8 !h-8 disabled:opacity-30" aria-label={`${label}: ${t('settings.up')}`} title={t('settings.up')}><ChevronUp size={16} /></button>
                                <button type="button" onClick={() => move(idx, 1)} disabled={idx === items.length - 1} className="side-icon-btn !w-8 !h-8 disabled:opacity-30" aria-label={`${label}: ${t('settings.down')}`} title={t('settings.down')}><ChevronDown size={16} /></button>
                            </span>
                        )}
                        <Switch checked={on} onChange={() => toggleItem(id)} label={label} />
                    </div>
                );
            })}
            <div className="flex items-center justify-end gap-2 mt-6">
                <button type="button" onClick={() => setItems(DEFAULT_SIDEBAR_ITEMS)} className="btn-ghost px-4">{t('settings.resetDefault')}</button>
                <SaveButton onClick={handleSave} loading={saving} saved={savedFlash} />
            </div>
        </SettingsSection>
    );
}
