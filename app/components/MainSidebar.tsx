'use client';

import React, { useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import {
    BarChart3, Building2, CalendarDays, CheckSquare, ChevronsUpDown, Clock, Folder, Home,
    Menu, X, LogOut, PanelLeftClose, PanelLeftOpen, Receipt, Search, Settings as SettingsIcon, Table2, Umbrella,
} from 'lucide-react';
import { AgencySettings, Employee, SidebarItemId, ALL_SIDEBAR_ITEMS, visibleSidebarItems } from '../types';
import { useApp } from '../context/AppContext';
import { projectColor } from '../utils/projectColor';
import AccountSwitcher from './AccountSwitcher';
import ConfirmModal from './Modals/ConfirmModal';
import MoreAppsButton from './MoreAppsButton';
import ClockBox from './TimeTracking/ClockBox';
import UserAvatar from './UI/UserAvatar';

type Group = 'main' | 'work' | 'finance';

const NAV: Record<SidebarItemId, { icon: React.ComponentType<any>; i18n: string; group: Group }> = {
    dashboard:         { icon: Home,         i18n: 'nav.dashboard',        group: 'main' },
    global_tasks:      { icon: CheckSquare,  i18n: 'nav.tasks',            group: 'main' },
    kalender:          { icon: CalendarDays, i18n: 'nav.calendar',         group: 'main' },
    projects_overview: { icon: Folder,       i18n: 'nav.projects',         group: 'work' },
    clients:           { icon: Building2,    i18n: 'nav.clients',          group: 'work' },
    resource_planning: { icon: Table2,       i18n: 'nav.resources',        group: 'work' },
    time_tracking:     { icon: Clock,        i18n: 'nav.timeTracking',     group: 'work' },
    absences:          { icon: Umbrella,     i18n: 'nav.absences',         group: 'work' },
    reporting:         { icon: BarChart3,    i18n: 'nav.reporting',        group: 'work' },
    invoices_register: { icon: Receipt,      i18n: 'nav.invoicesRegister', group: 'finance' },
};
const GROUPS: { id: Group; label?: string }[] = [
    { id: 'main' },
    { id: 'work', label: 'nav.groupWork' },
    { id: 'finance', label: 'nav.groupFinance' },
];
const hrefOf = (id: SidebarItemId) => ALL_SIDEBAR_ITEMS.find(i => i.id === id)?.href ?? '/';

export type SidebarView = SidebarItemId | 'settings';

interface MainSidebarProps {
    currentView: SidebarView;
    isSidebarExpanded: boolean;
    setIsSidebarExpanded: (expanded: boolean) => void;
    agencySettings: AgencySettings | null;
    onLogout: () => void;
    activeUser?: Employee;
}

function NavItem({ href, icon: Icon, label, active, badge, expanded }: {
    href: string; icon: React.ComponentType<any>; label: string; active: boolean; badge?: number; expanded: boolean;
}) {
    return (
        <Link
            href={href}
            title={expanded ? undefined : label}
            aria-label={expanded ? undefined : label}
            aria-current={active ? 'page' : undefined}
            className={`side-item relative ${active ? 'active' : ''} ${expanded ? '' : 'justify-center px-0'}`}
        >
            <Icon size={16} strokeWidth={1.6} className="shrink-0" />
            {expanded && <span className="flex-1 truncate">{label}</span>}
            {!!badge && (expanded
                ? <span className="side-badge">{badge > 99 ? '99+' : badge}</span>
                : <span className="absolute top-1.5 right-3 w-1.5 h-1.5 rounded-full" style={{ background: 'var(--brand)' }} />)}
        </Link>
    );
}

export default function MainSidebar({
    currentView, isSidebarExpanded: desktopExpanded, setIsSidebarExpanded, agencySettings, onLogout, activeUser,
}: MainSidebarProps) {
    const { t } = useTranslation();
    const { projects, personalTodos } = useApp();
    const [drawer, setDrawer] = useState(false);
    const [mobile, setMobile] = useState(false);
    const path = usePathname();
    const expanded = mobile || desktopExpanded;
    const menuButton = useRef<HTMLButtonElement>(null);
    const sidebar = useRef<HTMLElement>(null);
    React.useEffect(() => {
        const media = matchMedia('(max-width: 767px)');
        const sync = () => { setMobile(media.matches); setDrawer(false); };
        sync();
        media.addEventListener('change', sync);
        return () => media.removeEventListener('change', sync);
    }, []);
    React.useEffect(() => { setDrawer(false); }, [path]);
    React.useEffect(() => {
        if (!drawer) return;
        const main = document.querySelector('main');
        main?.setAttribute('inert', '');
        sidebar.current?.focus();
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !document.querySelector('[aria-modal=true]')) {
                setDrawer(false);
                menuButton.current?.focus();
            }
        };
        document.addEventListener('keydown', key);
        return () => { main?.removeAttribute('inert'); document.removeEventListener('keydown', key); };
    }, [drawer]);
    const switcherRef = useRef<HTMLButtonElement>(null);
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);

    const openTasks = useMemo(() => {
        if (!activeUser) return 0;
        const assigned = projects.reduce(
            (n, p) => n + (p.todos || []).filter(x => !x.is_done && x.assigned_to === activeUser.id).length, 0);
        return assigned + personalTodos.filter(x => !x.is_done).length;
    }, [projects, personalTodos, activeUser]);

    const favorites = useMemo(() => {
        const ids = activeUser?.dashboard_config?.favoriteProjectIds ?? [];
        return projects.filter(p => ids.includes(p.id)).slice(0, 6);
    }, [projects, activeUser]);

    const visible = visibleSidebarItems(activeUser?.dashboard_config);
    const hidden = ALL_SIDEBAR_ITEMS
        .filter(i => !visible.includes(i.id))
        .map(i => ({ id: i.id, label: t(NAV[i.id].i18n), href: i.href, icon: NAV[i.id].icon }));

    const company = agencySettings?.company_name || 'Vela';
    const toggleLabel = t(mobile ? 'common.close' : expanded ? 'nav.collapse' : 'nav.expand');

    return (
        <>
        <div className="md:hidden fixed inset-x-0 top-0 z-40 h-14 bg-surface border-b border-default flex items-center px-3 gap-2">
            <button type="button" ref={menuButton} aria-label={t('shiftUi.menu')} aria-expanded={drawer} className="side-icon-btn !w-10 !h-10" onClick={() => setDrawer(true)}><Menu size={19} /></button>
            <span className="flex-1 truncate font-semibold">{t(currentView === 'settings' ? 'nav.settings' : NAV[currentView]?.i18n ?? 'nav.dashboard')}</span>
            <button className="side-icon-btn !w-10 !h-10" aria-label={t('nav.search')} onClick={() => window.dispatchEvent(new CustomEvent('agentur-os-open-search'))}><Search size={18}/></button>
            <div className="w-10"><ClockBox compact /></div>
        </div>
        {drawer && <div className="fixed inset-0 z-50 bg-black/40 md:hidden" onClick={() => setDrawer(false)} />}
        <aside ref={sidebar} tabIndex={-1}
            onClick={e => { if (mobile && (e.target as Element).closest('a[href]')) setDrawer(false); }}
            className={`fixed left-0 top-0 bottom-0 ${drawer ? 'flex' : 'hidden md:flex'} flex-col z-50 transition-all duration-300 outline-none ${expanded ? 'w-[232px]' : 'w-[72px]'}`}
            style={{ background: 'var(--sidebar-bg)', borderRight: '1px solid var(--sidebar-border)' }}
        >
            <div className="px-3 pt-3.5 pb-2 shrink-0 space-y-2.5">
                <button
                    ref={switcherRef}
                    type="button"
                    onClick={() => setSwitcherOpen(o => !o)}
                    title={t('nav.switchOrg')} aria-label={t('nav.switchOrg')}
                    className={`w-full flex items-center gap-2.5 rounded-xl p-1 hover:bg-hover transition-colors ${expanded ? '' : 'justify-center'}`}
                >
                    <span
                        className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center overflow-hidden text-[13px] font-bold"
                        style={agencySettings?.logo_url
                            ? { background: 'var(--bg-surface)', border: '1px solid var(--border-default)' }
                            : { background: 'var(--ink-surface)', color: 'var(--ink-text)' }}
                    >
                        {agencySettings?.logo_url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={agencySettings.logo_url} alt="" className="w-full h-full object-contain p-1" />
                            : company[0].toUpperCase()}
                    </span>
                    {expanded && (
                        <>
                            <span className="flex-1 min-w-0 text-left text-[14px] font-semibold truncate text-text-primary">{company}</span>
                            <ChevronsUpDown size={14} className="shrink-0 text-text-muted" />
                        </>
                    )}
                </button>
                <AccountSwitcher open={switcherOpen} onClose={() => setSwitcherOpen(false)} anchorRef={switcherRef} />

                <button
                    onClick={() => window.dispatchEvent(new CustomEvent('agentur-os-open-search'))}
                    title={expanded ? undefined : t('nav.search')}
                    aria-label={t('nav.search')}
                    className={`side-search ${expanded ? '' : 'justify-center px-0'}`}
                >
                    <Search size={15} className="shrink-0" />
                    {expanded && <><span className="flex-1 text-left">{t('nav.search')}</span><kbd>⌘K</kbd></>}
                </button>
            </div>

            <nav className={`flex-1 min-h-0 px-2.5 pb-3 scrollbar-none overflow-y-auto overflow-x-hidden`}>
                {GROUPS.map(group => {
                    const items = visible.filter(id => NAV[id]?.group === group.id);
                    if (!items.length) return null;
                    return (
                        <div key={group.id} className="mb-2">
                            {group.label && (expanded
                                ? <div className="side-label">{t(group.label)}</div>
                                : <div className="h-px mx-2 my-2" style={{ background: 'var(--sidebar-border)' }} />)}
                            {items.map(id => (
                                <NavItem
                                    key={id}
                                    href={hrefOf(id)}
                                    icon={NAV[id].icon}
                                    label={t(NAV[id].i18n)}
                                    active={currentView === id}
                                    badge={id === 'global_tasks' ? openTasks : undefined}
                                    expanded={expanded}
                                />
                            ))}
                        </div>
                    );
                })}

                {hidden.length > 0 && <MoreAppsButton hidden={hidden} isSidebarExpanded={expanded} />}

                {expanded && favorites.length > 0 && (
                    <div className="mt-2">
                        <div className="side-label">{t('nav.groupFavorites')}</div>
                        {favorites.map(p => (
                            <Link key={p.id} href={`/projekte/${p.id}`} className="side-item">
                                <span className={`w-2 h-2 mx-1 rounded-full shrink-0 ${projectColor(p.id)}`} />
                                <span className="truncate">{p.title}</span>
                            </Link>
                        ))}
                    </div>
                )}
            </nav>

            <div className="px-2.5 pb-3 pt-1 shrink-0 space-y-2">
                <NavItem href="/einstellungen" icon={SettingsIcon} label={t('nav.settings')} active={currentView === 'settings'} expanded={expanded} />
                <ClockBox compact={!expanded} />
                <div className={`flex items-center gap-2 pt-1 ${expanded ? 'px-1' : 'flex-col'}`}>
                    <UserAvatar src={activeUser?.avatar_url} name={activeUser?.name} initials={activeUser?.initials} size="sm" />
                    {expanded && (
                        <div className="flex-1 min-w-0 text-[14px] font-semibold truncate text-text-primary">{activeUser?.name || t('common.user')}</div>
                    )}
                    <button onClick={() => mobile ? setDrawer(false) : setIsSidebarExpanded(!expanded)} className="side-icon-btn" title={toggleLabel} aria-label={toggleLabel}>
                        {mobile ? <X size={15}/> : expanded ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
                    </button>
                    <button onClick={() => setConfirmLogout(true)} className="side-icon-btn" title={t('auth.logout')} aria-label={t('auth.logout')}>
                        <LogOut size={15} />
                    </button>
                </div>
            </div>

            <ConfirmModal
                isOpen={confirmLogout}
                title={t('auth.logoutTitle')}
                message={t('auth.logoutText')}
                onConfirm={() => { setConfirmLogout(false); onLogout(); }}
                onCancel={() => setConfirmLogout(false)}
                type="warning"
                confirmText={t('auth.logout')}
                cancelText={t('common.cancel')}
            />
        </aside>
        </>
    );
}
