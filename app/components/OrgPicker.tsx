import React, { useState } from 'react';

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
    const [picking, setPicking] = useState<string | null>(null);

    const handlePick = (orgId: string) => {
        if (picking) return;
        setPicking(orgId);
        onPick(orgId);
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-subtle font-sans p-4">
            <div className="bg-surface p-8 rounded-2xl shadow-xl w-full max-w-sm border border-default">
                <div className="flex flex-col items-center gap-2 mb-7">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vela-logo.svg" alt="Vela" className="w-11 h-11 dark:invert" />
                    <span className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Vela</span>
                </div>

                <h1 className="text-lg font-bold text-center mb-1 text-text-primary">Agentur wählen</h1>
                <p className="text-center text-text-secondary text-sm mb-6">
                    Du bist Mitglied in mehreren Agenturen. Womit möchtest du starten?
                </p>

                <div className="space-y-2">
                    {organizations.map(org => (
                        <button
                            key={org.organization_id}
                            type="button"
                            onClick={() => handlePick(org.organization_id)}
                            disabled={picking !== null}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition text-left disabled:opacity-50"
                            style={{ borderColor: 'var(--border-default)', background: 'var(--bg-subtle)' }}
                            onMouseEnter={e => { if (!picking) (e.currentTarget as HTMLElement).style.background = 'var(--bg-hover)'; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'var(--bg-subtle)'; }}
                        >
                            <div
                                className="w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden shrink-0"
                                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
                            >
                                {org.logo_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={org.logo_url} alt="" className="w-full h-full object-contain p-1.5" />
                                ) : (
                                    <span className="text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
                                        {(org.name || '?').slice(0, 1).toUpperCase()}
                                    </span>
                                )}
                            </div>
                            <span className="text-sm font-semibold text-text-primary flex-1 truncate">{org.name}</span>
                            {picking === org.organization_id && (
                                <div className="w-4 h-4 border-2 border-accent/30 border-t-accent rounded-full animate-spin shrink-0" />
                            )}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
