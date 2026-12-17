'use client';
import { LoadingRows } from '../components/UI/Skeleton';
import { useTranslation } from 'react-i18next';
import React from 'react';
import { useApp } from '../context/AppContext';
import ReportingPage from '../components/Reporting/ReportingPage';
import { usePageTitle } from '../hooks/usePageTitle';

export default function ReportingRoute() {
    const { t } = useTranslation();
    const { currentUser } = useApp();
    usePageTitle('Reporting');
    if (!currentUser) return (
        <div className="page"><LoadingRows label={t('common.loading')} /></div>
    );
    return <ReportingPage currentUser={currentUser} />;
}
