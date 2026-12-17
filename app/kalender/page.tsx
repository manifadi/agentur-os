'use client';
import { LoadingRows } from '../components/UI/Skeleton';
import React from 'react';
import { useTranslation } from 'react-i18next';
import CalendarPage from '../components/Calendar/CalendarPage';
import { useApp } from '../context/AppContext';
import { usePageTitle } from '../hooks/usePageTitle';

export default function KalenderPage() {
    const { t } = useTranslation();
    const { employees, currentUser } = useApp();
    usePageTitle(t('calendar.title'));
    if (!currentUser?.organization_id) return <div className="page"><LoadingRows label={t('common.loading')} /></div>;
    return <CalendarPage me={currentUser} employees={employees} />;
}
