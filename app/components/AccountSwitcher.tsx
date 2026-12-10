'use client';

import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StoredAccount } from '../utils/accountVault';
import ClientLogo from './UI/ClientLogo';

interface AccountSwitcherProps {
    open: boolean;
    onClose: () => void;
    anchorRef: React.RefObject<HTMLElement>;
}

export default function AccountSwitcher({ open, onClose, anchorRef }: AccountSwitcherProps) {
    const { t } = useTranslation();
    const {
        accounts, activeAccountId, switchAccount, startAddAccount, switchingAccount,
        myOrganizations, activeOrganizationId, switchOrganization,
    } = useApp();
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    const [mounted, setMounted] = useState(false);

    useLayoutEffect(() => { setMounted(true); }, []);

    useLayoutEffect(() => {
        if (!open || !anchorRef.current) return;
        const rect = anchorRef.current.getBoundingClientRect();
        const width = 280;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
        setPos({ top: rect.bottom + 8, left });
    }, [open, anchorRef]);

    if (!mounted || !open || !pos) return null;

    const handleSwitch = (acc: StoredAccount) => {
        if (acc.id === activeAccountId) { onClose(); return; }
        onClose();
        switchAccount(acc.id);
    };

    const row = (key: string, logo: string | null | undefined, title: string, sub: string | undefined, active: boolean, onClick: () => void) => (
        <button key={key} type="button" onClick={onClick} aria-current={active || undefined} className="w-full flex items-center gap-3 min-h-[44px] px-2.5 py-1.5 rounded-sm text-left hover:bg-hover transition-colors">
            <ClientLogo src={logo ?? undefined} name={title} size={30} />
            <span className="flex-1 min-w-0">
                <span className="block truncate text-[13px] font-medium text-text-primary">{title}</span>
                {sub && <span className="block truncate text-[12px] text-text-muted">{sub}</span>}
            </span>
            {active && <Check size={15} className={`shrink-0 text-text-primary ${switchingAccount ? 'opacity-40' : ''}`} />}
        </button>
    );

    return createPortal(
        <>
            <div className="fixed inset-0 z-[140]" onClick={onClose} />
            <div className="fixed z-[141] w-[280px] max-h-[70vh] overflow-y-auto p-1.5 rounded-md bg-surface border border-default shadow-lg animate-in fade-in duration-150" style={{ top: pos.top, left: pos.left }}>
                {myOrganizations.length > 1 && (
                    <div className="pb-1.5 mb-1.5 border-b border-subtle">
                        {myOrganizations.map(org => row(org.organization_id, org.logo_url, org.name, undefined, org.organization_id === activeOrganizationId, () => {
                            onClose();
                            if (org.organization_id !== activeOrganizationId) switchOrganization(org.organization_id);
                        }))}
                    </div>
                )}
                {accounts.map(acc => row(acc.id, acc.logoUrl, acc.agencyName || acc.email, acc.agencyName ? acc.email : acc.userName || undefined, acc.id === activeAccountId, () => handleSwitch(acc)))}
                <button type="button" onClick={() => { onClose(); startAddAccount(); }} className="w-full flex items-center gap-3 min-h-[44px] px-2.5 rounded-sm text-left text-[13px] font-medium text-text-secondary hover:bg-hover hover:text-text-primary transition-colors">
                    <span className="w-[30px] h-[30px] rounded-sm bg-subtle flex items-center justify-center"><Plus size={15} /></span>{t('auth.addAccount')}
                </button>
            </div>
        </>,
        document.body,
    );
}
