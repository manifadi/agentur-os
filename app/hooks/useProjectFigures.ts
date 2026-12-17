import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import i18n from '../i18n/config';
import { Project } from '../types';
import { fetchAll } from '../utils/fetchAll';
import { BillingInvoice, CostEntry, entryCost, laborBudget, openNet } from '../utils/projectFinance';

export interface ProjectFigures {
    budget: number;             // Eigenleistung laut Kalkulation, netto
    used: number;               // davon verbraucht, in Euro
    usedPct: number | null;     // null = kein Budget hinterlegt
    toBill: number | null;      // null = nicht beauftragt, also nichts abrechenbar
}

/** Budgetverbrauch und offener Betrag je Projekt. null = lädt noch oder nicht verfügbar. */
export function useProjectFigures(projects: Project[], orgId: string | undefined, enabled: boolean) {
    const [failure, setFailure] = useState<string>();
    const [raw, setRaw] = useState<{ orgId: string; cost: Map<string, number>; invoices: Map<string, BillingInvoice[]> } | null>(null);

    useEffect(() => {
        setFailure(undefined);
        setRaw(null);
        if (!enabled || !orgId) return;
        let stale = false;
        Promise.all([
            fetchAll<CostEntry & { project_id: string }>('time_entries', 'id, project_id, hours, employees(hourly_rate), agency_positions(hourly_rate)', 'organization_id', orgId),
            fetchAll<BillingInvoice & { project_id: string }>('project_invoices', 'id, project_id, status, cancels_invoice_id, total_net', 'organization_id', orgId),
        ]).then(([entries, list]) => {
            if (stale) return;
            const cost = new Map<string, number>();
            entries.forEach(e => cost.set(e.project_id, (cost.get(e.project_id) ?? 0) + entryCost(e)));
            const invoices = new Map<string, BillingInvoice[]>();
            list.forEach(i => invoices.set(i.project_id, [...(invoices.get(i.project_id) ?? []), i]));
            setRaw({ orgId, cost, invoices });
        }).catch(e => {
            console.error('[Projektzahlen]', e.message);
            if (!stale) setFailure(orgId);
            if (!stale) toast.error(i18n.t('projects.figuresError'), { id: 'project-figures' });
        });
        return () => { stale = true; };
    }, [enabled, orgId]);

    const figures = useMemo(() => {
        if (!enabled || !raw || raw.orgId !== orgId) return null;
        return new Map<string, ProjectFigures>(projects.map(p => {
            const positions = p.positions ?? [];
            const budget = laborBudget(positions);
            const used = raw.cost.get(p.id) ?? 0;
            return [p.id, {
                budget, used,
                usedPct: budget > 0 ? Math.round((used / budget) * 100) : null,
                toBill: p.is_commissioned ? openNet(positions, raw.invoices.get(p.id) ?? []) : null,
            }];
        }));
    }, [raw, projects, orgId, enabled]);
    return { figures, failed: !!orgId && failure === orgId };
}
