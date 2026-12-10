import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import SidePanel from '../UI/SidePanel';

interface Position { id: string; title: string; category: string | null; hourly_rate: number }

export default function HourlyRatesSidebar({ isOpen, onClose, organizationId }: {
    isOpen: boolean;
    onClose: () => void;
    organizationId: string;
}) {
    const { t, i18n } = useTranslation();
    const [positions, setPositions] = useState<Position[] | null>(null);

    useEffect(() => {
        if (!isOpen || !organizationId) return;
        let stale = false;
        supabase.from('agency_positions').select('*').eq('organization_id', organizationId).order('hourly_rate', { ascending: false })
            .then(({ data }) => { if (!stale) setPositions((data as Position[]) ?? []); });
        return () => { stale = true; };
    }, [isOpen, organizationId]);

    if (!isOpen) return null;

    const eur = (n: number) => `${Number(n).toLocaleString(i18n.language, { maximumFractionDigits: 0 })} €`;

    return (
        <SidePanel label={t('project.rates')} onClose={onClose}>
            <div className="flex items-center justify-between px-6 pt-6 pb-4">
                <h2 className="ds-heading">{t('project.rates')}</h2>
                <button type="button" onClick={onClose} className="side-icon-btn -mr-2" aria-label={t('common.close')}><X size={17} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 pb-6">
                {!positions && <p className="ds-callout text-text-muted">{t('common.loading')}</p>}
                {positions?.length === 0 && (
                    <p className="ds-callout text-text-muted">
                        {t('project.noRates')}{' '}
                        <Link href="/einstellungen?section=stundensaetze" className="text-text-primary underline underline-offset-4">{t('project.addRates')}</Link>
                    </p>
                )}
                {!!positions?.length && (
                    <ul>
                        {positions.map(p => (
                            <li key={p.id} className="flex items-center gap-4 min-h-[56px] border-b border-default last:border-b-0">
                                <span className="flex-1 min-w-0">
                                    <span className="block truncate text-[14px] font-semibold text-text-primary">{p.title}</span>
                                    {p.category && <span className="block truncate text-[12px] text-text-muted">{p.category}</span>}
                                </span>
                                <span className="text-[14px] text-text-primary tabular-nums whitespace-nowrap">{eur(p.hourly_rate)}/h</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </SidePanel>
    );
}
