'use client';

import { findOwnEmployee } from '../../utils/employee';
import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Employee, Department } from '../../types';
import { supabase } from '../../supabaseClient';
import { setStoredLocale } from '../../i18n/I18nProvider';
import { Locale } from '../../i18n/config';
import AdminUserManagement from './AdminUserManagement';
import AdminDepartmentManagement from './AdminDepartmentManagement';
import AdminRateManagement from './AdminRateManagement';
import AdminAgencySettings from './AdminAgencySettings';
import AppearanceSettings from './AppearanceSettings';
import CalendarConnectionsSettings from './CalendarConnectionsSettings';
import NavigationSettings from './NavigationSettings';
import UserAvatar from '../UI/UserAvatar';
import ViewSwitcher from '../UI/ViewSwitcher';
import { Field } from '../UI/Dialog';
import { Group, Row, SaveButton, SettingsSection } from './settingsUi';
import { uploadFileToSupabase } from '../../utils/supabaseUtils';

type Section = 'profil' | 'design' | 'kalender' | 'navigation' | 'unternehmen' | 'team' | 'abteilungen' | 'stundensaetze' | 'branding' | 'vorlagen';

// labelKey → i18n-Schlüssel (settings.*); via t(...) gerendert.
const NAV: { groupKey: string; adminOnly: boolean; items: { id: Section; labelKey: string }[] }[] = [
    {
        groupKey: 'settings.groupMe',
        adminOnly: false,
        items: [
            { id: 'profil', labelKey: 'settings.profile' },
            { id: 'design', labelKey: 'settings.appearance' },
            { id: 'navigation', labelKey: 'settings.navigation' },
            { id: 'kalender', labelKey: 'settings.calendar' },
        ],
    },
    {
        groupKey: 'settings.groupAgency',
        adminOnly: true,
        items: [
            { id: 'unternehmen', labelKey: 'settings.company' },
            { id: 'team', labelKey: 'settings.team' },
            { id: 'abteilungen', labelKey: 'settings.departments' },
            { id: 'stundensaetze', labelKey: 'settings.rates' },
            { id: 'branding', labelKey: 'settings.branding' },
            { id: 'vorlagen', labelKey: 'settings.templates' },
        ],
    },
];

interface Props {
    session: any;
    employees: Employee[];
    departments: Department[];
    onUpdate: () => void;
}

const VALID_SECTIONS: Section[] = ['profil', 'design', 'kalender', 'navigation', 'unternehmen', 'team', 'abteilungen', 'stundensaetze', 'branding', 'vorlagen'];

export default function Settings({ session, employees, departments, onUpdate }: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { t, i18n } = useTranslation();

    // Section aus URL-Param lesen — erlaubt Deep-Linking wie /einstellungen?section=navigation
    const paramSection = searchParams?.get('section') as Section | null;
    const initialSection: Section = paramSection && VALID_SECTIONS.includes(paramSection) ? paramSection : 'profil';

    const [section, setSectionState] = useState<Section>(initialSection);
    const [loading, setLoading] = useState(false);
    const [saved, setSaved] = useState(false);

    const currentUser = findOwnEmployee(employees, session) ?? null;
    const isAdmin = currentUser?.role === 'admin';

    // URL → State (z.B. wenn der User über einen externen Link mit ?section=… kommt)
    useEffect(() => {
        if (paramSection && VALID_SECTIONS.includes(paramSection) && paramSection !== section) {
            setSectionState(paramSection);
        }
    }, [paramSection]);

    // State → URL (Sidebar-Klick aktualisiert URL ohne Page-Reload)
    const setSection = (next: Section) => {
        setSectionState(next);
        const params = new URLSearchParams(searchParams?.toString() || '');
        params.set('section', next);
        router.replace(`/einstellungen?${params.toString()}`, { scroll: false });
    };

    const [name, setName] = useState('');
    const [initials, setInitials] = useState('');
    const [phone, setPhone] = useState('');
    const [deptId, setDeptId] = useState('');
    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

    useEffect(() => {
        if (currentUser) {
            setName(currentUser.name);
            setInitials(currentUser.initials);
            setPhone(currentUser.phone || '');
            setDeptId(currentUser.department_id || '');
            setAvatarUrl(currentUser.avatar_url || null);
        }
    }, [currentUser?.id]);

    const handleSaveProfile = async () => {
        if (!currentUser) return;
        setLoading(true);
        const { error } = await supabase.from('employees').update({
            name,
            initials: initials.toUpperCase(),
            phone: phone || null,
            department_id: deptId || null,
        }).eq('id', currentUser.id);
        setLoading(false);
        if (error) { toast.error(t('settings.saveError')); return; }
        onUpdate();
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    };

    const currentLocale: Locale = i18n.language?.startsWith('en') ? 'en' : 'de';
    const handleSetLocale = async (loc: Locale) => {
        if (loc === currentLocale) return;
        setStoredLocale(loc);                 // i18n + localStorage sofort
        if (currentUser) {
            await supabase.from('employees').update({ locale: loc }).eq('id', currentUser.id);
        }
    };

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !currentUser) return;
        setLoading(true);
        try {
            const url = await uploadFileToSupabase(file, 'avatars');
            setAvatarUrl(url);
            await supabase.from('employees').update({ avatar_url: url }).eq('id', currentUser.id);
            onUpdate();
        } catch (err) {
            console.error(err);
            toast.error(t('settings.uploadError'));
        }
        setLoading(false);
    };

    const groups = NAV.filter(g => !g.adminOnly || isAdmin);
    const mismatch = !!currentUser && currentUser.email?.toLowerCase() !== session?.user?.email?.toLowerCase();

    return (
        <div className="page">
            <div className="page-head"><h1 className="ds-display">{t('nav.settings')}</h1></div>

            <div className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-6 items-start">
                <nav className="lg:hidden flex gap-2 overflow-x-auto scrollbar-none -mx-5 px-5 md:-mx-8 md:px-8">
                    {groups.flatMap(g => g.items).map(({ id, labelKey }) => (
                        <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id} className={`filter-pill shrink-0 ${section === id ? 'active' : ''}`}>{t(labelKey)}</button>
                    ))}
                </nav>
                <nav className="card hidden lg:block p-3 sticky top-6">
                    {groups.map(({ groupKey, items }) => (
                        <div key={groupKey} className="pb-2 last:pb-0">
                            <div className="side-label">{t(groupKey)}</div>
                            {items.map(({ id, labelKey }) => (
                                <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id} className={`w-full h-9 px-2.5 rounded-sm text-left text-[13px] transition-colors ${section === id ? 'bg-hover font-semibold text-text-primary' : 'text-text-secondary hover:bg-hover'}`}>{t(labelKey)}</button>
                            ))}
                        </div>
                    ))}
                </nav>

                <section className="card p-6 sm:p-8 min-w-0">
                    {section === 'profil' && (
                        <SettingsSection title={t('settings.profile')}>
                            <Group>
                                <div className="flex items-center gap-5 mb-7">
                                    <UserAvatar src={avatarUrl} name={name} initials={initials} size="xl" />
                                    <div className="min-w-0">
                                        <div className="ds-title truncate">{name || '–'}</div>
                                        <div className="text-[13px] text-text-muted truncate">{[currentUser?.job_title, session?.user?.email].filter(Boolean).join(' · ')}</div>
                                        <label className="inline-block mt-2 text-[13px] font-semibold text-text-primary cursor-pointer hover:underline focus-within:underline">
                                            {t('settings.changePhoto')}
                                            <input type="file" className="sr-only" accept="image/*" onChange={handleAvatarUpload} />
                                        </label>
                                    </div>
                                </div>
                                {mismatch && <p className="mb-6 px-4 py-3 rounded-sm bg-warning-subtle text-warning-text text-[13px]">{t('settings.emailMismatch', { email: session?.user?.email })}</p>}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                    <Field label={t('settings.name')}><input className="input-field" value={name} onChange={e => setName(e.target.value)} /></Field>
                                    <Field label={t('settings.initials')}><input className="input-field uppercase" value={initials} onChange={e => setInitials(e.target.value)} maxLength={2} /></Field>
                                    <Field label={t('settings.phone')}><input className="input-field" type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
                                    <Field label={t('settings.department')}>
                                        <select className="input-field" value={deptId} onChange={e => setDeptId(e.target.value)}>
                                            <option value="">{t('settings.noDepartment')}</option>
                                            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                                        </select>
                                    </Field>
                                </div>
                                <div className="flex justify-end mt-6"><SaveButton onClick={handleSaveProfile} loading={loading} saved={saved} /></div>
                            </Group>
                            <Group>
                                <Row title={t('settings.language')} sub={t('settings.languageSubtitle')}>
                                    <ViewSwitcher<Locale>
                                        options={[{ value: 'de', label: t('settings.languageGerman') }, { value: 'en', label: t('settings.languageEnglish') }]}
                                        value={currentLocale}
                                        onChange={handleSetLocale}
                                    />
                                </Row>
                            </Group>
                        </SettingsSection>
                    )}
                    {section === 'design' && <AppearanceSettings />}
                    {section === 'navigation' && currentUser && <NavigationSettings currentUser={currentUser} onUpdate={onUpdate} />}
                    {section === 'kalender' && currentUser && <CalendarConnectionsSettings currentUser={currentUser} organizationId={(currentUser as any).organization_id} />}
                    {isAdmin && currentUser && <>
                        {section === 'unternehmen' && <AdminAgencySettings section="company" />}
                        {section === 'team' && <AdminUserManagement employees={employees} departments={departments} currentEmployee={currentUser} onUpdate={onUpdate} />}
                        {section === 'abteilungen' && <AdminDepartmentManagement departments={departments} organizationId={currentUser.organization_id || ''} onUpdate={onUpdate} />}
                        {section === 'stundensaetze' && <AdminRateManagement />}
                        {section === 'branding' && <AdminAgencySettings section="branding" />}
                        {section === 'vorlagen' && <AdminAgencySettings section="templates" />}
                    </>}
                </section>
            </div>
        </div>
    );
}
