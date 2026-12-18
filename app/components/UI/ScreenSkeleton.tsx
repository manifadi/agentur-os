'use client';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Skeleton, CardSkeleton, SettingsFormSkeleton, DashboardSkeleton, LoadingRows } from './Skeleton';

const repeat = (count: number, render: (index: number) => React.ReactNode) => Array.from({length: count}, (_, i) => render(i));

function Grid({ calendar }: { calendar: boolean }) {
    return <div className="card overflow-hidden" style={{height: calendar ? '65dvh' : 'auto'}}>
        {repeat(calendar ? 10 : 6, row => <div key={row} className="flex border-b border-default">
            <div className={calendar ? 'w-14 p-3' : 'w-1/4 p-4'}><Skeleton className="w-full h-3"/></div>
            {repeat(5, i => <div key={i} className={`border-l border-default flex-1 p-2 ${row ? 'h-20' : 'h-12'} ${i ? (calendar ? 'hidden md:block' : 'hidden sm:block') : ''}`}>
                {row === 0 ? <Skeleton className="w-1/2 mx-auto h-3 mt-2"/> :
                    (!calendar || (i + row) % 3 === 1) && <Skeleton className="h-full"/>}
            </div>)}
        </div>)}
    </div>;
}

export default function ScreenSkeleton({ body = false }: {body?: boolean}) {
    const { t } = useTranslation();
    const screen = usePathname()?.split('/')[1] || 'dashboard';
    const rows = <LoadingRows label={t('common.loading')}/>;
    const cards = <div className="grid gap-4 md:grid-cols-3">{repeat(3, i => <CardSkeleton key={i} lines={2}/>)}</div>;
    const tabs = <div className="flex gap-3 overflow-hidden">{repeat(6, i => <Skeleton className="h-8 w-24 shrink-0" key={i}/>)}</div>;
    if (screen === 'dashboard') return <DashboardSkeleton/>;
    function content() {
        switch (screen) {
            case 'kalender': return <Grid calendar/>;
            case 'ressourcen': return <Grid calendar={false}/>;
            case 'zeiterfassung': return <><div className="card flex gap-2 p-3">{repeat(7, i => <Skeleton key={i} className="h-16 flex-1"/>)}</div><CardSkeleton lines={1}/>{rows}</>;
            case 'reporting': return <div className="grid xl:grid-cols-[1fr_380px] gap-6"><div className="space-y-5">{cards}{rows}</div><CardSkeleton lines={10}/></div>;
            case 'projekte': return <>{cards}<div className="grid md:grid-cols-2 gap-6"><CardSkeleton lines={8}/><CardSkeleton lines={5}/></div></>;
            case 'einstellungen': return <div className="grid md:grid-cols-[220px_1fr] gap-6"><CardSkeleton lines={8}/><SettingsFormSkeleton/></div>;
            case 'aufgaben': return <div className="grid sm:grid-cols-3 gap-4">{repeat(3, i => <div className="space-y-3" key={i}><Skeleton className="h-5 w-28"/>{repeat(3-i, j => <CardSkeleton lines={2} key={j}/>)}</div>)}</div>;
            case 'clients': return <div className="grid md:grid-cols-[320px_1fr] gap-5">{rows}<CardSkeleton lines={8}/></div>;
            case 'abwesenheiten': return <>{cards}{rows}</>;
            case 'rechnungen': return <>{cards}{rows}</>;
            default: return rows;
        }
    }
    return <div className={body ? 'space-y-5' : 'page space-y-6'} role="status" aria-label={t('common.loading')}>
        {!body && <>
            {screen === 'projekte' && <Skeleton className="h-4 w-56"/>}
            <div className="flex items-center justify-between gap-5"><Skeleton className="w-48 h-8"/><Skeleton className="w-32 h-9"/></div>
            {tabs}
        </>}
        {content()}
    </div>;
}
