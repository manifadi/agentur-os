'use client';

import React, { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import ClientDetail from '../../components/Clients/ClientDetail';
import { useApp } from '../../context/AppContext';

export default function ClientPage({ params }: { params: { id: string } }) {
    const { t } = useTranslation();
    const { clients, currentUser, loading } = useApp();
    const client = clients.find(c => c.id === params.id);

    useEffect(() => {
        if (!client) return;
        try { localStorage.setItem('clients:last', client.id); } catch { /* nur Komfort */ }
    }, [client]);

    if (!client || !currentUser) {
        return <div className="card p-9 text-[13px] text-text-muted">{t(loading || !currentUser ? 'common.loading' : 'clients.notFound')}</div>;
    }
    return <Suspense fallback={null}><ClientDetail key={client.id} client={client} me={currentUser} /></Suspense>;
}
