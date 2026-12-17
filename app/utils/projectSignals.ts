import type { ProjectFigures } from '../hooks/useProjectFigures';

export const signals = ['late', 'nearBudget', 'overBudget', 'unbilled'] as const;
export type Signal = typeof signals[number];

export function projectSignals(deadline: string | null | undefined, closed: boolean, today: string, f?: ProjectFigures): Signal[] {
    const result: Signal[] = [];
    if (!closed && deadline && deadline.slice(0, 10) < today) result.push('late');
    if (f && f.budget > 0) {
        if (f.used > f.budget) result.push('overBudget');
        else if (f.used >= f.budget * .9) result.push('nearBudget');
    }
    if (f?.toBill != null && f.toBill > 0) result.push('unbilled');
    return result;
}
