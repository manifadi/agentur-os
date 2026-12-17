/** Classify links locally without loading third-party documents. */
export function provider(address: string): string | undefined {
    try {
        const { protocol, hostname, pathname } = new URL(address);
        if (protocol !== 'https:') return;
        const host = hostname.toLowerCase();
        if (host === 'figma.com' || host.endsWith('.figma.com')) return pathname.startsWith('/board/') ? 'FigJam' : 'Figma';
        if (['teams.microsoft.com', 'teams.live.com', 'teams.cloud.microsoft'].includes(host)) return 'Microsoft Teams';
        if (host === 'drive.google.com') return 'Google Drive';
        if (host === 'meet.google.com') return 'Google Meet';
        if (host === 'sheets.google.com' || (host === 'docs.google.com' && pathname.startsWith('/spreadsheets/'))) return 'Google Sheets';
        if (host === 'slides.google.com' || (host === 'docs.google.com' && pathname.startsWith('/presentation/'))) return 'Google Slides';
        if (host === 'docs.google.com') return 'Google Docs';
    } catch { return; }
}

export function linkAllowed(address: string) {
    if (/^\\\\[^\\]+\\/.test(address)) return true;
    try {
        const u = new URL(address);
        return !!u.hostname && !u.username && !u.password && ['https:', 'http:', 'smb:', 'afp:'].includes(u.protocol);
    } catch { return false; }
}
