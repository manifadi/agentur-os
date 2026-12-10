import { useEffect, useState } from 'react';

/** Tick, standardmäßig sekündlich — nur solange `active`, damit nichts unnötig neu rendert. */
export function useNow(active: boolean, every = 1000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        setNow(Date.now());
        if (!active) return;
        const id = setInterval(() => setNow(Date.now()), every);
        return () => clearInterval(id);
    }, [active, every]);
    return now;
}
