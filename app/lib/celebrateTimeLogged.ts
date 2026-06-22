/**
 * celebrateTimeLogged — kurze, ruhige Bestätigung nach erfolgreicher Zeiterfassung.
 *
 * Apple-like Delight, KEINE Gamification: ein gezeichneter Haken + dezenter Haptik-Tick.
 * Bewusst non-intrusive (pointer-events: none, auto-dismiss ~1,4s) und nutzt ausschließlich
 * die Design-Tokens / Klassen aus globals.css (.time-celebrate-*).
 *
 * Reines DOM (kein React-Root, keine neue Dependency), damit es aus jedem der vier
 * Erfassungs-Wege heraus identisch funktioniert und unabhängig vom Modal-Lifecycle lebt.
 */

const OVERLAY_ID = 'time-celebrate-overlay';
const LIFETIME_MS = 1600;

function formatHours(hours: number): string {
    // 1.5 -> "1,5", 2 -> "2", 0.25 -> "0,25" (de-DE)
    const formatted = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(hours);
    return `${formatted} h erfasst`;
}

export function celebrateTimeLogged(hours: number): void {
    // SSR-Guard
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    // Falls noch eine alte Animation läuft (schnelles Mehrfach-Erfassen): zuerst entfernen.
    document.getElementById(OVERLAY_ID)?.remove();

    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'time-celebrate-overlay';
    overlay.setAttribute('aria-hidden', 'true');

    overlay.innerHTML = `
        <div class="time-celebrate-card">
            <span class="time-celebrate-ring"></span>
            <svg class="time-celebrate-check" viewBox="0 0 52 52" aria-hidden="true">
                <circle class="tc-circle" cx="26" cy="26" r="24" fill="none" />
                <path class="tc-path" fill="none" d="M14.1 27.2 l7.1 7.2 l16.7 -16.8" />
            </svg>
            <div class="time-celebrate-label">${formatHours(hours)}</div>
        </div>
    `;

    document.body.appendChild(overlay);

    // Dezenter Haptik-Tick (mobil / unterstützende Geräte) — respektiert reduced-motion.
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReducedMotion) {
        try {
            navigator.vibrate?.(12);
        } catch {
            /* Vibration nicht verfügbar — egal */
        }
    }

    window.setTimeout(() => {
        overlay.remove();
    }, LIFETIME_MS);
}
