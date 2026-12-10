import { useEffect, useState } from 'react';

/** Sekündlicher Tick — nur solange `active`, damit nichts unnötig neu rendert. */
export function useNow(active: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        setNow(Date.now());
        if (!active) return;
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, [active]);
    return now;
}
