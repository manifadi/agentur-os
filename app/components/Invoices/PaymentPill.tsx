import React from 'react';
import { useTranslation } from 'react-i18next';
import { PaymentState, Receivable } from '../../utils/receivables';

const BADGE: Record<PaymentState, string> = {
    draft: 'badge-warning', unsent: 'badge-info', open: 'badge-default', partial: 'badge-info',
    overdue: 'badge-danger', paid: 'badge-success', canceled: 'badge-default', reversal: 'badge-default',
};

/** Zahlungsstand einer Rechnung. Überfällige nennen gleich die Tage. */
export default function PaymentPill({ value }: { value: Receivable }) {
    const { t } = useTranslation();
    return <span className={`badge ${BADGE[value.state]}`}>{value.state === 'overdue' ? t('receivables.late', { count: value.daysLate }) : t(`receivables.state.${value.state}`)}</span>;
}
