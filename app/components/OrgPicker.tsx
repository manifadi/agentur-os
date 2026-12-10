import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthCard } from './AuthCard';
import ClientLogo from './UI/ClientLogo';

export interface MyOrganization {
    organization_id: string;
    name: string;
    logo_url: string | null;
    role: string;
}

interface OrgPickerProps {
    organizations: MyOrganization[];
    onPick: (organizationId: string) => void;
}

export default function OrgPicker({ organizations, onPick }: OrgPickerProps) {
    const { t } = useTranslation();
    const [picking, setPicking] = useState<string | null>(null);

    const handlePick = (orgId: string) => {
        if (picking) return;
        setPicking(orgId);
        onPick(orgId);
    };

    return (
        <AuthCard title={t('auth.chooseOrg')}>
            <div className="-mx-3 -mt-2">
                {organizations.map(org => (
                    <button key={org.organization_id} type="button" onClick={() => handlePick(org.organization_id)} disabled={picking !== null} className={`w-full flex items-center gap-3 min-h-[56px] px-3 rounded-sm text-left hover:bg-hover transition ${picking && picking !== org.organization_id ? 'opacity-40' : ''}`}>
                        <ClientLogo src={org.logo_url ?? undefined} name={org.name} size={36} />
                        <span className="flex-1 truncate text-[14px] font-semibold text-text-primary">{org.name}</span>
                        {picking === org.organization_id && <span className="text-[12px] text-text-muted">{t('common.loading')}</span>}
                    </button>
                ))}
            </div>
        </AuthCard>
    );
}
