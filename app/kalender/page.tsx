'use client';
import ScreenSkeleton from '../components/UI/ScreenSkeleton';
import React from 'react';
import { useTranslation } from 'react-i18next';
import CalendarPage from '../components/Calendar/CalendarPage';
import { useApp } from '../context/AppContext';
import { usePageTitle } from '../hooks/usePageTitle';

export default function KalenderPage() {
    const { t } = useTranslation();
    const { employees, currentUser } = useApp();
    usePageTitle(t('calendar.title'));
    if (!currentUser?.organization_id) return <ScreenSkeleton/>;
    return <CalendarPage me={currentUser} employees={employees} />;
}
