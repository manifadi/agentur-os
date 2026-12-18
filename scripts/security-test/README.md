# Datenbanktests für die Rechtekorrektur

Im Verzeichnis scripts/security-test die Befehle npm ci --ignore-scripts und node test.mjs ausführen. Verwendet PostgreSQL über PGlite ausschließlich im Arbeitsspeicher mit vereinfachten Basistabellen und simulierten Auth-Funktionen. Keine Verbindung zu Supabase.

Prüft zweimaliges Einspielen, fremde Agenturen, private Protokolle, fremde Schreibzugriffe, gefälschte Dateiverweise, alte Dateipfade, neue Uploads, Unicode-Dateinamen und die Wiederherstellung einer fehlenden Testagentur. Bestehende Testagenturen werden nicht überschrieben. Benutzerverknüpfungen und Super-Admin-Rechte aus Backups werden entfernt.
