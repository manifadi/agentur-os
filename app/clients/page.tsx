'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { usePageTitle } from '../hooks/usePageTitle';

/** Auf breiten Schirmen gleich den zuletzt geöffneten Kunden zeigen. */
export default function ClientsPage() {
    const { t } = useTranslation();
    const router = useRouter();
    const { clients } = useApp();
    usePageTitle(t('clients.title'));

    useEffect(() => {
        if (!clients.length || !window.matchMedia('(min-width: 1024px)').matches) return;
        let last: string | null = null;
        try { last = localStorage.getItem('clients:last'); } catch { /* nur Komfort */ }
        router.replace(`/clients/${(clients.find(c => c.id === last) ?? clients[0]).id}`);
    }, [clients, router]);

    return null;
}
