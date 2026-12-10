import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import ClientLogo from '../UI/ClientLogo';

export default function ClientPicker({ title, onPick, onClose }: { title: string; onPick: (clientId: string) => void; onClose: () => void }) {
    const { t } = useTranslation();
    const { clients } = useApp();
    const [query, setQuery] = useState('');
    const list = clients.filter(c => c.name.toLowerCase().includes(query.trim().toLowerCase()));

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] px-4 bg-black/40" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label={title} className="card w-full max-w-md p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                        <h2 className="ds-title">{title}</h2>
                        <p className="text-[13px] text-text-muted mt-0.5">{t('dashboard.whichClient')}</p>
                    </div>
                    <button onClick={onClose} className="side-icon-btn" title={t('common.close')} aria-label={t('common.close')}><X size={16} /></button>
                </div>
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('dashboard.searchClient')} aria-label={t('dashboard.searchClient')} className="input-field mb-3" />
                <div className="max-h-[44vh] overflow-y-auto">
                    {list.length === 0 && <p className="py-4 text-[13px] text-text-muted">{t('dashboard.noClient')}</p>}
                    {list.map(c => (
                        <button key={c.id} onClick={() => onPick(c.id)} className="w-full flex items-center gap-3 p-2.5 rounded-xl text-left hover:bg-hover transition-colors">
                            <ClientLogo src={c.logo_url} name={c.name} size={32} rounded="rounded-lg" />
                            <span className="truncate text-[14px] text-text-primary">{c.name}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
