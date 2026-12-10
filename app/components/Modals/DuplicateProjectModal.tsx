import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Client } from '../../types';
import ClientLogo from '../UI/ClientLogo';
import Dialog from '../UI/Dialog';
import SearchableSelect from '../UI/SearchableSelect';

interface DuplicateProjectModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (targetClientId: string) => void | Promise<void>;
    clients: Client[];
    currentClientId?: string;
}

export default function DuplicateProjectModal({ isOpen, onClose, onConfirm, clients, currentClientId }: DuplicateProjectModalProps) {
    const { t } = useTranslation();
    const [clientId, setClientId] = useState(currentClientId || '');
    const [busy, setBusy] = useState(false);
    useEffect(() => { if (isOpen) setClientId(currentClientId || ''); }, [isOpen, currentClientId]);
    if (!isOpen) return null;

    const submit = async () => {
        if (!clientId || busy) return;
        setBusy(true);
        await onConfirm(clientId);
        setBusy(false);
    };

    return (
        <Dialog
            title={t('project.duplicate')} onClose={onClose} onSubmit={submit} dismissable={!busy} className="min-h-[280px]"
            footer={<>
                <button type="button" onClick={onClose} disabled={busy} className="btn-ghost px-4">{t('common.cancel')}</button>
                <button type="submit" disabled={!clientId || busy} className="btn-dark disabled:opacity-40">{t('project.duplicate')}</button>
            </>}
        >
            <span className="block mb-2 text-[12px] font-medium text-text-muted">{t('projects.client')}</span>
            <SearchableSelect
                value={clientId} onChange={setClientId} placeholder={t('project.chooseClient')}
                options={[...clients].sort((a, b) => a.name.localeCompare(b.name)).map(c => ({ value: c.id, label: c.name, searchText: c.name.toLowerCase(), leading: <ClientLogo src={c.logo_url} name={c.name} size={22} /> }))}
            />
            <p className="mt-3 text-[12px] text-text-muted">{t('project.duplicateHint')}</p>
        </Dialog>
    );
}
