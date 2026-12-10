'use client';

import { useTranslation } from 'react-i18next';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Grid3x3 } from 'lucide-react';
import { SidebarItemId } from '../types';

interface HiddenItem {
    id: SidebarItemId;
    label: string;
    href: string;
    icon: React.ComponentType<any>;
}

interface Props {
    hidden: HiddenItem[];
    isSidebarExpanded: boolean;
}

// "Mehr"-Button am Sidebar-Ende: öffnet ein Popover-Grid mit Bereichen,
// die der User aus der Sidebar entfernt hat, aber weiterhin nutzen kann.
//
// UX: Klick toggled das Popover, Hover des Buttons zeigt Tooltip (kollabierte Sidebar).
// Klick auf ein Item → navigiert + schließt Popover.
// Klick außerhalb / Esc → schließt.
export default function MoreAppsButton({ hidden, isSidebarExpanded }: Props) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);

    // Das Menü liegt im body, weil die Seitenleiste scrollt und es sonst abschneidet.
    useLayoutEffect(() => {
        if (!open || !ref.current || !menu.current) return;
        const r = ref.current.getBoundingClientRect();
        menu.current.style.left = `${r.right + 12}px`;
        menu.current.style.top = `${Math.max(12, Math.min(r.top, window.innerHeight - menu.current.offsetHeight - 12))}px`;
    }, [open, isSidebarExpanded]);

    useEffect(() => {
        if (!open) return;
        const onClick = (e: MouseEvent) => {
            const el = e.target as Node;
            if (!ref.current?.contains(el) && !menu.current?.contains(el)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onClick);
        const onResize = () => setOpen(false);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onResize);
        return () => {
            document.removeEventListener('mousedown', onClick);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onResize);
        };
    }, [open]);

    if (hidden.length === 0) return null;

    return (
        <div ref={ref} className="relative">
            <button
                onClick={() => setOpen(o => !o)}
                aria-expanded={open}
                className="w-full relative group flex items-center"
                title={t('nav.moreAreas')}
            >
                <div
                    className={`flex items-center rounded-sm transition-all duration-200 w-full ${isSidebarExpanded ? 'gap-3 px-2.5 h-[34px]' : 'justify-center h-[34px]'}`}
                    style={open ? {
                        background: 'var(--bg-hover)',
                        color: 'var(--sidebar-text-hover)',
                    } : {
                        color: 'var(--sidebar-text)',
                    }}
                    onMouseEnter={e => {
                        if (!open) {
                            (e.currentTarget as HTMLElement).style.background = 'var(--sidebar-hover-bg)';
                            (e.currentTarget as HTMLElement).style.color = 'var(--sidebar-text-hover)';
                        }
                    }}
                    onMouseLeave={e => {
                        if (!open) {
                            (e.currentTarget as HTMLElement).style.background = '';
                            (e.currentTarget as HTMLElement).style.color = 'var(--sidebar-text)';
                        }
                    }}
                >
                    <div className="shrink-0">
                        <Grid3x3 size={16} strokeWidth={1.6} />
                    </div>
                    {isSidebarExpanded && (
                        <>
                            <span className="text-[13px] whitespace-nowrap overflow-hidden flex-1 text-left">
                                {t('nav.more')}
                            </span>
                            <span
                                className="text-[12px] font-semibold px-1.5 py-0.5 rounded-sm"
                                style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                            >
                                {hidden.length}
                            </span>
                        </>
                    )}
                </div>

                {/* Tooltip wenn collapsed */}
                {!isSidebarExpanded && !open && (
                    <div className="absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none z-[60]">
                        <div
                            className="text-[12px] font-semibold py-1.5 px-2.5 rounded-2xl whitespace-nowrap shadow-lg border border-white/10"
                            style={{ background: 'var(--ink-surface)', color: 'var(--ink-text)' }}
                        >
                            {t('nav.more')} ({hidden.length})
                        </div>
                    </div>
                )}
            </button>

            {/* Popover */}
            {open && createPortal(
                <div
                    ref={menu}
                    className="fixed z-[80] w-[260px] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl p-2 bg-surface border border-default shadow-lg animate-in fade-in duration-150"
                >
                    <div className="px-2 py-1.5">
                        <span className="ds-caption">
                            {t('nav.moreAreas')}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                        {hidden.map(item => {
                            const Icon = item.icon;
                            return (
                                <Link
                                    key={item.id}
                                    href={item.href}
                                    onClick={() => setOpen(false)}
                                    className="flex flex-col items-center gap-2 p-3 rounded-sm transition"
                                    style={{
                                        color: 'var(--text-secondary)',
                                        background: 'transparent',
                                    }}
                                    onMouseEnter={e => {
                                        (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)';
                                        (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)';
                                    }}
                                    onMouseLeave={e => {
                                        (e.currentTarget as HTMLElement).style.background = '';
                                        (e.currentTarget as HTMLElement).style.color = 'var(--text-secondary)';
                                    }}
                                >
                                    <div
                                        className="w-10 h-10 rounded-sm flex items-center justify-center shrink-0"
                                        style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}
                                    >
                                        <Icon size={18} strokeWidth={1.75} />
                                    </div>
                                    <span className="text-[12px] font-medium text-center leading-tight">
                                        {item.label}
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                    <div className="px-2 pt-2 mt-1" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <Link
                            href="/einstellungen?section=navigation"
                            onClick={() => setOpen(false)}
                            className="block text-[12px] py-1.5 px-1 transition"
                            style={{ color: 'var(--text-muted)' }}
                            onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)'}
                            onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)'}
                        >
                            {t('nav.customize')} →
                        </Link>
                    </div>
                </div>,
                document.body,
            )}
        </div>
    );
}
