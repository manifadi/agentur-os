import { MouseEvent } from 'react';

/**
 * Klick-Handler für Elemente, die als echtes <a href> gerendert werden, aber
 * per Client-Routing (SPA) navigieren sollen.
 *
 * Modifizierte Klicks (Cmd/Ctrl/Shift/Alt oder Mittelklick) werden NICHT
 * abgefangen → der Browser öffnet die href nativ in einem neuen Tab/Fenster.
 * So lassen sich Projekte, Kunden etc. nebeneinander offen halten.
 *
 * Normaler Linksklick → preventDefault + die übergebene SPA-Navigation
 * (router.push / onSelectProject / …). Dadurch bleibt jegliche Sonderlogik
 * (Membership-Gate, Highlight-Parameter, Modal schließen) erhalten.
 */
export function spaLinkClick(
    e: MouseEvent,
    navigate: () => void,
    opts?: { stopPropagation?: boolean }
) {
    if (opts?.stopPropagation) e.stopPropagation();
    // Modifizierte / Mittelklicks dem Browser überlassen (neuer Tab/Fenster).
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate();
}
