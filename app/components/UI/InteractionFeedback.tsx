'use client';

import { useEffect } from 'react';

/** Delegation covers dynamically opened panels and portals as well. */
export default function InteractionFeedback() {
    useEffect(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        const fine = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
        let active: HTMLElement | null = null;
        let frame = 0;
        function reset() {
            cancelAnimationFrame(frame);
            active?.style.removeProperty('--vela-x');
            active?.style.removeProperty('--vela-y');
            active = null;
        }
        function move(e: PointerEvent) {
            if (e.pointerType !== 'mouse' || reduced.matches || !fine.matches || e.buttons) return reset();
            const button = e.target instanceof Element
                ? e.target.closest<HTMLElement>('button:is(.btn-dark,.btn-primary):enabled:not([aria-disabled="true"])')
                : null;
            if (active !== button) reset();
            if (!button) return;
            active = button;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const r = button.getBoundingClientRect();
                const offset = (v: number) => Math.max(-2, Math.min(2, v * .06)) + 'px';
                button.style.setProperty('--vela-x', offset(e.clientX - r.left - r.width / 2));
                button.style.setProperty('--vela-y', offset(e.clientY - r.top - r.height / 2));
            });
        }
        function leave(e: PointerEvent) {
            if (active && (!(e.relatedTarget instanceof Node) || !active.contains(e.relatedTarget))) reset();
        }
        function click(e: MouseEvent) {
            if (!e.isTrusted || reduced.matches || !('pointerType' in e) || e.pointerType !== 'touch') return;
            if (e.target instanceof Element && e.target.closest('button:is(.btn-dark,.btn-primary,[role="checkbox"]):enabled:not([aria-disabled="true"])')) {
                navigator.vibrate?.(8);
            }
        }
        document.addEventListener('pointermove', move, { passive: true });
        document.addEventListener('pointerout', leave);
        document.addEventListener('click', click, true);
        window.addEventListener('blur', reset);
        reduced.addEventListener('change', reset);
        return () => {
            reset();
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerout', leave);
            document.removeEventListener('click', click, true);
            window.removeEventListener('blur', reset);
            reduced.removeEventListener('change', reset);
        };
    }, []);
    return null;
}
