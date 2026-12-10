'use client';

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { reportError } from './utils/reportError';

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    const { t } = useTranslation();

    useEffect(() => {
        reportError(error, { source: 'route-error-boundary', digest: error.digest });
    }, [error]);

    return (
        <div className="min-h-screen flex items-center justify-center p-6">
            <div className="card w-full max-w-[440px] p-8">
                <h2 className="ds-display">{t('crash.title')}</h2>
                <p className="ds-callout mt-2">{t('crash.text')}</p>
                {process.env.NODE_ENV === 'development' && <p className="mt-5 p-3 max-h-40 overflow-auto rounded-sm bg-subtle text-[12px] text-text-muted break-all">{error.message}</p>}
                <div className="flex gap-2 mt-7">
                    <button type="button" onClick={() => reset()} className="btn-dark">{t('crash.retry')}</button>
                    <button type="button" onClick={() => { window.location.href = '/dashboard'; }} className="btn-ghost px-4">{t('crash.home')}</button>
                </div>
            </div>
        </div>
    );
}
