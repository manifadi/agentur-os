import { useCallback, useEffect, useRef, useState } from 'react';
import { InvoicePayment, InvoiceReminder } from '../types';
import { fetchAll } from '../utils/fetchAll';

/**
 * Alle Zahlungen und Mahnungen der Agentur.
 * `ready` bleibt false, solange sie nicht geladen sind oder invoice_payments_migration fehlt.
 * Dann darf nichts als überfällig gelten.
 */
export function useInvoiceFollowups(organizationId?: string | null) {
    const [payments, setPayments] = useState<InvoicePayment[]>([]);
    const [reminders, setReminders] = useState<InvoiceReminder[]>([]);
    const request = useRef({ id: 0 });
    const [status, setStatus] = useState<{ org: string; ok: boolean }>();
    const ready = !!organizationId && status?.org === organizationId && status.ok;
    const failed = !!organizationId && status?.org === organizationId && !status.ok;

    const refresh = useCallback(async () => {
        if (!organizationId) return;
        const id = ++request.current.id;
        setStatus(undefined);
        try {
            const [p, r] = await Promise.all([
                fetchAll<InvoicePayment>('invoice_payments', '*', 'organization_id', organizationId),
                fetchAll<InvoiceReminder>('invoice_reminders', '*', 'organization_id', organizationId),
            ]);
            if (id !== request.current.id) return;
            setPayments(p);
            setReminders(r);
            setStatus({ org: organizationId, ok: true });
        } catch (e: any) {
            console.error('[Zahlungen]', e.message);
            if (id === request.current.id) setStatus({ org: organizationId, ok: false });
        }
    }, [organizationId]);

    useEffect(() => {
        const sequence = request.current;
        refresh();
        return () => { sequence.id++; };
    }, [refresh]);

    return { payments: ready ? payments : [], reminders: ready ? reminders : [], ready, failed, refresh };
}
