// Only top-level app navigation gets a fallback. Never cache authenticated HTML,
// API traffic, files, calendar responses, or writes.
self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET' || request.mode !== 'navigate') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || /^\/(api|auth|_next)(\/|$)/.test(url.pathname)) return;
    event.respondWith(fetch(request).catch(() => {
        const de = (self.navigator.language || 'de').startsWith('de');
        const title = de ? 'Keine Verbindung' : 'You’re offline';
        const text = de ? 'Sobald du wieder online bist, kannst du Vela neu laden.' : 'Reload Vela when you’re back online.';
        const action = de ? 'Erneut versuchen' : 'Try again';
        const body = `<!doctype html><html lang="${de ? 'de' : 'en'}"><meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Vela · ${title}</title>
            <style>body{margin:0;display:grid;place-items:center;min-height:100dvh;color-scheme:light dark;background:Canvas;color:CanvasText;font:15px system-ui}main{max-width:22em;text-align:center;padding:2em}h1{font-size:24px}p{line-height:1.55}a{display:inline-block;padding:.8em 1.4em;background:CanvasText;color:Canvas;border-radius:8px;font-weight:600;text-decoration:none}</style>
            <main><strong>Vela</strong><h1>${title}</h1><p>${text}</p><a href="">${action}</a></main></html>`;
        return new Response(body, { status: 503, headers: {
            'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
        } });
    }));
});
