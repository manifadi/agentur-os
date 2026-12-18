'use client';
import ScreenSkeleton from '../components/UI/ScreenSkeleton';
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
        <ScreenSkeleton/>
    );
    return <ReportingPage currentUser={currentUser} />;
}
