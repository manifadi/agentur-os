'use client';

import React from 'react';
import { useApp } from '../context/AppContext';
import LoginScreen from '../components/LoginScreen';
import AdminSidebar from '../components/SuperAdmin/AdminSidebar';
import { SuperAdminProvider, useSuperAdmin } from '../components/SuperAdmin/SuperAdminContext';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const { session, currentUser, handleLogout, loading } = useApp();

    if (!session) return <LoginScreen />;

    // Voll-Loader NUR beim Kaltstart (noch kein currentUser). Ein späterer
    // Hintergrund-Refresh (z.B. Token-Refresh beim Tab-Wechsel) setzt evtl. erneut
    // loading=true, soll das Panel aber NICHT mehr ausblenden — Frontend bleibt stehen.
    if (loading && !currentUser) {
        return (
            <div className="flex h-screen items-center justify-center text-[13px]"
                style={{ color: 'var(--text-muted)', background: 'var(--bg-app)' }}>
                Lädt …
            </div>
        );
    }

    if (!currentUser?.is_super_admin) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--bg-app)' }}>
                <div className="card w-full max-w-[440px] p-8">
                    <h1 className="ds-display">Kein Zugriff</h1>
                    <p className="ds-callout mt-2">Dieser Bereich ist nur für die Systemverwaltung.</p>
                    <a href="/dashboard" className="btn-dark mt-7">Zurück zur App</a>
                </div>
            </div>
        );
    }

    return (
        <SuperAdminProvider enabled={true}>
            <AdminShell onLogout={handleLogout} userEmail={session?.user?.email}>
                {children}
            </AdminShell>
        </SuperAdminProvider>
    );
}

function AdminShell({ onLogout, userEmail, children }: {
    onLogout: () => void;
    userEmail?: string;
    children: React.ReactNode;
}) {
    const { requests, feedback } = useSuperAdmin();
    const newFeedback = feedback.filter(f => f.status === 'new').length;

    return (
        <div className="flex min-h-screen w-full" style={{ background: 'var(--bg-app)' }}>
            <AdminSidebar
                pendingRequests={requests.length}
                newFeedback={newFeedback}
                onLogout={onLogout}
                userEmail={userEmail}
            />
            <main className="flex-1 pl-[232px] min-w-0">
                <div className="page">{children}</div>
            </main>
        </div>
    );
}
