'use client';

import React from 'react';
import { useApp } from '../context/AppContext';
import Settings from '../components/Profile/Settings';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../hooks/usePageTitle';

export default function EinstellungenPage() {
    const { session, employees, departments, fetchData } = useApp();
    const { t } = useTranslation();
    usePageTitle(t('nav.settings'));

    return (
            <Settings
                session={session}
                employees={employees}
                departments={departments}
                onUpdate={fetchData}
            />
    );
}
