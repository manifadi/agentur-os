import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Open the regular creation form without persisting a draft or replaying it on refresh. */
export function useCreateShortcut(open: () => void) {
    const params = useSearchParams();
    const path = usePathname();
    const router = useRouter();
    const callback = useRef(open);
    callback.current = open;
    useEffect(() => {
        if (params.get('action') !== 'create') return;
        callback.current();
        const rest = new URLSearchParams(params.toString());
        rest.delete('action');
        router.replace(path + (rest.size ? '?' + rest.toString() : ''), { scroll: false });
    }, [params, path, router]);
}
