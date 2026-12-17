'use client';

import { useEffect, useRef } from 'react';

// Delegation also covers portals, menus and dynamically loaded views.
export default function InteractionFeedback() {
    const tip = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const bubble = tip.current!;
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const fine = matchMedia('(any-hover: hover) and (any-pointer: fine)');
        const target = (e: Event) => e.target instanceof Element
            ? e.target.closest<HTMLElement>('button,a[href],[role="button"]') : null;
        let active: HTMLElement | null = null;
        let owner: HTMLElement | null = null;
        let title: string | null = null;
        let frame = 0;
        let delay = 0;

        function hide() {
            clearTimeout(delay);
            bubble.hidden = true;
            if (owner && title && !owner.hasAttribute('title')) {
                owner.title = title;
                if (owner.dataset.velaLabel === title) {
                    if (owner.getAttribute('aria-label') === title) owner.removeAttribute('aria-label');
                    delete owner.dataset.velaLabel;
                }
            }
            owner = null;
            title = null;
        }
        function show(node: HTMLElement | null, keyboard = false) {
            if (node === owner) return;
            hide();
            if (!node || node.dataset.tooltip === 'off') return;
            const label = node.getAttribute('title') || node.getAttribute('aria-label');
            if (!label || node.innerText.trim() || !node.querySelector('svg,img,[aria-hidden],span')) return;
            owner = node;
            title = node.getAttribute('title');
            if (title) {
                if (!node.hasAttribute('aria-label')) {
                    node.dataset.velaLabel = title;
                    node.setAttribute('aria-label', title);
                }
                node.removeAttribute('title');
            }
            delay = window.setTimeout(() => {
                if (!node.isConnected || !node.getClientRects().length) return hide();
                const r = node.getBoundingClientRect();
                bubble.textContent = label;
                bubble.hidden = false;
                const w = bubble.offsetWidth, h = bubble.offsetHeight;
                const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + (r.width - w) / 2));
                const y = r.top >= h + 14 ? r.top - h - 8 : r.bottom + 8;
                bubble.style.left = x + 'px';
                bubble.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
            }, keyboard ? 0 : 350);
        }
        function reset() {
            cancelAnimationFrame(frame);
            active?.style.removeProperty('--vela-x');
            active?.style.removeProperty('--vela-y');
            active = null;
        }
        function clear() { hide(); reset(); }
        function enter(e: PointerEvent) {
            if (e.pointerType === 'mouse') show(target(e));
        }
        function focus(e: FocusEvent) {
            const node = target(e);
            if (node?.matches(':focus-visible')) show(node, true);
        }
        function move(e: PointerEvent) {
            if (e.pointerType !== 'mouse' || reduced.matches || !fine.matches || e.buttons) return reset();
            const node = target(e);
            if (node !== active) reset();
            if (!node || !node.matches('button:enabled,a.side-item') ||
                node.matches('[aria-disabled=true],[draggable=true],[data-magnetic=off],[role=switch],[role=checkbox],.btn-danger,.text-danger-text')) return;
            active = node;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const r = node.getBoundingClientRect();
                if (r.width > 320 || r.height > 64 || !r.width || !r.height) return reset();
                const offset = (v: number) => Math.max(-2, Math.min(2, v * .09)) + 'px';
                node.style.setProperty('--vela-x', offset(e.clientX - r.left - r.width / 2));
                node.style.setProperty('--vela-y', offset(e.clientY - r.top - r.height / 2));
            });
        }
        function leave(e: PointerEvent) {
            const next = e.relatedTarget instanceof Node ? e.relatedTarget : null;
            if (!active?.contains(next)) reset();
            if (!owner?.contains(next)) hide();
        }
        function escape(e: KeyboardEvent) { if (e.key === 'Escape') hide(); }
        function click(e: MouseEvent) {
            clear();
            if (!e.isTrusted || reduced.matches || !('pointerType' in e) || e.pointerType !== 'touch') return;
            if (target(e)?.matches('button:is(.btn-dark,.btn-primary,.clock-action,[role="checkbox"]):enabled:not([aria-disabled="true"])')) {
                navigator.vibrate?.(8);
            }
        }
        const events = new AbortController();
        const signal = events.signal;
        document.addEventListener('pointerover', enter, { signal });
        document.addEventListener('pointermove', move, { passive: true, signal });
        document.addEventListener('pointerout', leave, { signal });
        document.addEventListener('focusin', focus, { signal });
        document.addEventListener('focusout', hide, { signal });
        document.addEventListener('keydown', escape, { signal });
        document.addEventListener('click', click, { capture: true, signal });
        window.addEventListener('scroll', clear, { capture: true, passive: true, signal });
        window.addEventListener('resize', clear, { signal });
        window.addEventListener('blur', clear, { signal });
        reduced.addEventListener('change', clear, { signal });
        return () => { clear(); events.abort(); };
    }, []);
    return <div ref={tip} role="tooltip" hidden className="vela-tooltip" />;
}
