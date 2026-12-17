# Vela · Entwicklungsstand vom 17. Dezember 2026

Ziel ist der Pilot bei vorauerfriends in Österreich. Die Referenz ist TROI_FEATURES.md vom 9. Dezember. Die damalige Bestandsbewertung war vorläufig. Die folgende Übersicht unterscheidet den geprüften Funktionsumfang von vorhandenen Codepfaden und offenen Arbeiten. Für Adminfunktionen liegt laut Referenz nur die Beschreibung aus dem Troi Guide vor.

## Was sich ausprobieren lässt

| Bereich | Bedienung | Abnahme und Grenzen |
|---|---|---|
| Projektübersicht | Filter → Hinweise | Termin überschritten, Budget 90–100 %, Budget überschritten und noch abzurechnen. Mehrfachauswahl verknüpft Hinweise mit ODER. Die übrigen Filter gelten weiter. Budget bezieht sich auf kalkulierte Eigenleistungen und gebuchte Stunden zu hinterlegten Sätzen. Keine automatischen Benachrichtigungen. |
| Aufgaben | Woche | Montag bis Sonntag, Wochenwechsel, Rücksprung über das Datum, undatierte Aufgaben separat. Verwendet dieselben Aufgaben und Aktionen wie die Liste. |
| Schnellaktionen | ⌘ K oder Strg K, anschließend etwa „>Projekte“ | Suche nach Projekt, Aufgabe und Kalender als Aktion. Mit > entfällt die entfernte Suche. Suchtreffer für Protokolle öffnen den Protokolltab. |
| Kalkulation | Leistung bearbeiten → Einzelpreis berechnen | Zielmarge und Aufschlag für Fremdleistungen, Rabatt auf den aktuellen Verkaufspreis. Preisvorschlag ausdrücklich einsetzen. Nur der resultierende Einzelpreis wird übernommen. Der Prozentwert ist kein eigener Rechnungsposten. |
| Reporting im Projekt | Zeiteinträge → Leistungsnachweis | Zeitraum, optionale Namen und Beschreibungen, Druckdialog und PDF über den Browser. Stundensätze und interne Beträge sind im Nachweis ausgeschlossen. Alle geladenen Einträge im Zeitraum zählen, unabhängig von der Tabellenpaginierung. |
| Rechnungsausgang | Buchhaltung → CSV exportieren | Export der gefilterten Liste samt Brutto, bezahlt und offen. Voraussetzung sind geladene Zahlungsdaten. Bei Fehlern gibt es einen neuen Versuch. Kein DATEV- oder BMD-Format. |
| Projektdokumente | Suche nach Dienst oder Dokumentname | Links zu Figma, FigJam, Teams und Google-Diensten werden lokal erkannt. Kopieren, Prüfung auf doppelte Adressen und Anzeige des Dienstes. Keine Synchronisation mit Konten. |
| Mobile Bedienung | Projekte und Buchhaltung | Unter 768 px erscheinen Tabellenzeilen als beschriftete Blöcke mit sichtbaren Aktionen. |
| Interaktionen | Hauptaktionen im bestehenden Design | Magnetischer Effekt bis 2 px pro Achse, kurzer Vibrationsimpuls bei unterstützten Touchgeräten, reduzierte Bewegung wird berücksichtigt. Ladeplatzhalter für Kalender, Reporting, Rechnungen und Projektzahlen. |
| PWA | Verbindungsverlust | Statushinweis und im Produktionsmodus statische Offline-Seite bei fehlgeschlagener Navigation. Keine Datenablage im Service Worker und kein Offline-Schreiben. |

## Funktionsmatrix zur Troi-Ablösung

„Vorhanden“ beschreibt einen Codebefund. Eine vollständige produktive Abnahme erfordert eine getrennte Testorganisation und Rollenprüfung. „Offen“ umfasst auch Funktionen, für die es noch keinen belastbaren Nachweis gibt.

| Troi-Bereich | Vorhanden oder ergänzt | Offen für den Pilotbetrieb bzw. die spätere Produktversion |
|---|---|---|
| Organisation, System | Mandantenkontext, Rollen, Superadmin, Sprachen | Rechteprüfung je Mandant, Rollenmatrix, SSO, 2FA, Wiederherstellungsprobe |
| Schreibtisch | Widgets, Favoriten, Suche, Schnellaktionen | Rollenbezogene Startseiten und durchgängige Tastaturprüfung |
| Projektsteuerung | Liste, Board, Status, Kennzahlen, Warnfilter | Abhängigkeiten, Projektplan, konfigurierbare Warnschwellen |
| Angebote und Kalkulation | Leistungsgruppen, Fremdkosten, Preisrechner, PDF | Leistungskatalog, Optionen, wiederkehrende Leistungen, explizite Rabatte und Freigabe |
| Rechnungen | Teilabrechnung, Storno, Zahlung und Mahnung im Code | Produktiver Migrationsstand unbekannt. Prüfen von Teilzahlung, parallelen Buchungen, Storno, Akonto und Schlussrechnung, E-Rechnung und Wiederholungen |
| Aufgaben und Ressourcen | Liste, Board, Woche, persönliche Aufgaben, Kapazitätsplanung | Gantt mit Abhängigkeiten, Erinnerungen, Verbindung zur Kalkulationsposition |
| CRM und Vertrieb | Kunden, Kontakte, Projekte | Pipeline, Duplikaterkennung, Follow-ups, gewichteter Forecast |
| PR | In der Troi-Referenz beschrieben | Bedarf für den Pilotbetrieb unbestätigt |
| Arbeitszeit, Kalender und HR | Zeitbuchung, Stempeluhr, Kalenderanbieter, Abwesenheiten | Praxistest der Synchronisierung, Freigaben, Stellvertretung und Konfliktfälle |
| Controlling | Projektprognose, Auswertung, Leistungsnachweis | Interne Kosten, Deckungsbeitrag, Agenturforecast, Managementberichte |
| Einkauf und Buchhaltung | Fremdleistung, Rechnungsausgang, offener Betrag | Lieferantenstamm, Beschaffung, Eingangsbelege, Bankabgleich, Buchhaltungsexport |
| Freigaben | Einzelne Status- und Bestätigungsdialoge | Mehrstufige Freigaben, Vertretung, revisionsfähiges Protokoll |
| Integration | Kalendercode, Dokumentlinks | Teams, Google und Figma mit autorisierten Konten und Testumgebung prüfen. Keine externen Zugriffe im Test. |
| SaaS und Erweiterungen | Bestehende Mandanten- und Lizenzlogik | Pilot zuerst. Kundenportal, visuelles Feedback, Vorlagen, Automatisierungen, API und Webhooks danach evaluieren. KI optional, keine kostenpflichtige Schnittstelle aktiviert. |
| Datenübernahme | Keine Troi-Migration begonnen | Erst nach Fertigstellung und Abnahme mit separater Kopie planen |

## Prüfnachweis

- Ausgangsstand mit 108 Tests. Neuer Stand mit 118 erfolgreichen Tests in 18 Dateien. TypeScript separat geprüft, da der Next-Build Typfehler ignorieren kann. Produktionsbuild erfolgreich. Lint meldet 33 Warnungen.
- Chromium mit 1440 und 390 Pixeln Breite. Die Testkopie ersetzte Kontokontext und Datenzugriff durch Beispieldaten. Geprüft wurden unter anderem der Budgetfilter, die Wochenansicht, der Preisrechner, die Schnellnavigation, Dienstsuche und der Rechnungsexport mit simuliertem Ausfall der Zahlungsdaten.
- Druckmedium mit 75 Buchungen geprüft. 35 Buchungen lagen im Filter und ergaben 70 Stunden. Keine internen Namen, Beschreibungen oder Preise in der Standardausgabe. Die Offline-Seite wurde in Chromium mit manuell registriertem Worker geprüft.
- Keine Anmeldung mit dem persönlichen Konto, keine produktiven Schreibzugriffe, keine SQL-Ausführung gegen Supabase, keine Veröffentlichung. Physische Haptik und Installation auf echten Geräten sind offen.

## Lokale Datenbankprüfung

Im Verzeichnis `scripts/finance-test` erzeugt `npm ci --ignore-scripts` die isolierten Testabhängigkeiten. `node test.mjs` startet PostgreSQL im Arbeitsspeicher mit zwei synthetischen Agenturen und vereinfachten Basistabellen. Der Test hat keine Verbindung zu Supabase. Die Rollenfunktion und auth.uid sind für diesen Test simuliert.

Die vorhandene Zahlungs-Migration und der neue optionale Entwurf `supabase/invoice_followup_guard.sql` wurden lokal je zweimal eingespielt. Geprüft wurden unter anderem getrennte Leserechte, fremde Rechnungen, Entwürfe, Storno, Teilzahlung, Rückzahlung, Vollzahlung, überhöhte Zahlungen, unpassende Mahnstufen, veraltete Mahnbeträge und das Auditprotokoll. Die Zusatzmigration ist in keiner produktiven Umgebung aktiviert.

Der Entwurf begrenzt Zahlungen auf den offenen Betrag und Rückzahlungen auf die bereits bezahlte Summe. Er verlangt für neue Mahnungen die nächste Stufe und den aktuellen offenen Betrag. Diese fachlichen Annahmen vor einem produktiven Einsatz mit der Buchhaltung abstimmen. Zwei gleichzeitig schreibende Verbindungen und das echte Supabase-Rollenmodell bleiben gesondert zu prüfen.

## Nächste Abnahme

1. Getrennte Datenbank mit synthetischen Testagenturen und getrennten Rollen bereitstellen. Zahlungs- und Mahnmigration einschließlich RLS und konkurrierender Buchungen dort prüfen.
2. Projektanlage, Kalkulation, Angebot, Beauftragung, Zeitbuchung, Rechnung, Teilzahlung und Storno als zusammenhängenden Test absichern. Änderungen an einer Agentur dürfen die andere nicht beeinflussen.
3. Leistungskatalog, Freigaben und wiederkehrende Rechnungen auf dieser geprüften Basis ergänzen. Vor dem Pilotbetrieb die offenen kaufmännischen Prozesse und die länderspezifischen Anforderungen fachlich abnehmen.
