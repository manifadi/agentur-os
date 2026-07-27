// Konsistente Projekt-Farbe (Hash auf die ID) — genutzt in Ressourcenplan UND
// Zeiterfassung, damit dasselbe Projekt überall dieselbe Bubble-Farbe hat.
const PALETTE = [
    'bg-blue-500', 'bg-violet-500', 'bg-emerald-500', 'bg-orange-500',
    'bg-rose-500', 'bg-amber-400', 'bg-teal-500', 'bg-fuchsia-500',
];

export function projectColor(id: string): string {
    const h = id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return PALETTE[h % PALETTE.length];
}
