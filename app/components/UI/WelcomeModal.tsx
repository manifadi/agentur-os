'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Clock, Layers } from 'lucide-react';
import Dialog from './Dialog';

const POINTS = [['projects', Layers], ['tasks', CheckSquare], ['time', Clock]] as const;

/** Begrüßung beim ersten Login. */
export default function WelcomeModal({ userName, onDismiss }: { userName: string; onDismiss: () => void }) {
    const { t } = useTranslation();
    return (
        <Dialog title={t('welcome.title', { name: userName.split(' ')[0] })} onClose={onDismiss} onSubmit={onDismiss} footer={<button type="submit" autoFocus className="btn-dark">{t('welcome.start')}</button>}>
            <ul className="space-y-5">
                {POINTS.map(([key, Icon]) => (
                    <li key={key} className="flex gap-4">
                        <span className="w-9 h-9 shrink-0 rounded-sm bg-subtle flex items-center justify-center text-text-secondary"><Icon size={17} /></span>
                        <span>
                            <span className="block text-[14px] font-semibold text-text-primary">{t(`welcome.${key}.title`)}</span>
                            <span className="block text-[13px] text-text-muted">{t(`welcome.${key}.text`)}</span>
                        </span>
                    </li>
                ))}
            </ul>
        </Dialog>
    );
}
