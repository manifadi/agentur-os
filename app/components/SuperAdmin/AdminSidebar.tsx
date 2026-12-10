'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Archive, ArrowLeft, Building2, Inbox, LayoutDashboard, LogOut, MessageSquare, ScrollText, Shield } from 'lucide-react';
import ConfirmModal from '../Modals/ConfirmModal';

const NAV = [
    { href: '/admin', label: 'Übersicht', icon: LayoutDashboard },
    { href: '/admin/agencies', label: 'Agenturen', icon: Building2 },
    { href: '/admin/requests', label: 'Anfragen', icon: Inbox },
    { href: '/admin/reports', label: 'Feedback', icon: MessageSquare },
    { href: '/admin/backups', label: 'Backups', icon: Archive },
    { href: '/admin/audit', label: 'Protokoll', icon: ScrollText },
];

export default function AdminSidebar({ pendingRequests = 0, newFeedback = 0, onLogout, userEmail }: {
    pendingRequests?: number; newFeedback?: number; onLogout: () => void; userEmail?: string;
}) {
    const pathname = usePathname() || '';
    const [confirmLogout, setConfirmLogout] = useState(false);
    const badges: Record<string, number> = { '/admin/requests': pendingRequests, '/admin/reports': newFeedback };

    return (
        <aside className="fixed left-0 top-0 bottom-0 w-[232px] flex flex-col z-50" style={{ background: 'var(--sidebar-bg)', borderRight: '1px solid var(--sidebar-border)' }}>
            <div className="flex items-center gap-2.5 px-4 pt-4 pb-4">
                <span className="w-7 h-7 shrink-0 rounded-sm flex items-center justify-center" style={{ background: 'var(--ink-surface)', color: 'var(--ink-text)' }}><Shield size={14} /></span>
                <span className="text-[14px] font-semibold text-text-primary">Super Admin</span>
            </div>

            <nav className="flex-1 min-h-0 overflow-y-auto px-2.5">
                {NAV.map(({ href, label, icon: Icon }) => {
                    const active = href === '/admin' ? pathname === href : pathname.startsWith(href);
                    return (
                        <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`side-item ${active ? 'active' : ''}`}>
                            <Icon size={16} strokeWidth={1.6} className="shrink-0" />
                            <span className="flex-1 truncate">{label}</span>
                            {!!badges[href] && <span className="side-badge">{badges[href]}</span>}
                        </Link>
                    );
                })}
            </nav>

            <div className="px-2.5 pb-3 space-y-2">
                <Link href="/dashboard" className="side-item"><ArrowLeft size={16} strokeWidth={1.6} /> Zurück zur App</Link>
                <div className="flex items-center gap-2 pl-2.5">
                    <span className="flex-1 truncate text-[12px] text-text-muted" title={userEmail}>{userEmail}</span>
                    <button type="button" onClick={() => setConfirmLogout(true)} className="side-icon-btn" title="Abmelden" aria-label="Abmelden"><LogOut size={15} /></button>
                </div>
            </div>

            <ConfirmModal
                isOpen={confirmLogout} title="Abmelden?" message="Du wirst von diesem Konto abgemeldet." confirmText="Abmelden" type="warning"
                onConfirm={() => { setConfirmLogout(false); onLogout(); }} onCancel={() => setConfirmLogout(false)}
            />
        </aside>
    );
}
