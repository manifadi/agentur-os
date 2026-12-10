'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import ResourcePlanner from '../components/ResourcePlanner/ResourcePlanner';
import { usePageTitle } from '../hooks/usePageTitle';

export default function RessourcenPage() {
    const { t } = useTranslation();
    usePageTitle(t('resources.title'));
    return <ResourcePlanner />;
}
