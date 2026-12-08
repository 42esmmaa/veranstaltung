# Veranstaltungs-API

Die Veranstaltungs-API verwaltet Veranstaltungen, Veranstaltungsorte, Tickets und
Veranstaltungsbilder. Die Suche und der Abruf sind öffentlich. Veranstalter melden
sich über Keycloak an und können ihre eigenen Einträge bearbeiten.

Die API läuft mit **Hono und TypeScript** auf Node.js. Sie bietet REST und GraphQL
an und speichert ihre Daten mit Drizzle ORM in PostgreSQL. Architektur,
Datenmodell und Ablauf der Vorführung stehen im
[Projekthandbuch](extras/doc/projekthandbuch.adoc).

## Inhalt

- [Lokal starten](#lokal-starten)
- [Lokal mit Keycloak anmelden](#lokal-mit-keycloak-anmelden)
- [Erster Test mit Bruno](#erster-test-mit-bruno)
- [Tests und GitHub Actions](#tests-und-github-actions)
- [Appserver und PostgreSQL mit Docker Compose](#appserver-und-postgresql-mit-docker-compose)
- [REST-API und GraphQL](#rest-api)
- [Monitoring und Zusatzdienste](#monitoring-mit-prometheus-und-grafana)
- [Projekthandbuch](#projekthandbuch)
- [Fehlersuche](#fehlersuche)

## Lokal starten

Du brauchst **Node.js 24**, **pnpm 12.25.1** und ein laufendes **Docker Desktop**
mit Docker Compose. Die Versionsvorgaben stehen in [package.json](package.json).
Führe die folgenden Befehle in PowerShell im Projektstamm aus.

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
}
```

Die [Beispielkonfiguration](.env.example) enthält die Standardwerte für die
lokale Entwicklung. Behalte eine vorhandene `.env` und ergänze fehlende Werte.
`DATABASE_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` und der
veröffentlichte `POSTGRES_PORT` müssen zusammenpassen. Die lokale `.env` wird
von Git ignoriert.

Starte PostgreSQL, wende die Migrationen an und starte die API.

```powershell
docker compose up -d --wait postgres
pnpm db:migrate
pnpm dev
```

`pnpm dev` zeigt die registrierten Hono-Routen und das Startbanner
**Veranstaltung 12.2026** im Terminal. Änderungen am Quellcode starten die API
im Watch-Modus neu. Lass das Terminal laufen und prüfe in einer zweiten
PowerShell die API und die Datenbankverbindung.

```powershell
Invoke-RestMethod 'http://127.0.0.1:3000/health'
Invoke-RestMethod 'http://127.0.0.1:3000/health/readiness'
Invoke-RestMethod 'http://127.0.0.1:3000/veranstaltungen' | ConvertTo-Json -Depth 5
```

`/health` liefert `status: ok`. `/health/readiness` prüft PostgreSQL und liefert
`status: up`, wenn die Datenbank erreichbar ist. Die letzte Abfrage liefert
`content` und `page`.
Bei einer frischen Datenbank kann `content` leer sein. Mit **Strg+C** beendest du
die API. Falls du die lokale Datenbank ebenfalls anhalten möchtest, verwende
`docker compose stop postgres`.

Die [TOML-Datei](src/config/config.toml) enthält die Grundkonfiguration.
Umgebungsvariablen wie `PORT` und `LOG_LEVEL` haben Vorrang. Für einen Start ohne
Watch-Modus führe `pnpm build` und anschließend `pnpm start` aus. `pnpm start` und
`pnpm dev` zeigen das Banner, die Routen und lesbare Logs. Der direkte Aufruf
`node --env-file-if-exists=.env dist/index.mjs` schreibt strukturierte JSON-Logs.

## Lokal mit Keycloak anmelden

Für geschützte Schreibzugriffe startet Keycloak zusätzlich zu PostgreSQL. Trage
in deiner Projekt-`.env` eigene lokale Werte für `KC_BOOTSTRAP_ADMIN_USERNAME`
und `KC_BOOTSTRAP_ADMIN_PASSWORD` ein und ergänze die OIDC-Einstellungen.

```dotenv
OIDC_ISSUER=http://127.0.0.1:8080/realms/veranstaltung
OIDC_AUDIENCE=veranstaltungs-api
OIDC_JWKS_URL=http://127.0.0.1:8080/realms/veranstaltung/protocol/openid-connect/certs
OIDC_ALLOW_LOOPBACK_HTTP=true
```

Wenn `pnpm dev` noch läuft, beende den Prozess vor dem erneuten Start mit
**Strg+C**, damit er die neue Konfiguration lädt.

```powershell
docker compose --profile oidc up -d --wait postgres keycloak
pnpm db:migrate
pnpm dev
```

Beim ersten Start mit einem neuen Keycloak-Volume stellt der
[Realm-Import](extras/compose/keycloak/veranstaltung-realm.json) die Konten
`veranstalter-a`, `veranstalter-b` und `user` bereit. Die beiden Veranstalter
haben dieselbe Rolle und getrennte Einträge. `user` dient zum Prüfen fehlender
Schreibberechtigungen. Der öffentliche Client `veranstaltungs-cli` benötigt
kein Client-Secret.

Der Ordner [extras/compose/backend](extras/compose/backend) bietet wie im
Buch-Beispiel einen eigenen Einstieg. Dort startet `docker compose up -d --wait`
PostgreSQL und Keycloak mit derselben Projekt-`.env`. Migrationen und `pnpm dev`
führst du weiterhin im Projektstamm aus.

## Erster Test mit Bruno

Lege beim ersten Mal eine lokale Bruno-`.env` aus der
[Vorlage](extras/bruno/veranstaltung/.env.example) an. Falls du Passwörter im
lokalen Keycloak geändert hast, passe sie dort an.

```powershell
$brunoEnv = 'extras/bruno/veranstaltung/.env'
if (-not (Test-Path $brunoEnv)) {
  Copy-Item 'extras/bruno/veranstaltung/.env.example' $brunoEnv
}
```

1. Wähle in Bruno **Open Collection**, öffne
   [extras/bruno/veranstaltung](extras/bruno/veranstaltung) und wähle die
   Umgebung **veranstaltung**. `baseUrl` ist standardmäßig `http://127.0.0.1:3000`.
2. Sende **Admin → Health → Health**. Erwartet ist `200`.
3. Sende **REST → Token → Token admin**. Erwartet ist `200`. Der Request
   meldet sich als das über `BRUNO_USERNAME` konfigurierte Testkonto an,
   standardmäßig `veranstalter-a`. Bruno speichert das Access-Token für die
   nächsten Requests als Laufzeitvariable.
4. Sende **REST → Neuanlegen Bearer Token → Neue Veranstaltung**. Erwartet
   ist `201` mit `Location` und `ETag` in den Antwort-Headern. `Location`
   enthält die URL und damit die ID der angelegten Testveranstaltung.
5. Sende **REST → Suche mit ID → Angelegte Veranstaltung**. Erwartet ist
   `200` mit den Daten des neuen Eintrags. Verwende denselben Eintrag zum
   Testen von **Ort und Tickets** oder zum Ändern mit `If-Match`.
6. Sende **REST → Löschen → Veranstaltung löschen**, wenn du mit dem Test
   fertig bist. Prüfe vor dem Senden, dass die URL auf deine Test-ID zeigt.
   Erwartet ist `204`.

Weitere Abläufe für GraphQL, den OAuth-Gerätefluss und den Eigentümertest
stehen in der [Bruno-Collection](extras/bruno/veranstaltung) und im
[Projekthandbuch](extras/doc/projekthandbuch.adoc).

## Tests und GitHub Actions

Diese Prüfungen benötigen keine laufenden Dienste.

```powershell
pnpm fmt:check
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

| Befehl | Voraussetzung und Umfang |
| --- | --- |
| `pnpm test:db` | `DATABASE_URL` in der aktuellen Shell auf eine separate Testdatenbank setzen und zuerst `pnpm db:migrate` ausführen. |
| `pnpm test:http` | Laufende API und ein frischer Keycloak-Realm mit den mitgelieferten Testkonten. Prüft unter anderem die Eigentümerregel und den Bild-Upload. |
| `pnpm test:bruno:login` | Laufende API, Keycloak, ausgefüllte Bruno-`.env` und `METRICS_ENABLED=true` in der API. Testet Login sowie REST und GraphQL. |
| `pnpm test:bruno` | Laufende API mit Metriken und ein gültiges Veranstalter-Token als Prozessvariable `BRUNO_ACCESS_TOKEN`. Der gleichnamige Eintrag in Brunos `.env` bleibt auskommentiert. |

Der [CI-Workflow](.github/workflows/ci.yml) läuft bei Pushes und Pull Requests
mit Node.js 24 und der pnpm-Version aus `package.json`. Er installiert mit
`--frozen-lockfile` und prüft zusätzlich Migrationen, Datenbankintegration
und HTTP- sowie Bruno-Zugriffe gegen einen frisch importierten Keycloak-Realm.

## Appserver und PostgreSQL mit Docker Compose

Verwende das Profil `app`, wenn auch der Appserver im Container laufen soll.
Setze dazu `DOCKER_DATABASE_URL` gemäß [.env.example](.env.example).
Innerhalb des Compose-Netzes ist die Datenbank unter `postgres:5432` erreichbar.
Der Dienst `migrate` wendet vor dem Start der API die Migrationen an.

Beende gegebenenfalls den lokalen `pnpm dev`-Prozess, damit Port 3000 frei ist.

```powershell
docker compose --profile app up -d --build --wait
docker compose --profile app ps -a
```

Die API ist standardmäßig unter `http://127.0.0.1:3000` erreichbar.
`migrate` beendet sich nach Erfolg mit Exitcode `0`. Logs findest du mit
`docker compose --profile app logs app migrate`. Mit
`docker compose --profile app down` beendest du den Stack. Die Daten bleiben
im benannten PostgreSQL-Volume erhalten.

Der Schnellstart mit Keycloak über Loopback-HTTP ist für `pnpm dev` auf dem
Host gedacht. Für die Anmeldung mit einer containerisierten API müssen
OIDC-Issuer und JWKS aus dem Appcontainer über HTTPS erreichbar sein.

## REST-API

| HTTP-Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/health`, `/health/liveness` | HTTP-App prüfen. |
| `GET` | `/health/readiness` | PostgreSQL prüfen. Bei einem Ausfall antwortet die API mit `503`. |
| `GET` | `/veranstaltungen` | Nach Titel (`q`), Kategorie (`kategorie`), Zeitpunkt (`ab`) oder `schlagwort` suchen. |
| `POST` | `/veranstaltungen` | Eine Veranstaltung anlegen. |
| `GET`, `PUT`, `DELETE` | `/veranstaltungen/:id` | Eine Veranstaltung lesen, ersetzen oder löschen. |
| `GET`, `PUT`, `DELETE` | `/veranstaltungen/:id/ort` | Ort lesen, setzen oder löschen. |
| `GET`, `POST` | `/veranstaltungen/:id/tickets` | Tickets auflisten oder anlegen. Einzelne Tickets sind unter `.../tickets/:ticketId` erreichbar. |
| `GET`, `PUT` | `/veranstaltungen/:id/bild` | Bild herunterladen oder per Multipart-Feld `file` hochladen. Erlaubt sind PNG und JPEG bis 512 KiB. |

Schreibzugriffe erfordern ein Bearer-Token mit der Rolle `veranstalter`. Bei
Änderungen an vorhandenen Einträgen prüft die API zusätzlich die
Eigentümerschaft. Bei einem Veranstaltungs-Update muss `If-Match` den aktuellen
`ETag` enthalten. Ein veralteter Wert ergibt `412`.

Über `POST /graphql` lassen sich Veranstaltungen, Orte und Tickets auch über
[GraphQL](src/veranstaltung/graphql/schema.mts) abfragen. Die
[GraphQL-Beispiele in Bruno](extras/bruno/veranstaltung/GraphQL) zeigen
öffentliche Abfragen und geschützte Mutationen. Statuscodes, Datenmodell und
Beispielabfragen stehen im [Projekthandbuch](extras/doc/projekthandbuch.adoc).

## Monitoring mit Prometheus und Grafana

Setze für `pnpm dev` auf dem Host `METRICS_ENABLED=true` in `.env` und starte
die API auf Port 3000. Starte Prometheus und Grafana in einer zweiten Shell.

```powershell
docker compose -f compose.monitoring-host.yml --profile monitoring up -d --wait prometheus grafana
Invoke-WebRequest 'http://127.0.0.1:3000/metrics'
```

[Prometheus Targets](http://127.0.0.1:9090/targets) sollte das Ziel
`veranstaltungs-api` nach dem ersten Abruf als `UP` anzeigen. Das
[Grafana-Dashboard](http://127.0.0.1:3001/d/veranstaltungs-api/veranstaltungs-api)
zeigt Anfrageraten, Statusklassen und Antwortzeiten. Die Zugangsdaten für die
erste Grafana-Anmeldung lassen sich über `GRAFANA_ADMIN_PASSWORD` in `.env`
setzen. Für die Variante mit API im Container steht das Profil `monitoring`
in der [Compose-Konfiguration](compose.yml) bereit.

| Zusatzdienst | Einstieg |
| --- | --- |
| CSV-Testdaten | `DATABASE_URL` auf eine separate Datenbank namens `veranstaltung_test` setzen. Danach `pnpm db:migrate` und `psql $env:DATABASE_URL -f extras/testdaten/import.sql` ausführen. Der [Import](extras/testdaten/import.sql) prüft den Datenbanknamen. |
| k6 | `pnpm k6` mit installiertem k6, lokaler Test-API und den Variablen `K6_BASE_URL` und `K6_ACCESS_TOKEN`. Das [Lasttestskript](test/lasttest/script.ts) enthält Szenarien und Prüfungen. |
| Mailpit | `docker compose -f extras/compose/mailpit/compose.yml up -d`. Setze `MAILPIT_SMTP_PORT=1025` für den Start der API. Das Anlegen per REST löst die Demo-Mail aus. [Mailpit-Oberfläche](http://127.0.0.1:8025) |
| SonarQube | `docker compose -f extras/compose/sonarqube/compose.yml up -d`. `pnpm test:coverage` erzeugt LCOV. Der Scanner verwendet die [Projektkonfiguration](sonar-project.properties). |
| Abhängigkeiten | `pnpm audit` oder `pnpm dependency-check`. Der [OWASP-Scan](scripts/dependency-check.mts) benötigt Docker und Internetzugang. |
| Lokales HTTPS | Mit einem lokalen Zertifikat und `TLS_CERT_PATH` sowie `TLS_KEY_PATH` startet die API zusätzlich auf Port `3443`. Für Keycloak auf Port `8443` gibt es eine [TLS-Compose-Ergänzung](extras/compose/keycloak/compose.tls.yml). |

## Projekthandbuch

Das [Projekthandbuch](extras/doc/projekthandbuch.adoc) enthält Architektur,
Datenmodell, Authentifizierung, Schnittstellen und den Ablauf der Vorführung.
Die [PlantUML-Quellen](extras/doc) liegen daneben.

Für die HTML-Ausgabe brauchst du Java, Graphviz mit `dot` im `PATH` und eine
lokale PlantUML-JAR. Passe den JAR-Pfad im Beispiel an.

```powershell
npm install --prefix reports/docs-tools --no-save --package-lock=false @asciidoctor/core@4.0.6
$env:PLANTUML_JAR = 'C:\Tools\plantuml.jar'
node scripts/build-docs.mjs
```

Das Skript schreibt das Handbuch nach `reports/docs/projekthandbuch.html`.
Zum Weitergeben kopiere den ganzen Ordner `reports/docs`, damit die
Diagramme verfügbar bleiben.

## Fehlersuche

| Symptom | Was prüfen? |
| --- | --- |
| `EADDRINUSE` bei `pnpm dev` | Mit `Get-NetTCPConnection -LocalPort 3000 -State Listen` den Listener prüfen. Falls schon ein API-Prozess läuft, beende ihn in seinem Terminal mit **Strg+C**, bevor du erneut startest. Bei einem anderen API-Port passe auch Brunos `baseUrl` an. Port `3001` ist standardmäßig Grafana. |
| `/health/readiness` liefert `503` oder `/veranstaltungen` schlägt fehl | PostgreSQL und `DATABASE_URL` prüfen. Wenn PostgreSQL erreichbar ist, prüfe, ob `pnpm db:migrate` ausgeführt wurde. |
| `Token admin` liefert `401` | Realm, Testkonto und Passwort prüfen. Bei einem bestehenden Realm unter **Clients → veranstaltungs-cli → Settings → Capability config** die Einstellung **Direct access grants** prüfen. Der Startimport ändert vorhandene Realms nicht. |
| Login liefert `200`, Schreibrequest liefert `401` | Login erneuern und im Schreibrequest unter **Auth → Bearer Token** prüfen, ob `{{accessToken}}` aus derselben Bruno-Umgebung verwendet wird. Bei älteren Realm-Importen auch den Default-Client-Scope `basic` prüfen. |

Fehlt `veranstalter-a` in einem vorhandenen Realm, öffne in der
[Keycloak-Admin-Konsole](http://127.0.0.1:8080/admin/) den Realm `veranstaltung`
und importiere unter **Realm settings → Action → Partial import** die
Benutzer aus der [Realm-Datei](extras/compose/keycloak/veranstaltung-realm.json).
Wähle für vorhandene Einträge **Skip**. Für ein bereits vorhandenes Testkonto
kannst du stattdessen unter **Users → Credentials** das lokale Testpasswort
zurücksetzen und die Bruno-`.env` anpassen.
