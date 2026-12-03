# Veranstaltungs-API

Hono-Appserver mit TypeScript, Drizzle ORM und PostgreSQL. Der fachliche Aufbau ist im GitHub-Projektplan in einzelne Issues gegliedert.

## Zusatzdateien wie in der Dozentenvorlage

| Ordner | Inhalt |
|---|---|
| `extras/bruno/veranstaltung` | YAML-Collection mit Admin, Keycloak, REST und GraphQL |
| `extras/doc` | AsciiDoc-Projekthandbuch und PlantUML-Quelldateien mit `.plantuml` |
| `extras/compose/backend` | Gemeinsamer Einstieg für PostgreSQL und Keycloak wie in der Vorlage |
| `extras/compose/veranstaltung` | Compose-Dienste für Appserver und Migrationen, entsprechend `extras/compose/buch` |
| `extras/compose/postgres` | PostgreSQL-Dienst und Datenvolume |
| `extras/compose/keycloak` | Keycloak-Dienst und Realm-Import |
| `extras/compose/prometheus-grafana` | Monitoring-Dienste, Prometheus-Konfiguration und Grafana-Provisionierung |

Im Ordner `extras/compose/backend` startet wie in der Vorlage ein normales
`docker compose up` PostgreSQL und Keycloak. Die `compose.yml` dort bindet die
beiden Dienstdateien mit [Compose `include`](https://docs.docker.com/reference/compose-file/include/)
ein. Sie verwenden gemeinsam die lokale `.env` aus dem Projektstamm. Der Projektname
`veranstaltung` stimmt mit dem Einstieg im Projektstamm überein, sodass dieselben
Volume-Namen verwendet werden.

Die lokalen Container heißen `postgres` und `keycloak`. Für parallele Docker-Projekte
lassen sich die Namen mit `POSTGRES_CONTAINER_NAME` und `KEYCLOAK_CONTAINER_NAME` überschreiben.

Nach dem einmaligen Anlegen der lokalen `.env` wie unter **Lokal starten**:

```powershell
Set-Location extras/compose/backend
docker compose up
```

Zum Beenden in diesem Ordner `docker compose down` verwenden. Der Appserver wird
separat mit `pnpm dev` aus dem Projektstamm gestartet. Für die Keycloak-Admin-Anmeldung
die beiden Variablen `KC_BOOTSTRAP_ADMIN_USERNAME` und `KC_BOOTSTRAP_ADMIN_PASSWORD`
in der lokalen `.env` setzen, wie unter **Lokal mit Keycloak anmelden** beschrieben.

Die übrigen `docker compose`-Befehle in dieser Anleitung werden im Projektstamm
ausgeführt. Die dortige Einstiegsdatei erhält die bisherigen Profile für Appserver,
OIDC und Monitoring. Das OIDC-Profil wird nur für diesen Einstieg durch
`extras/compose/keycloak/compose.profile.yml` ergänzt; im Backend-Ordner startet
Keycloak ohne zusätzlichen Profilparameter. Build-Kontexte und Bind-Mounts sind
auf die jeweiligen Compose-Dateien abgestimmt.

## Projekthandbuch

Das [Projekthandbuch](extras/doc/projekthandbuch.adoc) beschreibt Architektur, Datenmodell,
Einrichtung, API, Anmeldung, Tests und den Ablauf der Vorführung. Die drei
PlantUML-Quelldateien liegen in [`extras/doc`](extras/doc/).

Für den HTML-Build werden zusätzlich Java, [Graphviz](https://graphviz.org/download/)
mit `dot` im `PATH`, die [PlantUML-JAR](https://plantuml.com/download) und
[Asciidoctor.js](https://docs.asciidoctor.org/asciidoctor.js/latest/setup/install/)
benötigt. Asciidoctor einmalig in den ignorierten Berichtsordner installieren
und den Pfad zur heruntergeladenen JAR setzen.

```powershell
npm install --prefix reports/docs-tools --no-save --package-lock=false @asciidoctor/core@4.0.6
$env:PLANTUML_JAR = 'C:\Tools\plantuml.jar'
node scripts/build-docs.mjs
```

Der Build läuft nach der Einrichtung lokal und erzeugt `reports/docs/projekthandbuch.html`
und die drei SVG-Dateien unter `reports/docs/diagramme`. Zum Weitergeben den gesamten
Ordner `reports/docs` kopieren. Eine vorhandene Asciidoctor.js-Installation lässt sich
über `ASCIIDOCTOR_PACKAGE` einbinden. Der Wert muss auf den Ordner `@asciidoctor/core`
zeigen, der dessen `package.json` enthält.

## Voraussetzungen

- Node.js `^24.0.0`
- pnpm `12.19.0`
- Docker Desktop für die lokale PostgreSQL-Datenbank

## Lokal starten

```powershell
pnpm install
Copy-Item .env.example .env
```

Die Beispiel-Zugangsdaten in `.env.example` sind ausschließlich für lokale Entwicklung vorgesehen. `.env` wird nicht eingecheckt.
Unter Bash lautet der Kopierbefehl `cp .env.example .env`. PostgreSQL ist am Host nur über Loopback erreichbar.

PostgreSQL starten und Schema-Migrationen anwenden:

```powershell
docker compose up -d --wait postgres
pnpm db:migrate
```

Appserver im Watch-Modus starten:

```powershell
pnpm dev
```

`pnpm dev` zeigt beim Start die registrierten Hono-Routen, Startmeldungen mit
Zeitstempel und ein ASCII-Banner mit den lokalen Serveradressen und Laufzeitdaten.
Auch die Request-Logs sind in diesem Modus für die Konsole formatiert.

`PORT` ist standardmäßig `3000`. Für den Start ohne Watch-Modus zuerst `pnpm build` und danach `pnpm start` ausführen.

`pnpm db:generate` wird bei Änderungen am Drizzle-Schema verwendet. Die erzeugte SQL-Migration vor dem Anwenden prüfen.

## Appserver und PostgreSQL mit Docker Compose

Das Profil `app` startet den Appserver und PostgreSQL gemeinsam. Ergänze bei einer
bereits vorhandenen `.env` die Variable `DOCKER_DATABASE_URL` aus `.env.example`.
Sie verwendet den Compose-Dienstnamen `postgres` und den internen Port `5432`;
`DATABASE_URL` mit `localhost` ist für den Start auf dem Host vorgesehen.
Benutzer, Passwort und Datenbank müssen zu `POSTGRES_USER`, `POSTGRES_PASSWORD` und
`POSTGRES_DB` passen. Sonderzeichen in Benutzername und Passwort müssen in beiden
Verbindungs-URLs URL-kodiert sein.

```powershell
docker compose --profile app up -d --build --wait
docker compose --profile app ps -a
```

Der Dienst `migrate` wartet auf eine gesunde Datenbank und wendet die versionierten
Drizzle-Migrationen an. Erst nach seinem erfolgreichen Abschluss startet der Appserver.
`migrate` beendet sich dabei mit Status `0`; `app` und `postgres` laufen weiter.
Bei späteren Starts werden bereits angewendete Migrationen nicht erneut ausgeführt.

Der Appserver ist unter `http://localhost:3000` erreichbar; `PORT` ändert den Host-Port.
`POSTGRES_PORT` ändert den auf dem Host veröffentlichten Datenbankport. Im Compose-Netz
bleiben die Ports `3000` und `5432` bestehen. Ein bereits lokal laufender Appserver darf
nicht denselben Host-Port belegen.

Status, Logs und das Beenden des Stacks:

```powershell
docker compose --profile app logs app migrate
docker compose --profile app down
```

Die Datenbankdaten bleiben im benannten Volume erhalten. Die Healthchecks prüfen
PostgreSQL und den HTTP-Endpunkt `/health` des Appservers.
Das mehrstufige `Dockerfile` erstellt getrennte Images für Migration und Appserver.
Das App-Image enthält die übersetzte Anwendung und Produktionsabhängigkeiten und läuft
als Benutzer `node`. Die `.dockerignore` begrenzt den Build-Kontext auf die benötigten
Dateien; `.env` und lokale Zugangsdaten werden nicht ins Image kopiert.

Die OIDC-Variablen werden zur Laufzeit an den Appcontainer weitergegeben. Issuer und
JWKS müssen von dort aus über HTTPS erreichbar sein. Die unten beschriebene lokale
HTTP-Konfiguration mit `127.0.0.1` ist für den Appstart mit `pnpm dev` vorgesehen.
Mit leeren OIDC-Variablen funktionieren öffentliche Lesezugriffe; Schreibzugriffe sind
deaktiviert.

## Zentrale Konfiguration

Wie in der Dozentenvorlage lädt `src/config/config.mts` die Datei
`src/config/config.toml` mit `c12` und validiert die Konfiguration mit Zod.
Die Abschnitte `server`, `log`, `db` und `keycloak` bündeln die Laufzeitwerte.
Die TOML-Datei enthält nur nicht vertrauliche Grundeinstellungen.

Bestehende Umgebungsvariablen haben Vorrang vor TOML-Werten. Die lokale `.env`
wird wie in der Vorlage geladen; bereits gesetzte Prozessvariablen bleiben erhalten.
`DATABASE_URL` und die OIDC-Einstellungen werden weiterhin über `.env` oder die
Containerumgebung gesetzt. Zugangsdaten gehören nicht in die versionierte TOML-Datei.

`PORT` muss zwischen 1 und 65535 liegen. `METRICS_ENABLED` und
`OIDC_ALLOW_LOOPBACK_HTTP` akzeptieren ausschließlich `true` oder `false`.
`LOG_LEVEL` erlaubt `fatal`, `error`, `warn`, `info`, `debug`, `trace` und `silent`.
Die drei OIDC-Werte müssen gemeinsam gesetzt oder gemeinsam leer sein.
Ungültige Einstellungen führen beim Start zu einem Fehler.

`pnpm build` kopiert mit `scripts/copy-resources.mts` die TOML-Datei nach
`dist/config/config.toml`. Das entspricht dem Ressourcenkopieren der Vorlage und
funktioniert auch im Docker-Build. Nach Änderungen an TOML die Anwendung neu starten;
für `pnpm start` vorher erneut bauen.

## Health-Endpunkte

Wie in der Dozentenvorlage liegt der Health-Router unter `src/admin/health-router.mts`.
`GET /health/liveness` und `GET /health/readiness` liefern ohne Anmeldung
`200` mit `{"status":"up"}`. Beide bestätigen wie in der Vorlage nur, dass die
HTTP-App antwortet; PostgreSQL und Keycloak werden dabei nicht geprüft.
`GET /health` bleibt für bestehende Docker- und Bruno-Prüfungen mit
`{"status":"ok"}` erhalten. Die Health-Aufrufe werden nicht in die HTTP-Zähler und
Antwortzeit-Histogramme aufgenommen.

## Validierung der Schreibzugriffe

Die Zod-Schemas für Veranstaltungen, Orte und Tickets verwenden wie die fachlichen
Schemas der Dozentenvorlage `z.strictObject()`. Zusätzliche Felder in REST-Bodies
werden mit `422` und Problem Details abgewiesen. Beispielsweise dürfen `id`,
`version` und `veranstalterId` nicht im Veranstaltungs-Body mitgesendet werden:
Die ID wird serverseitig vergeben, die erwartete Version steht bei Änderungen in
`If-Match`, und der Eigentümer wird aus dem geprüften Token bestimmt.
GraphQL verwendet dieselben Zod-Schemas für Mutationen; unbekannte Input-Felder
werden bereits durch die GraphQL-Eingabetypen abgewiesen.

## CORS, Sicherheitsheader und Komprimierung

Die globalen HTTP-Middlewares folgen der Dozentenvorlage. `secureHeaders()` und
die zusätzlichen Header `X-Content-Type-Options: nosniff` sowie
`X-Frame-Options: SAMEORIGIN` werden vor den Routen registriert.

Die CORS-Konfiguration liegt wie in der Vorlage unter `src/config/cors-options.mts`.
Erlaubt sind `https://localhost:4200`, `https://localhost:5173` und
`https://localhost:8843`. Schema und Port müssen genau übereinstimmen; HTTP-Adressen
sind damit nicht für Browserzugriffe von einem anderen Ursprung freigegeben.
Bruno und PowerShell benötigen keine CORS-Freigabe.
Preflight-Anfragen werden vor der Tokenprüfung beantwortet. Schreibzugriffe benötigen
weiterhin ein gültiges Veranstalter-Token.

Für unsere Hono-Version heißen die Optionen `allowHeaders` und `exposeHeaders`.
Der in der Vorlage als `If-Not-Match` bezeichnete Header ist auf den tatsächlich
von unserer API verwendeten HTTP-Header `If-None-Match` korrigiert.
`ETag` und `Location` sind für Browserclients lesbar; der Preflight-Cache gilt
wie in der Vorlage für 86.400 Sekunden.

Wie in der Vorlage folgt anschließend die globale Middleware `compress()` mit
Hono-Standardeinstellungen. Clients handeln die Komprimierung über `Accept-Encoding`
aus. Der Einzelabruf einer Veranstaltung setzt `Cache-Control: no-transform`:
Unsere Hono-Version würde dessen starken ETag bei der Komprimierung sonst in einen
schwachen ETag umwandeln. Der unveränderte starke ETag wird für `If-Match` beim
Ersetzen der Veranstaltung benötigt. Dieser Einzelabruf bleibt deshalb unkomprimiert;
die übrigen geeigneten Antworten können komprimiert werden.

## Prüfungen und GitHub Actions

Die Abhängigkeiten mit dem versionierten Lockfile installieren:

```powershell
pnpm install --frozen-lockfile
```

Die TypeScript-Konfiguration übernimmt die strengen Prüfungen aus der Dozentenvorlage
(`@tsconfig/strictest` und `@tsconfig/node-ts`) als explizite Optionen. Dazu gehören
geprüfte Array-Zugriffe, genaue optionale Eigenschaften und das Erkennen unbenutzten Codes.
Die Node.js-24-Konfiguration unseres Projekts bleibt erhalten.

Diese Prüfungen benötigen keine laufenden Dienste:

| Befehl | Prüfung |
|---|---|
| `pnpm fmt:check` | Einheitliche Formatierung mit Oxfmt |
| `pnpm lint` | Statische Codeanalyse mit Oxlint |
| `pnpm typecheck` | TypeScript-Typprüfung einschließlich der Tests |
| `pnpm build` | Übersetzung des Appservers nach `dist` |
| `pnpm test` | REST-/GraphQL-Validierung, Tokenprüfung und Berechtigungsfehler mit Vitest |

Oxlint verwendet `oxlint.config.mts`. Aktiv sind die Kategorien `correctness` und
`suspicious` sowie die dort ergänzten Regeln, beispielsweise für geschweifte Klammern
und Typimporte. Oxfmt verwendet `oxfmt.config.mts`; Markdown-Dateien, bestehende
Migrationen, der Keycloak-Export und das Lockfile sind von der Formatierung ausgenommen.

Automatische Korrekturen und Formatierung ausführen:

```powershell
pnpm lint:fix
pnpm fmt
```

Anschließend die Änderungen mit `git diff` ansehen und `pnpm lint` sowie
`pnpm fmt:check` erneut ausführen.

`pnpm test:db` prüft Relationen, Eigentümerschaft sowie REST- und GraphQL-Zugriffe mit
PostgreSQL. Dafür `DATABASE_URL` in der aktuellen Shell auf eine separate Testdatenbank
setzen, zuerst `pnpm db:migrate` und danach `pnpm test:db` ausführen.
Die Tests legen eigene Datensätze an und löschen sie wieder. Ein laufender Appserver
oder Keycloak ist für diese Tests nicht erforderlich; die HTTP-Aufrufe laufen innerhalb
der Hono-App.

`pnpm test:http` verwendet Node-`fetch` gegen den laufenden Appserver und einen frisch
importierten Keycloak-Realm. Mit den Testkonten `veranstalter-a` und `veranstalter-b`
prüft der Test, dass ein anderer Veranstalter die Veranstaltung weder per REST ändern
oder löschen noch per GraphQL löschen kann. Der Eigentümer löscht den Testdatensatz.

Der Workflow `.github/workflows/ci.yml` läuft bei Pushes und Pull Requests. Er verwendet
Node.js 24 und die in `package.json` festgelegte pnpm-Version, installiert mit
`--frozen-lockfile` und führt die fünf Prüfungen aus der Tabelle aus. Für Migrationen
und `pnpm test:db` stellt er eine eigene PostgreSQL-Instanz bereit.

Keycloak importiert den Realm `veranstaltung`, während die CI die Abhängigkeiten installiert,
die API baut und die bestehenden Tests ausführt. Danach startet die CI die gebaute API.
Nach `pnpm test:http` verwendet `pnpm test:bruno:login` die
Beispielkonten aus `extras/bruno/veranstaltung/.env.example` und prüft Anmeldung, REST, GraphQL sowie
Schreibzugriffe mit und ohne Veranstalterrolle. Schlägt eine Prüfung fehl, schlägt der
CI-Job fehl. Im Fehlerfall erscheinen die API-Logs im HTTP- und Bruno-Schritt.
Beim Entfernen des Testcontainers gibt die CI die Keycloak-Logs aus.

## Bruno

Die Collection liegt wie `extras/bruno/buch` in der Dozentenvorlage unter
`extras/bruno/veranstaltung`. Die Requests verwenden die API-Verträge und
Testdaten unseres Projekts. Die Bruno-CLI 4.4.0 ist als Entwicklungsabhängigkeit
festgelegt und wird mit `pnpm install --frozen-lockfile` installiert.

Starte PostgreSQL, Keycloak und die API wie unter **Lokal mit Keycloak anmelden**
beschrieben. Melde dich als Veranstalter über den Gerätefluss an. In derselben
PowerShell steht danach `$token.access_token` zur Verfügung:

```powershell
$env:BRUNO_ACCESS_TOKEN = $token.access_token
pnpm test:bruno
Remove-Item Env:BRUNO_ACCESS_TOKEN
```

Lass `BRUNO_ACCESS_TOKEN` in der Bruno-`.env` dafür auskommentiert. Bruno CLI
liest einen dort gesetzten Wert mit Vorrang, auch wenn er leer ist.

Die Umgebung `veranstaltung` verwendet `http://127.0.0.1:3000`. Eine andere Adresse kann
beim CLI-Aufruf mitgegeben werden:

```powershell
pnpm test:bruno --env-var baseUrl=http://127.0.0.1:3001
```

Für die Bruno-Oberfläche **Open Collection** wählen, den Ordner `extras/bruno/veranstaltung`
öffnen und die Umgebung `veranstaltung` auswählen. Die Collection verwendet wie die
aktuelle Vorlage `opencollection.yml`, `folder.yml` und YAML-Requests. Die Adresse steht in
`environments/veranstaltung.yml`. Kopiere die Vorlage für die lokalen Testkonten:

```powershell
Copy-Item extras/bruno/veranstaltung/.env.example extras/bruno/veranstaltung/.env
```

Diese `.env` wird von Git ignoriert. Für einen direkten Testlauf mit einem bereits
ausgestellten Token kannst du dort `BRUNO_ACCESS_TOKEN` setzen.
Die Verwendung von Prozessvariablen entspricht der
[Bruno-Dokumentation](https://docs.usebruno.com/variables/process-env).

`BRUNO_USERNAME` und `BRUNO_PASSWORD` sind für `veranstalter-a` vorbelegt.
Dieses Testkonto entspricht der Bezeichnung **admin** in den Bruno-Requests.
`BRUNO_USER_USERNAME` und `BRUNO_USER_PASSWORD` sind für das Testkonto `user`
ohne Veranstalterrolle vorbelegt.
Beim vorinstallierten öffentlichen Client `veranstaltungs-cli` bleibt
`BRUNO_CLIENT_SECRET` leer. Die BASIC-Variante sendet die Client-ID im Basic-Header;
der öffentliche Client benötigt kein Client-Secret.

Der Realm-Import aktiviert jetzt zusätzlich **Direct Access Grants** für den
Passwort-Login wie in der Vorlage. Bei einem bereits vorhandenen Realm unter
**Clients → veranstaltungs-cli → Settings → Capability config** die Option
**Direct access grants** einschalten und speichern. Ein Container-Neustart
importiert einen bestehenden Realm nicht erneut. Dafür keine Nutzer oder Volumes
löschen. Der bisherige Gerätefluss bleibt ebenfalls aktiviert.
Siehe [Keycloak: Direct Access Grants](https://www.keycloak.org/docs/latest/server_admin/index.html).

Die Ordner entsprechen den passenden Bereichen der Vorlage:

- `Admin/Health` und `Admin/Prometheus`: Health, Liveness, Readiness und HTTP-Metriken.
- `Keycloak`: die sieben Token-Requests wie in der Vorlage; zusätzlich der optionale
  Unterordner `Gerätefluss`.
- `REST`: Token, Neuanlegen Bearer Token, Suche mit Queryparameter, Suche mit ID, Ändern,
  Ort und Tickets über die REST-Endpunkte sowie Löschen.
- `GraphQL/Query` und `GraphQL/Mutation Veranstalter`: öffentliche Suche und
  CRUD-Ablauf mit Veranstalterrolle.
- `GraphQL/Mutation user`: Schreibversuch mit gültigem Token ohne Veranstalterrolle.

`pnpm test:bruno` führt die 58 Requests unter `Admin`, `REST` und `GraphQL` mit einem
bereits vorhandenen Token aus. Der als `login` markierte Ordner `REST/Token` wird
dabei ebenso übersprungen wie die mit `user-token` markierten Schreibversuche ohne
Veranstalterrolle. Diese Fälle laufen im Passwort-Login-Test.
Die Reihenfolge der REST-Unterordner erhält den vollständigen Lebenszyklus einer
eigenen Veranstaltung. Für den Admin-Metrikrequest muss `METRICS_ENABLED=true` sein.
Der Anlege-Request erzeugt zusätzlich das eindeutige Schlagwort `restSearchTag`.
Die folgenden Suchbeispiele verwenden es, um ihre eigene Testveranstaltung auch
bei vorhandenen Daten zuverlässig zu finden. Deshalb zuerst **Neue Veranstaltung**
senden und anschließend die Suchordner ausführen.

Die zusätzlichen REST-Beispiele orientieren sich an der Dozentenvorlage und prüfen
Titel, Kategorie, Zeitpunkt, Schlagwort, kombinierte Filter und Seitennavigation.
Weitere Fälle zeigen ungültige Suchparameter und IDs, fehlende Einträge, `ETag`,
ein nicht unterstütztes Antwortformat sowie Fehler beim Anlegen, Ändern und Löschen.
Dabei gilt der Vertrag unserer API: ungültige IDs liefern `400`, fehlende Einträge
`404`, unbekannte Suchparameter werden ignoriert und ungültige Seitenwerte fallen
auf die Standardwerte zurück. Ein JSON-Text statt eines Objekts ergibt `422`,
ein falscher `Content-Type` beim Schreiben `415`.

Am 02.12.2026 bestanden nach dieser Erweiterung alle 58 Standard-Requests und
alle 72 Requests einschließlich Login gegen einen isolierten echten Keycloak 26.8.2
und eine frische PostgreSQL-Datenbank. Nach beiden Läufen waren keine Veranstaltungen
der Tests mehr vorhanden. Die persönliche Bruno-Umgebung blieb unverändert;
geprüft wurde mit der CLI und einer separaten Testumgebung.
Direkt unter `Keycloak` liegen wie im Screenshot der Vorlage:

1. `New Access Token "admin"`
2. `New Access Token "admin" BASIC Authentication`
3. `New Access Token "user"`
4. `New Access Token Invalid Password`
5. `New Access Token Invalid Username`
6. `openid-configuration`
7. `Refresh Access Token`

Nach einem erfolgreichen admin-Tokenabruf lassen sich `REST` und `GraphQL` im selben
Bruno-Fenster ausführen. Das Token wird automatisch als `accessToken` übernommen.
Die user-Anmeldung speichert ihr Token separat als `userAccessToken`. Die
Schreibversuche mit diesem Token erwarten `403` bei REST und `FORBIDDEN` bei
GraphQL. Die beiden Anmeldefehler erwarten bei Keycloak `400` mit `invalid_grant`.
Refresh verwendet das letzte Veranstalter-Refresh-Token. Benutzerkennungen, Passwörter
und Tokens werden nicht in die Collection-Dateien oder in Logs geschrieben.

Mit ausgefüllten Zugangsdaten führt dieser zusätzliche Befehl alle 78 Requests in
einem gemeinsamen Lauf aus; die Tokenübernahme erfolgt innerhalb dieses Prozesses:

```powershell
pnpm test:bruno:login
```

Unter `REST/Token` stehen wie in der Vorlage **Token admin**, **Token "user"**,
die beiden Fälle mit falschem Benutzernamen beziehungsweise Passwort und
**Token ohne Benutzerkennung**. Diese Requests verwenden `QUERY /auth/token`
mit einem JSON-Body aus `username` und `password`. Der Appserver reicht die
Anmeldung an Keycloak weiter und liefert das Token oder bei ungültigen Eingaben,
abgelehnter Anmeldung und nicht erreichbarem Keycloak `401` mit Problem Details.
Die erfolgreich gelesenen Tokens werden wie beim direkten Keycloak-Aufruf in
Laufzeitvariablen gespeichert. Tokenantworten setzen `Cache-Control: no-store`.

Der Token-Service nutzt die vorhandene OIDC-Konfiguration des Servers. Der Client
ist standardmäßig `veranstaltungs-cli`; `OIDC_CLIENT_ID` überschreibt diesen Wert.
Bei einem vertraulichen Client `OIDC_CLIENT_SECRET` ausschließlich in der lokalen
Server-`.env` setzen. Der vorinstallierte öffentliche Client benötigt kein Secret.
Der Ordner `REST/Token` läuft vor den übrigen REST-Requests, damit sein
Veranstalter-Token für die folgenden Schreibzugriffe verwendet wird.

Der erweiterte Lauf mit allen 38 Requests wurde am 02.12.2026 gegen einen
isolierten echten Keycloak 26.8.2 und eine frische PostgreSQL-Datenbank geprüft.
Beide erfolgreichen REST-Tokenabrufe und alle drei REST-Fehlerfälle bestanden;
anschließend funktionierten die CRUD-Zugriffe mit dem über die API erhaltenen Token.
Zusätzlich wurden Docker-Build und `QUERY /auth/token` über echtes HTTP unter
Node.js 24.23.0 geprüft. Die vorhandene persönliche Bruno-Umgebung wurde für diese
Prüfung durch eine separate Testumgebung ersetzt und blieb unverändert.

Der optionale Ordner `Keycloak/Gerätefluss` ist als `manuell` markiert und wird dabei
übersprungen. Für diesen Ablauf nach **Geräteanmeldung starten** die
`verification_uri_complete` im Browser öffnen und anmelden. Erst danach **Access Token
abrufen** senden. Bei `authorization_pending` mindestens das genannte `interval`
abwarten. Auch dieser Ablauf speichert Tokens nur in temporären Laufzeitvariablen.

Die bestehenden 23 Prüfungen für öffentliche Abfragen, fehlende Anmeldung, CRUD,
Orte und Tickets, Validierungsfehler sowie ETags und Versionskonflikte sind erhalten.
IDs und Versionen werden ausschließlich als temporäre Laufzeitvariablen übernommen.
Beim manuellen Ausführen zuerst den Anlege-Request senden und die Unterordner in
ihrer Reihenfolge ausführen. Beide CRUD-Abläufe räumen ihre eigenen Veranstaltungen
am Ende auf. Der CLI-Lauf stoppt beim ersten Fehler; bei einem Abbruch können
Testdatensätze zurückbleiben. Ein abgelaufenes Token erfordert eine neue Anmeldung.

Am 01.12.2026 wurde die damalige Collection mit 23 Requests nach dem Vorlagenabgleich mit dem
Bruno-CLI-Runner, einem laufenden HTTP-Appserver und frischer PostgreSQL-Datenbank
erneut geprüft. Alle 23 Requests bestanden mit einem echten Keycloak-Access-Token
aus dem Gerätefluss. Die API verifizierte das Token über den JWKS-Endpunkt des
isolierten Keycloak-Servers. Die Bruno-Oberfläche wurde nicht geöffnet.

Nach der Umstellung auf das YAML-Format wurden alle 26 API-Requests erneut mit
frischer PostgreSQL-Datenbank und einem Test-Verifier geprüft. Die vier
Keycloak-Requests wurden separat gegen einen simulierten OIDC-Anbieter geprüft,
einschließlich der Übernahme von Gerätecode, Access-Token und Refresh-Token zwischen
den Requests. Das ist eine Prüfung der Collection und ersetzt die oben beschriebene
Browserbestätigung beim echten Gerätefluss nicht. Nach dem Lauf waren keine
Testveranstaltungen mehr vorhanden; Testcontainer und Testvolume wurden entfernt.

Am 02.12.2026 bestanden zusätzlich alle 33 Requests des Passwort-Login-Laufs gegen
einen isolierten echten Keycloak 26.8.2, frische PostgreSQL-Datenbank und den
übersetzten Appserver. Geprüft wurden beide erfolgreichen Veranstalter-Anmeldungen
(Formular und BASIC), die Nutzer-Anmeldung ohne Veranstalterrolle, beide
`invalid_grant`-Fehlerfälle, OIDC-Konfiguration, Refresh und anschließend die
vollständigen API-Abläufe. Die API verifizierte die echten Tokens über JWKS;
der Nutzer ohne Veranstalterrolle erhielt `403` beziehungsweise `FORBIDDEN`.
Es blieben keine Testveranstaltungen zurück. Die temporären Nutzer, Zugangsdaten,
Container und das Testvolume wurden entfernt.

## Lasttest mit Grafana k6

`test/lasttest/script.ts` folgt dem Aufbau der gleichnamigen Datei der Dozentenvorlage:
getrennte Szenarien mit `ramping-vus`, Einrichtung mit `setup`, Prüfungen und Denkzeit
zwischen den Iterationen. Das Skript verwendet die integrierten k6-Checks und
[Thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/), damit fehlgeschlagene
Prüfungen oder überschrittene Grenzwerte auch einen fehlerhaften Prozessstatus ergeben.
Die k6-Typdefinition ist installiert; `pnpm typecheck` prüft das Skript mit.
Die k6-Anwendung muss zusätzlich installiert und im `PATH` erreichbar sein
([Installation](https://grafana.com/docs/k6/latest/set-up/install-k6/)).

| Szenario | Virtuelle Nutzer bei voller Last |
|---|---:|
| Veranstaltung nach ID lesen | 2 |
| Veranstaltung mit `If-None-Match` lesen | 2 |
| Veranstaltungen nach Titel und Schlagwort suchen | 5 |
| GraphQL-Veranstaltungssuche | 3 |
| REST-Veranstaltung anlegen, mit `If-Match` ändern und löschen | 1 |

Alle Szenarien laufen gleichzeitig: 5 Sekunden Lastaufbau, 22 Sekunden konstante Last,
3 Sekunden Lastabbau, jeweils eine Sekunde Denkzeit pro Iteration. Laufende Iterationen
dürfen anschließend noch abschließen. Das Maximum liegt bei 13 virtuellen Nutzern.
Zielwerte sind p95 der HTTP-Anfragedauer unter 500 ms, weniger als 1 % HTTP-Fehler
und 100 % erfolgreiche fachliche Checks. GraphQL-Fehler werden auch bei HTTP 200 erkannt.

Verwende eine separate lokale Testdatenbank, starte die API und Keycloak wie unten
beschrieben und melde dich mit einem lokalen Test-Veranstalter an. Dessen Token
muss für den gesamten Test gültig sein. In derselben PowerShell:

```powershell
$env:K6_BASE_URL = 'http://127.0.0.1:3000'
$env:K6_ACCESS_TOKEN = $token.access_token
pnpm k6
Remove-Item Env:K6_ACCESS_TOKEN
Remove-Item Env:K6_BASE_URL
```

`K6_BASE_URL` akzeptiert ausschließlich `localhost` und `127.0.0.1`; eine Produktions-
oder Teamdatenbank darf auch hinter diesen Adressen nicht verwendet werden. Der Test
setzt keine Datenbank zurück. `setup` legt eine eigene Leseveranstaltung an, `teardown`
löscht sie wieder. Der Schreibzyklus verwendet pro Iteration eine weitere eigene
Veranstaltung und löscht sie im `finally`-Block. Bei einem harten Prozessabbruch oder
abgelaufenen Token können Testdatensätze zurückbleiben.

Lokaler Abschlusslauf am 01.12.2026 mit k6 2.3.0, Node.js 26.13.0, PostgreSQL 17 und
Keycloak 26.8.2 in temporären Containern; der übersetzte HTTP-Appserver lief nativ auf
Windows. Verwendet wurde ein echtes Keycloak-Access-Token aus dem Gerätefluss.
Die API prüfte Signatur, Claims und Rolle mit dem regulären Verifier und dessen
JWKS-Cache. Der Tokenabruf erfolgte vor dem Lasttest und ist nicht Teil der Latenzmessung.

| Messwert | Ergebnis | Ziel |
|---|---:|---:|
| HTTP-Aufrufe | 390 | – |
| HTTP-Anfragedauer p95 | 9,38 ms | unter 500 ms |
| HTTP-Anfragedauer durchschnittlich | 6,05 ms | – |
| HTTP-Fehlerrate | 0 % | unter 1 % |
| Fachliche Checks | 729 von 729 erfolgreich | 100 % |

Nach dem Test waren alle angelegten Veranstaltungen entfernt. Die Messung mit kleiner,
frischer Datenbank und geringer Last ist ein reproduzierbarer Einstieg, keine Aussage
über Produktionskapazität, große Datenbestände oder das Verhalten über längere Zeit.
Der Lasttest wird separat gestartet und ist kein Bestandteil des normalen CI-Laufs.

## Monitoring mit Prometheus und Grafana

### Demo mit Keycloak und lokalem Appserver

Verwende Docker Desktop und den freien API-Port 3000. Setze die
[Keycloak- und Datenbankwerte](#lokal-mit-keycloak-anmelden) in der lokalen
`.env` und ergänze `METRICS_ENABLED=true`. Wenn noch ein API-Container aus
einem früheren Monitoring-Start Port 3000 belegt, stoppe zuerst diesen Container.

```powershell
docker compose --profile monitoring stop app
docker compose --profile oidc up -d --wait postgres keycloak
curl.exe -fsS --retry 30 --retry-all-errors --retry-delay 2 -o NUL http://127.0.0.1:8080/realms/veranstaltung/.well-known/openid-configuration
pnpm db:migrate
pnpm dev
```

Starte in einem zweiten Terminal im Projektstamm die Monitoring-Dienste.
Die Compose-Datei für den Hostbetrieb lässt Prometheus die API auf dem Host abfragen.

```powershell
docker compose -f compose.monitoring-host.yml --profile monitoring up -d --wait prometheus grafana
Invoke-WebRequest http://127.0.0.1:3000/metrics
```

Öffne [Prometheus Targets](http://127.0.0.1:9090/targets) und prüfe nach einem
Scrape-Intervall, dass `host.docker.internal:3000` für `veranstaltungs-api`
als `UP` erscheint. Führe `pnpm test:bruno:login` mit der lokalen
Bruno-Umgebung aus, um Anmeldung und geschützte Schreibzugriffe zu prüfen.
Erzeuge weitere Anfragen mit folgendem Befehl.

```powershell
1..15 | ForEach-Object {
  Invoke-RestMethod http://127.0.0.1:3000/veranstaltungen | Out-Null
  Start-Sleep -Seconds 1
}
```

Öffne das [Grafana-Dashboard](http://127.0.0.1:3001/d/veranstaltungs-api/veranstaltungs-api)
und prüfe **Anfragen pro Sekunde** für den aktuellen Zeitraum. Die Prometheus-Abfrage
`sum(veranstaltung_http_requests_total{route="/veranstaltungen",method="GET"})`
zeigt den zugehörigen Zähler. Die Host-API muss aus Docker erreichbar sein.
Verwende diesen lokalen Demoaufbau in einem privaten Entwicklungsnetz.

```powershell
docker compose -f compose.monitoring-host.yml --profile monitoring stop prometheus grafana
```

### Monitoring mit Appserver im Compose-Netz

Das Compose-Profil `monitoring` startet PostgreSQL, Migrationen, die API,
Prometheus und Grafana. Setze `DOCKER_DATABASE_URL` in `.env` wie im Abschnitt
[Appserver mit Docker Compose](#appserver-und-postgresql-mit-docker-compose) beschrieben.
In der lokalen `.env` kann `GRAFANA_ADMIN_PASSWORD`
vor dem ersten Start gesetzt werden. Grafana übernimmt diesen Wert beim
Anlegen des Admin-Kontos im Grafana-Volume.

```powershell
docker compose --profile monitoring up -d --build --wait
```

1. [Grafana auf Port 3001](http://127.0.0.1:3001/d/veranstaltungs-api/veranstaltungs-api)
   öffnen und als `admin` mit dem gesetzten Passwort anmelden. Ohne gesetztes
   Passwort gilt beim ersten Start `admin`.
2. Auf [Prometheus Targets](http://127.0.0.1:9090/targets) prüfen, ob das Ziel
   `veranstaltungs-api` als `UP` angezeigt wird.
3. Wiederholt `Invoke-RestMethod http://127.0.0.1:3000/veranstaltungen` ausführen
   und einige Sekunden warten. Das Dashboard zeigt die Erreichbarkeit aus
   Prometheus, Anfragen pro Sekunde, Statusklassen, HTTP-Serverfehler und p95
   der Antwortzeit je Route.

`GRAFANA_PORT` und `PROMETHEUS_PORT` ändern die Host-Ports. Beide Oberflächen
sind nur über Loopback am Host erreichbar. Prometheus ruft alle fünf Sekunden
`http://app:3000/metrics` im Compose-Netz ab. Compose aktiviert die Metriken
standardmäßig. Beim Start auf dem Host aktiviert `METRICS_ENABLED=true` den
Endpunkt. Bei veröffentlichten APIs den Zugriff auf `/metrics` am Proxy auf
Prometheus beschränken oder die Metriken deaktivieren.

Die Metriken verwenden registrierte Routenmuster und enthalten keine konkreten
IDs, Query-Parameter oder Zugangsdaten. `/metrics` und `/health` gehen nicht in
die Diagramme für Anfragen und Antwortzeiten ein. Die Statusklassen beziehen
sich auf HTTP. GraphQL-Fehler im Antwortkörper bei HTTP 200 stehen in den Pino-Logs.

```powershell
docker compose --profile monitoring down
```

Prometheus-Daten und Grafana-Einstellungen bleiben in ihren benannten Volumes
erhalten. Datenquelle und Dashboard werden aus `extras/compose/prometheus-grafana/` provisioniert.

## Pino-Logging

Wie in der Dozentenvorlage liegen `getLogger`, Request-Middleware und Zeitmessung
unter `src/logger`. Pino schreibt JSON-Zeilen nach stdout, damit lokale Ausführung
und Docker dieselben strukturierten Logs verwenden. Statt der Datei- und
Pretty-Transports der Vorlage nutzen wir die vorhandene Konsolenausgabe.

`LOG_LEVEL` steuert die Mindeststufe, standardmäßig `info`. Unterstützt werden
`trace`, `debug`, `info`, `warn`, `error`, `fatal` und `silent`. Die Einstellung
steht in `.env.example` und wird beim Compose-Appcontainer weitergegeben.

Jede HTTP-Anfrage erhält eine neue serverseitige UUID im Header `X-Request-Id`.
Mit dieser ID lassen sich die Einträge einer Anfrage zusammenführen. Eingehende
Request-IDs werden nicht übernommen. Die Abschlussmeldung enthält HTTP-Methode,
Routenmuster, Status und Dauer in Millisekunden. Bei `debug` erscheint zusätzlich
der Beginn der Anfrage. Der Start des Appservers protokolliert Port und Node-Version.

Geloggte Daten sind ausdrücklich ausgewählt: keine Authorization- oder Cookie-Header,
keine Query-Parameter, Pfadwerte, Request-Bodies, GraphQL-Variablen, Tokens oder Passwörter.
Bei unerwarteten REST-Fehlern werden nur Fehlertyp und gegebenenfalls Fehlercode
erfasst, keine Fehlermeldung, SQL-Abfrage oder verschachtelte Ursache. GraphQL-Fehler
werden mit ihrer Anzahl und derselben Request-ID protokolliert; der eigene
Yoga-Logger ist zugunsten dieses gemeinsamen Pino-Loggings deaktiviert.

```powershell
docker compose --profile app logs -f app
```

Ein automatisierter Test prüft die JSON-Ausgabe für REST- und GraphQL-Fehler,
unterschiedliche Request-IDs, Laufzeiten und den Ausschluss sensibler Testwerte
aus Headern, URL, Body und Fehlermeldungen. Zusätzlich wurden Image-Build, Start
und JSON-Logs unter Node.js 24 im isolierten Compose-Appcontainer geprüft:
Request-IDs und Status stimmten überein, sensible Testwerte fehlten in den Logs.
Die Abhängigkeitsprüfung ist im folgenden Abschnitt beschrieben.

## OWASP Dependency Check

Wie die Dozentenvorlage verwendet das Projekt einen Starter unter
`scripts/dependency-check.mts`. Er startet das offizielle Image
`owasp/dependency-check:13.0.0`; Docker muss laufen, eine lokale Java-Installation
ist nicht erforderlich. Der Scan benötigt eine Internetverbindung. Start:

```powershell
pnpm dependency-check
```

Der [Pnpm Audit Analyzer](https://dependency-check.github.io/DependencyCheck/analyzers/index.html)
prüft das bestehende `pnpm-lock.yaml` einschließlich Entwicklungsabhängigkeiten.
Der Starter kopiert nur `package.json`, `pnpm-lock.yaml` und `pnpm-workspace.yaml`
in den ignorierten Berichtsordner und bindet diese Kopien lesend in den Container ein.
Quellcode, `.env`, Zugangsdaten und die laufende Datenbank werden nicht eingebunden.
Eine zusätzliche npm-Installation oder ein zweites Lockfile sind nicht nötig.

Ohne API-Key verwendet der Starter den öffentlichen NVD-Datenfeed des OWASP-Projekts.
Das umgeht den [bestätigten Fehler von Version 13.0.0 bei einem leeren API-Key](https://github.com/dependency-check/DependencyCheck/issues/8715).
Der erste Datenabgleich lädt den vollständigen Bestand; das eigene Docker-Volume
`veranstaltung_dependency_check_13_data` bleibt anschließend als Cache erhalten.
Folgeläufe prüfen wieder auf Aktualisierungen und verwenden innerhalb der
Gültigkeitsfrist den Cache. Der Bericht zeigt unter `scanInfo.dataSource`, wann
die Quelldaten zuletzt geprüft und geändert wurden.

Optional kann ein eigener NVD-API-Key als lokale Umgebungsvariable `NVD_API_KEY`
gesetzt werden. Dann verwendet der Scan die NVD-API. Der Starter reicht nur den
Variablennamen an Docker weiter; der Schlüssel wird im Container in eine temporäre
Properties-Datei geschrieben und nicht als Kommandoargument ausgegeben. Ohne Key
ist keine zusätzliche Konfiguration nötig. Sonatype OSS Index ist deaktiviert,
weil dafür zusätzliche Zugangsdaten erforderlich wären; RetireJS ist deaktiviert,
weil nur das Lockfile und keine JavaScript-Bundles gescannt werden.

Die aktuellen Berichte liegen unter:

- `reports/dependency-check/dependency-check-report.html` für die Ansicht im Browser.
- `reports/dependency-check/dependency-check-report.json` für die maschinelle Auswertung.

Vor einem Lauf werden die beiden alten Berichte entfernt. Fehlt danach ein
auswertbarer JSON-Bericht, ist die Prüfung fehlgeschlagen. `reports/` ist von Git
ausgeschlossen. Das Scan-Volume ist kein Anwendungs- oder Datenbankvolume und wird
nicht mit den Compose-Diensten entfernt.

Der Prozess schlägt bei CVSS ab 7 sowie Registry-Einstufung `high` oder `critical`
fehl. Die zusätzliche Auswertung der Schweregrade ist nötig, weil nicht jede
Registry-Meldung einen numerischen CVSS-Wert enthält. Auch Update-, Netzwerk- und
Analysefehler bleiben Fehler; sie werden nicht als erfolgreicher Scan gewertet.
Dieser gesonderte Sicherheitscheck ist kein Bestandteil des normalen CI-Workflows.

Am 28.11.2026 wurden der vollständige Erstlauf ohne API-Key und ein Folgelauf mit
Cache geprüft. Beide erzeugten HTML und JSON. Vor den Sicherheitsupdates wurden
7 Hinweise (2 high und 5 moderate) mit Exitcode 15 gemeldet. Nach den folgenden
Updates melden **`pnpm audit --json` und `pnpm dependency-check` jeweils 0 bekannte
Sicherheitslücken und Exitcode 0**. Der verwendete NVD-Datenstand war vom 27.11.2026.

| Paket | Vorher | Nachher | Behobene Advisory |
|---|---|---|---|
| `zod` | 4.1.12 | 4.6.7 | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |
| `@faker-js/faker` | 9.9.0 | 10.6.0 | [GHSA-qxc2-j82w-r537](https://github.com/advisories/GHSA-qxc2-j82w-r537) |
| `@hono/node-server` | 1.19.19 | 2.1.11 | [GHSA-rmxm-3fg6-px4f](https://github.com/advisories/GHSA-rmxm-3fg6-px4f) |
| `csv-parse` | 5.6.0 | 7.0.3 | [GHSA-8cw4-87c7-c6xx](https://github.com/advisories/GHSA-8cw4-87c7-c6xx) |
| `glob` | 10.5.0 | 14.0.6 | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) |
| `minimatch` | 9.0.9 | 11.0.9 | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) |
| `uuid` | 10.0.0 | 11.1.1 | [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) |

Zod und der Hono-Node-Adapter wurden direkt in `package.json` aktualisiert.
Für die indirekten Bruno-Abhängigkeiten stehen vier auf ihre jeweiligen Elternpakete
begrenzte `overrides` in `pnpm-workspace.yaml`; die neue Glob-Version bringt bereits
die korrigierte Minimatch-Version mit. UUID bleibt auf der korrigierten Version 11.1.1
mit CommonJS-Unterstützung. Bei zukünftigen Bruno-Updates diese Vorgaben neu bewerten
und nach einem passenden Upstream-Fix entfernen. Es werden keine Advisories unterdrückt.

Nach den Updates bestanden Typprüfung, Lint, Build, 10 Unit-Tests, der Datenbank-
Integrationstest und alle 23 Bruno-Requests mit simuliertem Login. Zusätzlich wurden
Brunos CSV-Parser, UUID-Erzeugung, Faker/gRPC-Beispieldaten und das Zusammenwirken von
Rimraf, Glob und Minimatch mit eigenen temporären Testdateien geprüft. Das Docker-Image
wurde unter Node.js 24 neu gebaut und mit REST-/GraphQL-Abfragen getestet.

Bei neuen Funden zur Auswertung die
Advisory-ID, betroffene Funktion und den Abhängigkeitspfad prüfen, beispielsweise
mit `pnpm why zod` und `pnpm audit --json`. Der Analyzer-Bericht enthält nicht bei
jedem indirekten Paket die installierte Version; dafür das Lockfile und die
pnpm-Ausgabe hinzuziehen. Beim reinen Lockfile-Scan erzeugt der Pnpm Audit Analyzer
keine vollständige Paketinventarliste: Ohne Funde kann der Bericht auch null
Abhängigkeiten anzeigen. Die Paketanzahl steht ergänzend in `pnpm audit --json`.
Updates anschließend gezielt durchführen und die
Projektprüfungen sowie den Scan erneut starten. Ein Scan ohne Hinweise ist eine
Momentaufnahme anhand der verfügbaren Daten und ersetzt keine spätere Wiederholung.

## Datenmodell

- `Veranstaltung`: Titel, Datum, Kategorie als Enum, Schlagwörter als JSON-Array, Preis und Veranstalter-ID aus dem OIDC-Token.
- `Ort`: pro Veranstaltung höchstens ein Ort; die eindeutige Veranstaltungs-ID sichert die 1:1-Beziehung.
- `Ticket`: beliebig viele Tickets pro Veranstaltung (1:n).

Veranstaltungsstarts werden als Zeitpunkte gespeichert. Bisherige Kalendertage werden als
Mitternacht UTC übernommen. Der Audit-Wert `aktualisiert` wird bei Drizzle-Updates automatisch gesetzt.

## REST-API

Lesezugriffe sind öffentlich. Schreibzugriffe benötigen `Authorization: Bearer <access-token>`.
Setze dazu `OIDC_ISSUER`, `OIDC_AUDIENCE` und `OIDC_JWKS_URL` gemeinsam.
Der Verifier erwartet ein Keycloak-Access-Token mit RS256, API-Audience und der Realm-Rolle
`veranstalter`. Die Veranstalter-ID stammt aus `sub`. In regulären Umgebungen verwenden
Issuer und JWKS HTTPS.
Ohne OIDC-Konfiguration sind Schreibzugriffe deaktiviert.

| Methode | URL | Erfolg |
|---|---|---|
| GET | `/veranstaltungen` | 200, Seite mit `content` und `page` |
| POST | `/veranstaltungen` | 201 mit Location |
| GET, PUT, DELETE | `/veranstaltungen/:id` | 200, 204, 204 |
| GET, PUT, DELETE | `/veranstaltungen/:id/ort` | 200, 201 beim Anlegen oder 204 beim Ersetzen, 204 |
| GET, POST | `/veranstaltungen/:id/tickets` | 200, 201 mit Location |
| GET, PUT, DELETE | `/veranstaltungen/:id/tickets/:ticketId` | 200, 204, 204 |

Die Veranstaltungssuche unterstützt wie die Dozentenvorlage `page` (erste Seite: 1)
und `size` (Standard 5, maximal 100). Fehlende oder ungültige Werte verwenden die
Standardwerte; ein Offset außerhalb des PostgreSQL-Integerbereichs führt zur ersten Seite.
Die Antwort enthält `content` und `page` mit `number` (ab 0), `size`, `totalElements`
und `totalPages`. Die Trefferzahl berücksichtigt alle Suchfilter, auch bei einer leeren Seite.
Veranstaltungen lassen sich nach `q` (Titel), `kategorie`, `ab` (Zeitpunkt) und
`schlagwort` filtern. Beispiel: `GET /veranstaltungen?kategorie=KONZERT&q=Jazz&page=1&size=10`.
Die bisherigen Parameter `limit` und `offset` werden für diese REST-Suche durch `size`
und `page` ersetzt. Ticketlisten verwenden weiterhin `limit` (Standard 20, maximal 100)
und `offset` (Standard 0) und liefern ein Array.

POST und PUT erwarten `Content-Type: application/json`. PUT ersetzt die bearbeitbaren Felder.
Erfolgreiche Schreibzugriffe liefern keinen Antwortkörper. Beim Anlegen verweist der
absolute `Location`-Header auf die neue Ressource. Deren Daten können anschließend mit
GET abgerufen werden. Aktualisierungen liefern 204; das erstmalige Anlegen eines Orts
per PUT liefert 201 mit `Location`.
Beim Anlegen, Lesen und Aktualisieren einer einzelnen Veranstaltung liefert REST deren `ETag`.
Für `PUT /veranstaltungen/:id` muss der Client den zuletzt gelesenen ETag als `If-Match`
mitsenden, zum Beispiel `If-Match: "0"`. Ein fehlender Header ergibt 428, ein ungültiger
Wert 400 und eine veraltete Version 412. Nach einem Konflikt die Veranstaltung erneut laden.

Bei `GET /veranstaltungen/:id` kann der Client den zuletzt erhaltenen ETag mit
`If-None-Match` mitsenden. Bei Übereinstimmung antwortet die API mit 304 ohne Body und
dem aktuellen ETag; bei einer Änderung mit 200 und den neuen Daten. Auch schwache Tags
wie `W/"0"`, eine Liste von ETags und `*` für eine vorhandene Veranstaltung werden
berücksichtigt, entsprechend [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.2).

Beispielkörper für eine Veranstaltung, einen Ort und ein Ticket:

```json
{"titel":"Jazzabend","datum":"2027-02-01T19:00:00+01:00","kategorie":"KONZERT","preis":"12.50","schlagwoerter":["jazz"]}
```

```json
{"name":"Stadthalle","strasse":"Markt 1","plz":"12345","stadt":"Beispielstadt"}
```

```json
{"bezeichnung":"Standard","preis":"12.50","kontingent":25,"aktiv":true}
```

Die GET-Antwort einer Veranstaltung ergänzt beispielsweise `"id":1`, `"version":0`, `"veranstalterId":"user-42"`,
`"erstellt":"2027-01-02T10:00:00.000Z"` und `"aktualisiert":"2027-01-02T10:00:00.000Z"`.
Zeitpunkte werden in UTC ausgegeben. Preise bleiben Dezimalstrings.

REST-Fehler verwenden `Content-Type: application/problem+json` nach
[RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html). Beispiel:

```json
{"type":"about:blank","title":"Not Found","status":404,"detail":"Ressource nicht gefunden."}
```

`status` entspricht dem HTTP-Statuscode, `title` beschreibt die Fehlerart und
`detail` den konkreten Fehler. Fachlich ungültige JSON-Inhalte liefern 422 und
enthalten Feldfehler zusätzlich unter `errors`:

```json
{"type":"about:blank","title":"Unprocessable Content","status":422,"detail":"Ungültige Eingaben.","errors":[{"feld":"preis","nachricht":"Dezimalstring mit bis zu zwei Nachkommastellen erwartet."}]}
```

Fehlerhaftes JSON sowie ungültige Pfad- und Query-Parameter liefern 400, fehlende oder
ungültige Tokens 401, eine fehlende Veranstalterrolle 403 und fehlende oder fremde
Ressourcen bei Schreibzugriffen 404. Zu große Bodies liefern 413, ein falscher
Content-Type 415, fehlendes `If-Match` 428 und veraltete Versionen 412.
Interne Fehler liefern 500 mit einer allgemeinen Meldung. DELETE liefert bei Erfolg
keinen Body. GraphQL verwendet das unter GraphQL beschriebene `errors`-Format.

## GraphQL

`POST /graphql` bietet öffentliche Leseabfragen über GraphQL Yoga. Beispiel für den JSON-Body:

```json
{"query":"{ veranstaltungen(input: { kategorie: KONZERT, limit: 10 }) { id titel datum preis ort { name stadt } tickets(limit: 5) { id bezeichnung preis } } }"}
```

Eine einzelne Veranstaltung wird mit `veranstaltung(id: "1")` abgefragt. Die Suchfilter
entsprechen REST; GraphQL liefert weiterhin Listen und verwendet `limit` (Standard 20,
maximal 100) und `offset` (Standard 0) als Zahlen. Preise werden als
Dezimalstrings und Zeitpunkte in UTC ausgegeben. Ein fehlender Ort ergibt `null`.

Die Mutationen `create(input: VeranstaltungInput!)`,
`update(id: ID!, version: Int!, input: VeranstaltungInput!)`
und `delete(id: ID!)` benötigen denselben Bearer-Token und dieselbe Veranstalterrolle wie REST.
`create` und `update` liefern die Veranstaltung zurück; `delete` liefert `{ success: true }`.
`update` ersetzt die bearbeitbaren Felder vollständig. Die erwartete `version` kann in der
Veranstaltungsabfrage mit ausgewählt werden. Eine veraltete Version ergibt `CONFLICT`.
Beispiel für den JSON-Body:

```json
{"query":"mutation($input: VeranstaltungInput!) { create(input: $input) { id titel } }","variables":{"input":{"titel":"Jazzabend","datum":"2027-02-01T19:00:00+01:00","kategorie":"KONZERT","preis":"12.50"}}}
```

Die Veranstalter-ID stammt aus dem Token. Änderungen und Löschungen sind auf eigene
Veranstaltungen beschränkt. Fehler werden im GraphQL-Feld `errors` zurückgegeben:
`UNAUTHENTICATED` bei fehlendem oder ungültigem Token, `FORBIDDEN` bei fehlender Rolle,
`SERVICE_UNAVAILABLE` ohne OIDC-Konfiguration und `BAD_USER_INPUT` bei ungültigen Eingaben
oder fehlenden beziehungsweise fremden Veranstaltungen.

Das vollständige GraphQL-Schema steht in
[`src/veranstaltung/graphql/schema.mts`](src/veranstaltung/graphql/schema.mts).
Orte und Tickets können ebenfalls mit Veranstalterrolle bearbeitet werden:

| Mutation | Verhalten |
|---|---|
| `updateOrt(veranstaltungId: ID!, input: OrtInput!)` | Ort anlegen oder vollständig ersetzen; liefert den Ort |
| `deleteOrt(veranstaltungId: ID!)` | Ort löschen; liefert `{ success: true }` |
| `createTicket(veranstaltungId: ID!, input: TicketInput!)` | Ticket anlegen; liefert das Ticket |
| `updateTicket(veranstaltungId: ID!, id: ID!, input: TicketInput!)` | Ticket vollständig ersetzen; liefert das Ticket |
| `deleteTicket(veranstaltungId: ID!, id: ID!)` | Ticket löschen; liefert `{ success: true }` |

`veranstaltungId` bezeichnet jeweils die eigene Veranstaltung, `id` bei Tickets die Ticket-ID.
Die Eingabefelder entsprechen den REST-Beispielen. Beispielkörper für einen Ort und ein Ticket:

```json
{"query":"mutation($input: OrtInput!) { updateOrt(veranstaltungId: \"1\", input: $input) { id name } }","variables":{"input":{"name":"Stadthalle","strasse":"Markt 1","plz":"12345","stadt":"Beispielstadt"}}}
```

```json
{"query":"mutation($input: TicketInput!) { createTicket(veranstaltungId: \"1\", input: $input) { id bezeichnung aktiv } }","variables":{"input":{"bezeichnung":"Standard","preis":"12.50","kontingent":25}}}
```

Ein einzelnes Ticket lässt sich innerhalb seiner Veranstaltung abfragen:
`{ veranstaltung(id: "1") { ticket(id: "2") { id bezeichnung preis } } }`.
Eine falsche Zuordnung von Ticket und Veranstaltung wird wie eine fehlende Ressource behandelt.

## Lokal mit Keycloak anmelden

Trage eigene lokale Zugangsdaten für `KC_BOOTSTRAP_ADMIN_USERNAME` und
`KC_BOOTSTRAP_ADMIN_PASSWORD` in deine ignorierte `.env` ein. Ergänze außerdem:

```dotenv
OIDC_ISSUER=http://127.0.0.1:8080/realms/veranstaltung
OIDC_AUDIENCE=veranstaltungs-api
OIDC_JWKS_URL=http://127.0.0.1:8080/realms/veranstaltung/protocol/openid-connect/certs
OIDC_ALLOW_LOOPBACK_HTTP=true
```

```powershell
docker compose --profile oidc up -d postgres keycloak
pnpm db:migrate
pnpm dev
```

Keycloak legt beim ersten Import des Realms `veranstaltung` diese lokalen
Testkonten an. Das Beispielpasswort `p` stammt aus der Hono-Vorlage.

| Benutzer | Passwort | Realm-Rolle | Testfall |
| --- | --- | --- | --- |
| `veranstalter-a` | `p` | `veranstalter` | Eigene Veranstaltung anlegen und löschen |
| `veranstalter-b` | `p` | `veranstalter` | Dieselbe Veranstaltung als anderer Veranstalter löschen wollen |
| `user` | `p` | Keine Veranstalterrolle | Schreibzugriff ohne Veranstalterrolle prüfen |

Die beiden Veranstalter haben dieselbe Rolle und unterschiedliche Nutzerkennungen.
Damit lässt sich prüfen, ob der Schreibzugriff an die Eigentümerschaft gebunden ist.

Für einen vorhandenen Realm öffne die Keycloak-Konsole unter
`http://127.0.0.1:8080/admin/` und melde dich mit den Admin-Zugangsdaten aus der
Projekt-`.env` an. Wähle im Realm `veranstaltung` unter **Realm settings → Action →
Partial import** die Datei `extras/compose/keycloak/veranstaltung-realm.json`.
Wähle nur die Benutzer und für vorhandene Ressourcen **Skip**. Wenn du bereits
andere Zugangsdaten verwendest, trage sie auch in die lokale Bruno-`.env` ein.

Der Client benötigt die Standard-Client-Scopes `basic` und `roles`. `basic` liefert
die Nutzerkennung `sub`, aus der die API den Veranstalter bestimmt; `roles` liefert
die Realm-Rollen. Siehe auch die [Keycloak-Upgradehinweise zum `basic`-Scope](https://www.keycloak.org/docs/26.7.4/upgrading/).
Bei einem bereits importierten Realm: Unter **Clients → veranstaltungs-cli → Client scopes**
den Scope **basic** mit Typ **Default** hinzufügen, falls er fehlt. Anschließend neu anmelden,
damit ein neues Token ausgestellt wird. Bestehende Daten und Nutzer müssen dafür nicht gelöscht werden.

In einer zweiten PowerShell kannst du über den OAuth-2-Gerätefluss ein Access-Token holen.
Der Client `veranstaltungs-cli` ist öffentlich und benötigt kein Client-Secret.

```powershell
$oidc = 'http://127.0.0.1:8080/realms/veranstaltung/protocol/openid-connect'
$device = Invoke-RestMethod -Method Post -Uri "$oidc/auth/device" -Body @{
  client_id = 'veranstaltungs-cli'
}
Start-Process $device.verification_uri_complete
```

Melde dich im Browser als `veranstalter-a` an und bestätige den angezeigten Code.
Warte bei `authorization_pending` mindestens `$device.interval` Sekunden vor dem nächsten Versuch.

```powershell
$token = Invoke-RestMethod -Method Post -Uri "$oidc/token" -Body @{
  grant_type = 'urn:ietf:params:oauth:grant-type:device_code'
  client_id = 'veranstaltungs-cli'
  device_code = $device.device_code
}
$headers = @{ Authorization = "Bearer $($token.access_token)" }
$created = Invoke-WebRequest -Method Post -Uri 'http://localhost:3000/veranstaltungen' `
  -Headers $headers -ContentType 'application/json' `
  -Body '{"titel":"Keycloak-Test","datum":"2027-02-01T19:00:00+01:00","kategorie":"KONZERT","preis":"12.50"}'
$event = Invoke-RestMethod -Uri ([string]$created.Headers.Location)
```

Wiederhole den Gerätefluss als `veranstalter-b`, bei Bedarf in einem privaten
Browserfenster. Ein `DELETE /veranstaltungen/$($event.id)` mit dessen Token muss
`404` liefern. Mit dem ursprünglichen Token liefert derselbe Aufruf `204`.
Ohne Token liefert er `401`.

Der lokale HTTP-Modus ist auf den explizit erlaubten Issuer und JWKS gleicher
Herkunft unter `127.0.0.1` beschränkt. Für GraphQL gilt
dieselbe Regel: Lesen ist öffentlich, Mutationen erfordern Veranstalterrolle
und bei bestehenden Ressourcen die Eigentümerschaft.

Am 01.12.2026 wurde nach den Struktur- und Konfigurationsänderungen erneut ein
isolierter Live-Test mit Keycloak 26.8.2, frischer PostgreSQL-Datenbank und dem
übersetzten HTTP-Appserver durchgeführt.
Drei temporäre Nutzer meldeten sich über den Gerätefluss an; die API prüfte die
von Keycloak ausgestellten Tokens über dessen JWKS-Endpunkt. Geprüft wurden:

| Fall | REST | GraphQL |
|---|---|---|
| Kein oder ungültiges Token | 401 | `UNAUTHENTICATED` |
| Nutzer ohne Veranstalterrolle | 403 | `FORBIDDEN` |
| Veranstalter beim Anlegen | Nutzerkennung aus dem Token | Nutzerkennung aus dem Token |
| Fremde Veranstaltung ändern oder löschen | 404 | `BAD_USER_INPUT` |
| Eigene Veranstaltung anlegen, ändern und löschen | 201 / 204 / 204 | erfolgreiche Mutationen |

Dieser separate Live-Test ergänzt `pnpm test` und `pnpm test:db`; deren Aufrufe
starten keinen Keycloak und führen keine echte Anmeldung aus.
Anschließend bestanden auch die vollständige Bruno-Collection und der k6-Lasttest
gegen dieselbe API mit einem echten Veranstalter-Token. Am Ende waren keine
Testveranstaltungen mehr vorhanden. Die beiden Testcontainer, die temporären
Nutzer und die erzeugten Zugangsdaten wurden entfernt; bestehende Teamdaten,
Nutzer und Volumes blieben erhalten.

## Lokale SonarQube-Analyse

```powershell
docker compose -f extras/compose/sonarqube/compose.yml up -d
pnpm install --frozen-lockfile
pnpm test:coverage
```

Öffne [SonarQube](http://127.0.0.1:9000), ändere beim ersten Login das
Standardpasswort und erstelle ein lokales Projekt mit dem Key `veranstaltung`.
Lege ein Analysetoken an. Mit SonarScanner CLI im PATH im Projektstamm ausführen.

```powershell
$env:SONAR_HOST_URL = 'http://127.0.0.1:9000'
$env:SONAR_TOKEN = Read-Host 'SonarQube-Token' -MaskInput
sonar-scanner
Remove-Item Env:SONAR_TOKEN
```

Der Scanner analysiert TypeScript aus `src` mit der Projekt-`tsconfig.json`
und klassifiziert `*.test.mts` unter `test` als Testcode. `pnpm test:coverage` erzeugt den LCOV-Report unter
`coverage/lcov.info` aus den Unit-, Authentifizierungs- und Metriktests. Die Datenbank-, HTTP- und
Bruno-Integrationstests laufen weiterhin separat. GitHub Actions führt die vorhandenen Format-, Lint-,
Typecheck-, Build- und Testschritte für diesen Stand weiterhin aus.

```powershell
docker compose -f extras/compose/sonarqube/compose.yml down
```

## CSV-Testdaten

Lege eine separate PostgreSQL-Datenbank namens `veranstaltung_test` an.
Setze `DATABASE_URL` vorübergehend auf diese Datenbank und führe im Projektstamm
die Migration und den Import aus. Der Import verwendet den lokalen
PostgreSQL-Client `psql`.

```powershell
pnpm db:migrate
psql $env:DATABASE_URL -f extras/testdaten/import.sql
psql $env:DATABASE_URL -f extras/testdaten/import.sql
```

Der Import nutzt feste Fixture-IDs und läuft in einer Transaktion. Beide
Aufrufe sollen `Campus-Jazzabend / Kulturzentrum / 2` und
`Workshop Webentwicklung / Campushörsaal / 1` ausgeben. Die Fixtures haben
eine eigene Veranstalterkennung und lassen sich über die API lesen.

## Demo-Mail mit Mailpit

```powershell
docker compose -f extras/compose/mailpit/compose.yml up -d
$env:MAILPIT_SMTP_PORT = '1025'
pnpm dev
```

Starte PostgreSQL und Keycloak wie im [Login-Abschnitt](#lokal-mit-keycloak-anmelden).
Melde dich in Bruno als Veranstalter an und sende **REST → Neuanlegen Bearer
Token → Neue Veranstaltung**. Nach HTTP 201 liegt die Nachricht
`Veranstaltung #<id> angelegt` an `demo@example.test` in
[Mailpit](http://127.0.0.1:8025). SMTP und Web-UI sind lokal gebunden. Falls
ein Port belegt ist, setze `MAILPIT_SMTP_PORT` bzw. `MAILPIT_WEB_PORT` vor dem
Compose-Start und verwende denselben SMTP-Port beim Start der API.

Nur der REST-POST löst die Demo-Mail aus. Ohne SMTP-Port in der App-Umgebung
ist der Versand deaktiviert. Wenn SMTP ausfällt, bleibt die angelegte
Veranstaltung bestehen und die App protokolliert einen Warnhinweis.

## Lokales HTTPS

Mit [mkcert](https://github.com/FiloSottile/mkcert) im Projektstamm ausführen.
`mkcert -install` vertraut der lokalen CA im Windows-Zertifikatsspeicher.
Für Node und Bruno wird die CA zusätzlich über `NODE_EXTRA_CA_CERTS` geladen.

```powershell
New-Item -ItemType Directory -Force .tls | Out-Null
mkcert -install
mkcert -cert-file .tls/localhost.pem -key-file .tls/localhost-key.pem localhost 127.0.0.1
docker compose --profile oidc stop keycloak
docker compose -p veranstaltung-keycloak-tls -f extras/compose/keycloak/compose.yml -f extras/compose/keycloak/compose.tls.yml up -d
$env:NODE_EXTRA_CA_CERTS = Join-Path (mkcert -CAROOT) 'rootCA.pem'
$env:TLS_CERT_PATH = '.tls/localhost.pem'
$env:TLS_KEY_PATH = '.tls/localhost-key.pem'
$env:OIDC_ISSUER = 'https://127.0.0.1:8443/realms/veranstaltung'
$env:OIDC_JWKS_URL = "$env:OIDC_ISSUER/protocol/openid-connect/certs"
$env:OIDC_AUDIENCE = 'veranstaltungs-api'
$env:OIDC_ALLOW_LOOPBACK_HTTP = 'false'
$env:METRICS_ENABLED = 'true'
pnpm dev
```

Der TLS-Keycloak verwendet ein eigenes lokales Datenvolume. Bei einem neuen
Volume werden die Testkonten aus dem Realm-Import übernommen.
Die API ist über [HTTPS auf Port 3443](https://127.0.0.1:3443/health) erreichbar,
Keycloak über [HTTPS auf Port 8443](https://127.0.0.1:8443/admin/).
Prometheus kann im Hostbetrieb weiterhin Port 3000 abfragen. Beide Listener
derselben API-Instanz teilen sich das Metrikregister, sodass auch HTTPS-Anfragen
im Grafana-Dashboard erscheinen.

Im zweiten Terminal dieselbe CA für Bruno setzen und die Bruno-Testkonten in
der lokalen Bruno-Umgebung hinterlegen. In der GUI die lokale CA als
vertrauenswürdiges CA-Zertifikat hinterlegen und die beiden URLs entsprechend
der CLI setzen. Mit Bruno CLI prüfen:

```powershell
$env:NODE_EXTRA_CA_CERTS = Join-Path (mkcert -CAROOT) 'rootCA.pem'
pnpm test:bruno:login --env-var baseUrl=https://127.0.0.1:3443 --env-var keycloakUrl=https://127.0.0.1:8443
```

Den optionalen HTTPS-Listener aktivieren `TLS_CERT_PATH` und `TLS_KEY_PATH`.
Für den üblichen HTTP-Entwicklungsstart ein frisches Terminal verwenden und
gegebenenfalls den TLS-Keycloak mit denselben Compose-Optionen stoppen.

## Veranstaltungsbild hochladen und herunterladen

Lege eine Veranstaltung mit einem Veranstalter-Token an. Verwende ihre ID
für den Multipart-Upload und den öffentlichen Download.

```powershell
curl.exe -X PUT -H "Authorization: Bearer $env:BRUNO_ACCESS_TOKEN" -F "file=@bild.png;type=image/png" http://127.0.0.1:3000/veranstaltungen/1/bild
curl.exe -OJ http://127.0.0.1:3000/veranstaltungen/1/bild
pnpm test:http
```

Der Upload akzeptiert PNG und JPEG bis 512 KiB und prüft Medientyp und
Dateisignatur. Nur der Eigentümer kann das Bild ersetzen. Der Download liefert
das Bild als Anhang. PostgreSQL speichert pro Veranstaltung ein Bild und löscht
es automatisch mit der Veranstaltung. Die HTTP-Integrationstests prüfen
Upload, Download, Dateityp, Größenlimit und den fremden Veranstalter.
