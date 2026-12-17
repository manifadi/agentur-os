import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, isoLocal, mondayOf } from '../../utils/date';
import { Task } from '../../utils/tasks';
import PeriodNavigator from '../UI/PeriodNavigator';

export default function TaskWeek({ tasks, render }: { tasks: Task[]; render: (task: Task) => React.ReactNode }) {
    const { t, i18n } = useTranslation();
    const [start, setStart] = useState(() => mondayOf(new Date()));
    const today = isoLocal(new Date());
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const format = (day: Date) => day.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
    const buckets = new Map<string, Task[]>();
    for (const task of tasks) {
        const key = task.deadline?.slice(0, 10) || '';
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(task);
    }
    const unscheduled = buckets.get('') ?? [];
    return (
        <div className="card p-4 md:p-7">
            <div className="flex items-center flex-wrap justify-between gap-3 mb-4">
                <h2 className="ds-title">{t('workflows.week')}</h2>
                <PeriodNavigator onPrev={() => setStart(addDays(start, -7))} onNext={() => setStart(addDays(start, 7))}
                    centerLabel={format(start) + ' – ' + format(days[6]) + ' ' + days[6].getFullYear()}
                    hoverLabel={t('workflows.thisWeek')} onCenterClick={() => setStart(mondayOf(new Date()))} />
            </div>
            {days.map(day => {
                const key = isoLocal(day);
                const items = buckets.get(key) ?? [];
                return (
                    <section key={key} className="border-t border-default py-3">
                        <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                            <time dateTime={key} aria-current={key === today ? 'date' : undefined}
                                className={key === today ? 'badge badge-info' : 'text-text-secondary'}>
                                {day.toLocaleDateString(i18n.language, { weekday: 'long', month: 'short', day: 'numeric' })}
                            </time>
                            <span className="font-normal text-text-muted">{items.length}</span>
                        </h3>
                        {!!items.length && <ul>{items.map(render)}</ul>}
                    </section>
                );
            })}
            {!!unscheduled.length && <details className="border-t border-default pt-4">
                <summary className="cursor-pointer text-[13px] font-semibold">{t('workflows.noDate')} · {unscheduled.length}</summary>
                <ul>{unscheduled.map(render)}</ul>
            </details>}
        </div>
    );
}
