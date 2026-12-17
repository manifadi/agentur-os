import './globals.css';
import Connectivity from './components/UI/Connectivity';
import InteractionFeedback from './components/UI/InteractionFeedback';
import type { Metadata } from 'next';
import ClientAppShell from './components/ClientAppShell';
import I18nProvider from './i18n/I18nProvider';

export const metadata: Metadata = {
  title: 'Vela',
  description: 'Das Betriebssystem für Kreativagenturen — Projekte, Zeiterfassung, Kalkulation und Ressourcen in einem Werkzeug.',
  // Icons bewusst mit Versions-Suffix (-v2): Browser cachen Favicons sehr hart.
  // Ein neuer Dateiname zwingt sie, das aktuelle Icon (schwarzes Schiff) zu laden.
  // Bei einem Icon-Wechsel: Dateien in public/ neu versionieren (-v3) und hier anpassen.
  // Die alten Pfade (/favicon.ico, /icon.svg, /apple-icon.png …) liefern ebenfalls das Schiff.
  icons: {
    icon: [
      { url: '/favicon-v2.ico', sizes: 'any' },
      { url: '/icon-v2.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/favicon-v2.ico',
    apple: [{ url: '/apple-touch-icon-v2.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.json?v=2',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Outfit:wght@300;400;500;600;700;800&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Space+Grotesk:wght@300;400;500;600;700&family=Geist+Mono:wght@300;400;500;600;700&family=Manrope:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Figtree:wght@300;400;500;600;700;800&family=Sora:wght@300;400;500;600;700;800&family=Nunito:wght@300;400;500;600;700;800&family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400&family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,400&family=Italiana&family=Cinzel:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <InteractionFeedback />
        <I18nProvider>
          <Connectivity />
          <ClientAppShell>
            {children}
          </ClientAppShell>
        </I18nProvider>
      </body>
    </html>
  );
}
