'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';

export default function Connectivity() {
    const { t } = useTranslation();
    const [offline, setOffline] = useState(false);
    useEffect(() => {
        const update = () => setOffline(!navigator.onLine);
        update();
        window.addEventListener('offline', update);
        window.addEventListener('online', update);
        if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.register('/vela-worker.js', { updateViaCache: 'none' })
                .catch(error => console.warn('[Vela] Service worker', error));
        }
        return () => {
            window.removeEventListener('offline', update);
            window.removeEventListener('online', update);
        };
    }, []);
    if (!offline) return null;
    return (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-2 max-w-[90vw] w-max rounded-md shadow-lg bg-surface border border-default px-4 py-3 text-[13px] text-text-primary pointer-events-none">
            <WifiOff size={16} className="shrink-0" />{t('workflows.offline')}
        </div>
    );
}
