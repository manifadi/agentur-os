'use client';

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../supabaseClient';
import { ProjectTimer } from '../../types';
import { bookableHours, timerSeconds } from '../../utils/projectTimer';
import ConfirmModal from '../Modals/ConfirmModal';
import TimeEntryModal from '../Modals/TimeEntryModal';

// Macht aus dem laufenden Projekt-Timer einen Zeiteintrag. Schließen ohne
// Speichern lässt den Timer unberührt, es geht also nie Zeit verloren.
export default function TimerBookingModal({ isOpen, timer, onClose, onDone, defaultDate }: {
    isOpen: boolean;
    timer: ProjectTimer;
    defaultDate?: Date;
    onClose: () => void;
    onDone: () => void;
}) {
    const { t } = useTranslation();
    const { projects, currentUser } = useApp();
    const [confirmDiscard, setConfirmDiscard] = useState(false);

    // Beim Öffnen einfrieren: sonst setzt jedes Live-Update das Formular zurück.
    const snapshot = useMemo(
        () => ({ project: projects.find(p => p.id === timer.project_id), hours: bookableHours(timerSeconds(timer)) }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [isOpen, timer.id],
    );

    const endTimer = async () => {
        const { error } = await supabase.from('project_timers').delete().eq('id', timer.id);
        if (error) { toast.error(t('timer.deleteError')); return; }
        onDone();
    };

    if (!currentUser) return null;
    return (
        <>
            <TimeEntryModal
                isOpen={isOpen}
                onClose={onClose}
                currentUser={currentUser}
                projects={projects}
                preselectedProject={snapshot.project}
                defaultDate={defaultDate}
                prefillHours={snapshot.hours}
                onEntryCreated={endTimer}
                secondaryAction={{ label: t('timer.discard'), onClick: () => setConfirmDiscard(true) }}
            />
            <ConfirmModal
                isOpen={confirmDiscard}
                title={t('timer.discardTitle')}
                message={t('timer.discardText')}
                confirmText={t('timer.discard')}
                cancelText={t('common.cancel')}
                onCancel={() => setConfirmDiscard(false)}
                onConfirm={() => { setConfirmDiscard(false); endTimer(); }}
            />
        </>
    );
}
