# Abwasser-Recht aktuell

Nachrichten-Web-App für die Abteilungsleitung Entwässerung (Kläranlage, Kanalbetrieb, Planung) eines kommunalen Betriebs in Niedersachsen. Sie sammelt täglich Neuigkeiten zum **DWA-Regelwerk**, zu **DIN-Normen**, zum **EU-Recht**, zum **Bundesrecht** und zum **Landesrecht Niedersachsen** und zeigt sie als mobile Kartenliste an.

- **Statische Seite** auf GitHub Pages: `index.html`, `style.css` und `app.js`, ohne Framework und ohne Build-Schritt.
- **GitHub Action** jeden Tag um 6:00 Uhr (Europe/Berlin), auch manuell startbar. Sie ruft alle Quellen ab, filtert sie, entfernt Duplikate, schreibt `data/news.json`, committet und veröffentlicht.
- **Abruf-Skript** in Node.js ohne npm-Abhängigkeiten.

## Inhalt

```
index.html, style.css, app.js     Oberfläche
manifest.webmanifest, icons/      App-Symbol und Angaben für den Homebildschirm
config/sources.json               Quellen (name, url, typ, ebene, aktiv, filtern …)
config/keywords.json              Stichworte für den Relevanzfilter (Einschluss/Ausschluss)
config/settings.json              Aufbewahrung, Auszuglänge, Timeout, KI-Zusammenfassung (Phase 2)
scripts/fetch-news.mjs            Abruf-Skript (Hauptprogramm)
scripts/lib/                      fetcher, parsers (RSS/Atom/HTML), filter, text, summarize
data/news.json                    Ergebnis, wird von der Action gepflegt
data/detail-cache.json            Merkliste für Datumsangaben von Detailseiten (DIN)
.github/workflows/news.yml        Tägliche Action: Abruf, Commit, Veröffentlichung
```

### Warum Node.js?

Node ab Version 22 bringt `fetch` mit und ist auf GitHub-Runnern vorinstalliert. Dadurch braucht das Skript **keine einzige Abhängigkeit**, und Oberfläche und Skript sind in derselben Sprache geschrieben. Antwortet ein Server nicht auf `fetch`, versucht es das Skript automatisch noch einmal mit `curl`.

---

## Einrichtung Schritt für Schritt

### 1. Code in den Standard-Branch bringen
Zeitgesteuerte Actions laufen bei GitHub **nur im Standard-Branch** (hier `main`). Führe den Entwicklungs-Branch per Pull Request zusammen.

### 2. GitHub Pages aktivieren
1. Öffne im Repository **Settings → Pages**.
2. Wähle unter **Build and deployment → Source** den Eintrag **GitHub Actions**, nicht „Deploy from a branch“.
3. Mehr ist hier nicht nötig. Die Action veröffentlicht nur `index.html`, `style.css`, `app.js` und `data/news.json`.

### 3. Schreibrechte für die Action prüfen
1. Öffne **Settings → Actions → General**.
2. Stelle unter **Workflow permissions** **Read and write permissions** ein. Die Action muss `data/news.json` committen können.
3. Klicke auf **Save**.

### 4. Ersten Lauf manuell starten
1. Öffne den Reiter **Actions** und wähle links **„Nachrichten abrufen und veröffentlichen“**.
2. Klicke rechts auf **Run workflow**, wähle den Branch `main` und dann wieder **Run workflow**.
3. Nach ein bis zwei Minuten sind beide Jobs grün (`abrufen`, `veroeffentlichen`). Die Adresse der Seite steht im Job `veroeffentlichen` und unter **Settings → Pages**, meist `https://<benutzer>.github.io/<repository>/`.

Danach läuft die Action **täglich um 6:00 Uhr deutscher Zeit**. GitHub plant in UTC, deshalb stehen im Workflow zwei Zeiten (04:00 und 05:00 UTC). Ein Prüfschritt lässt je nach Sommer- oder Winterzeit nur den passenden Lauf weiterarbeiten. Bei hoher Last startet GitHub geplante Läufe manchmal einige Minuten später.

Bei Änderungen an Oberfläche, Konfiguration oder Skript (Push auf `main`) wird die Seite automatisch neu veröffentlicht, ohne neuen Abruf.

> **Hinweis:** GitHub pausiert zeitgesteuerte Actions in Repositories, in denen 60 Tage lang niemand etwas geändert hat. Die täglichen Daten-Commits zählen dabei in der Regel als Aktivität. Bekommst du trotzdem eine E-Mail von GitHub, reicht ein Klick auf **Enable workflow**.

---

## Die Oberfläche

- Karten mit **Ebene** (farbiges Badge), **Quelle**, **Datum**, **Titel** und **Auszug**. Liegt eine KI-Zusammenfassung vor, erscheint sie statt des Auszugs mit dem Hinweis „Kurz gefasst“. Ein Tipp auf die Karte öffnet die Originalquelle in einem neuen Tab.
- **Filter:** Chips für die fünf Ebenen DWA, DIN, EU, Bund und Nds. (Mehrfachauswahl), Auswahl der Quelle, Zeitraum (7 Tage / 30 Tage / 12 Monate) und eine Volltextsuche über Titel, Auszug und Zusammenfassung. Die Suche findet „Klärschlamm“ auch, wenn du „klarschlamm“ eintippst. Alle Filter wirken sofort und stehen in der Adresse (z. B. `#ebene=1,5&q=starkregen`), sodass du gefilterte Ansichten als Link verschicken kannst.
- **Kopfzeile:** „Stand: <letzter Abruf>“. Ist beim letzten Lauf eine Quelle fehlgeschlagen, erscheint ein gelber Hinweis. Ein Klick darauf zeigt die Fehlermeldungen.
- **Fußbereich:** Tabelle aller Quellen mit Status und Trefferzahl.
- **Auf dem Homebildschirm:** iPhone: in Safari **Teilen → Zum Home-Bildschirm**. Android: in Chrome **⋮ → Zum Startbildschirm hinzufügen** (oder „App installieren“). Die App erscheint dann mit eigenem Symbol (Wassertropfen mit §, Dateien in `icons/`) und öffnet ohne Browserleiste. Ein anderes Bild: `icons/icon.svg` ersetzen bzw. die drei PNGs (512, 192 und 180 Pixel, quadratisch) austauschen.
- Helles und dunkles Design folgt der Systemeinstellung. Die Seite ist vollständig per Tastatur bedienbar und hat Screenreader-Beschriftungen, einen Sprunglink zu den Meldungen und eine angesagte Trefferzahl.

**Lokal ansehen:** Wegen `fetch()` braucht die Seite einen kleinen Webserver, ein Doppelklick auf `index.html` reicht nicht:
```bash
python3 -m http.server 8000     # dann http://localhost:8000 öffnen
```

---

## Abruf-Skript

```bash
node scripts/fetch-news.mjs                   # alle aktiven Quellen, schreibt data/news.json
node scripts/fetch-news.mjs --trocken         # nur anzeigen, nichts schreiben
node scripts/fetch-news.mjs --quelle DWA      # nur Quellen, deren Name „DWA“ enthält
```
Voraussetzung ist Node.js ab Version 22. In Umgebungen mit HTTP-Proxy muss zusätzlich `NODE_USE_ENV_PROXY=1` gesetzt sein.

**Ablauf:**
1. Alle aktiven Quellen parallel abrufen.
2. RSS, Atom oder HTML parsen.
3. Relevanzfilter anwenden.
4. Mit dem Bestand in `data/news.json` zusammenführen.
5. Meldungen älter als 12 Monate entfernen.
6. Optional zusammenfassen.
7. Ergebnis schreiben.

**Fehler:** Schlägt eine Quelle fehl (Netzfehler, HTTP-Fehler, keine Einträge erkannt), wird das geloggt und in `sourceStatus` vermerkt. Der Lauf geht weiter, und die bisherigen Meldungen dieser Quelle bleiben erhalten.

**Duplikate:**
- Die `id` ist ein Hash aus der URL. Dieselbe Meldung wird also nie doppelt gespeichert.
- Meldungen mit gleichem Titel aus verschiedenen Quellen werden ebenfalls nur einmal behalten, und zwar die der Quelle, die in `sources.json` weiter oben steht.

### Datenmodell (`data/news.json`)

```jsonc
{
  "stand": "2026-11-28T05:00:12.000Z",       // Zeitpunkt des letzten Abrufs
  "ebenen": { "1": "DWA-Regelwerk", "2": "DIN-Normen", … },
  "anzahl": 72,
  "zusammenfassung": { "aktiv": false },      // Ergebnis des Phase-2-Schritts
  "sourceStatus": [
    { "name": "DWA Regelwerk-News", "ebene": 1, "url": "…", "typ": "html", "aktiv": true,
      "ok": true, "gefunden": 10, "relevant": 10, "neu": 2, "fehler": null, "abgerufen": "…" }
  ],
  "meldungen": [
    {
      "id": "3f2a9c…",               // SHA-1 der URL (16 Zeichen)
      "titel": "Entwurf Merkblatt DWA-M 106 …",
      "link": "https://de.dwa.de/…",
      "quelle": "DWA Regelwerk-News",
      "ebene": 1,
      "datum": "2026-11-01T05:00:00.000Z",  // ISO 8601
      "auszug": "Die DWA hat den Entwurf …", // HTML bereinigt, max. 300 Zeichen
      "zusammenfassung": null,               // Phase 2
      "erfasst": "2026-11-28T05:00:12.000Z", // erster Abruf
      "datumGeschaetzt": true                // nur wenn die Quelle kein Datum liefert
    }
  ]
}
```

---

## Quellen

Alle URLs wurden am 27.11.2026 abgerufen und geprüft.

| Ebene | Quelle | Typ | Filter | Bemerkung |
|---|---|---|---|---|
| 1 | DWA Regelwerk-News | html | nein | Kein RSS vorhanden, einfacher HTML-Parser |
| 1 | DWA Presseinformationen | html | ja | Kein RSS vorhanden |
| 2 | DIN Normenausschuss Wasserwesen (NAW) | rss | nein | Der Feed hat kein Datum. Das **Ausgabedatum** wird einmalig von der Detailseite gelesen (`datumAusDetailseite`). |
| 3 | EUR-Lex: Rechtsakte Amtsblatt L (DE) | rss | ja | Etwa 100 Rechtsakte pro Woche, der Filter ist Pflicht |
| 3 | EU-Kommission GD Umwelt | rss | ja | Auf Englisch, daher englische Stichworte |
| 4 | Bundesgesetzblatt Teil I (recht.bund.de) | rss | ja | Zusatzstichwort „Wasserwirtschaft“ wirkt auf das Sachgebiet im Feed. Vom GitHub-Runner aus zeitweise nicht erreichbar (Zeitüberschreitung). |
| 4 | Gesetze im Internet: Aktualitätendienst | rss | ja | **Ersatz für das BGBl.** Der Feed gibt allen Einträgen das Erstellungsdatum, daher gilt das Datum des ersten Abrufs (`datumIgnorieren`). Der Gesetzestitel steht im Text (`titelAusText`). Doppelte Meldungen zum BGBl werden über den Titel erkannt, die BGBl-Fassung hat Vorrang. Ohne Sachgebiet greifen hier nur Stichworte im Gesetzestitel. |
| 4 | BMUKN (Bundesumweltministerium) | rss | ja | Feed „Alle Themenbereiche“ |
| 4 | Umweltbundesamt Pressemitteilungen | html | ja | Kein RSS gefunden |
| 4 | Bundesrat Drucksachen | rss | ja | Verordnungsentwürfe früh sichtbar (z. B. Änderung AbwV) |
| 4 | Bundestag: heute im bundestag (hib) | rss | ja | Nur die letzten 15 Meldungen im Feed |
| 5 | Umweltministerium Niedersachsen | rss | ja | |
| 5 | NLWKN | rss | ja | Stellenanzeigen werden über Ausschluss-Stichworte entfernt |

**Eingetragen, aber `aktiv: false`:**

| Quelle | Grund |
|---|---|
| Bundestag: Ausschuss Umwelt | Überwiegend Mediathek-Videos ohne Datum |
| VORIS (Niedersächsische Vorschriftendatenbank) | Kein RSS, Inhalte werden dynamisch geladen, ein einfacher Parser ist nicht möglich |

**Nicht automatisierbar:**
- Nds. GVBl. und Nds. MBl.: kein Feed gefunden.
- DWA-Shop und Gelbdrucke: Shop ohne Feed. Neue Gelbdrucke tauchen aber in den Regelwerk-News auf.
- EUWID Wasser: Bezahlinhalte.

### Quelle ergänzen
Trage in `config/sources.json` unter `quellen` ein neues Objekt ein:

```json
{
  "name": "Beispiel-Behörde",
  "url": "https://www.example.de/presse.rss",
  "typ": "rss",
  "ebene": 3,
  "aktiv": true,
  "filtern": true
}
```

| Feld | Bedeutung |
|---|---|
| `typ` | `rss` (auch Atom und RSS 1.0) oder `html` |
| `ebene` | 1 = DWA, 2 = DIN, 3 = EU, 4 = Bund, 5 = Niedersachsen. Änderungen wirken beim nächsten Lauf auch auf bereits gespeicherte Meldungen. |
| `filtern` | `false` übernimmt alle Einträge, für fachlich eindeutige Feeds wie DWA oder DIN. Ausschluss-Stichworte gelten trotzdem. |
| `html.block` | Nur bei `typ: html`: Text, mit dem jeder Listeneintrag im Seitenquelltext beginnt, z. B. `"<article"`. Je Block nimmt der Parser die erste Überschrift mit Link als Titel, `<time datetime>` oder TT.MM.JJJJ als Datum und den ersten Absatz als Auszug. |
| `titelEntfernen` | Regulärer Ausdruck, der aus dem Titel entfernt wird, z. B. das Präfix `CELEX:…:` |
| `titelAusText` | `true`: Der Feed-Text wird zum Titel, der Feed-Titel zum Auszug (für Feeds, die als Titel nur eine Nummer liefern) |
| `ersatzFuer` | Name der Hauptquelle, die diese Quelle ersetzt. Fällt die Ersatzquelle aus, während die Hauptquelle funktioniert, erscheint keine Warnung („nicht benötigt“). |
| `datumIgnorieren` | `true`: Feed-Datum verwerfen und das Datum des ersten Abrufs verwenden |
| `auszugFelder` | Feed-Felder als Auszug, wenn `description` leer ist |
| `zusatzStichworte` | Zusätzliche Einschluss-Stichworte nur für diese Quelle |
| `datumAusDetailseite` | `{ "muster": "Regex mit einer Gruppe" }` für Feeds ohne Datum |
| `hinweis` | Freitext, wird bei deaktivierten Quellen in der Statustabelle angezeigt |

**Tipp:** Viele Behördenseiten verraten ihren Feed im Seitenquelltext über `<link rel="alternate" type="application/rss+xml" href="…">`. Teste neue Quellen mit `node scripts/fetch-news.mjs --quelle "Beispiel" --trocken`.

### Stichworte ergänzen
`config/keywords.json`:
- `einschluss`: Eine Meldung ist relevant, wenn mindestens eines davon in Titel, Text oder Kategorien vorkommt. Einträge sind **Wortteile** ohne Unterscheidung von Groß- und Kleinschreibung. „Klärschlamm“ trifft also auch „Klärschlammverordnung“.
- `ausschluss`: Meldungen mit diesen Begriffen fliegen immer raus, auch bei ungefilterten Quellen (z. B. „(m/w/d)“ für Stellenanzeigen).
- Kurze Abkürzungen als regulären Ausdruck mit Wortgrenzen eintragen, sonst gibt es Fehltreffer: `"re:\\bAbwV\\b"`.

Nach einer Änderung (Commit auf `main`) gilt die neue Liste ab dem nächsten Lauf. Bereits gespeicherte Meldungen bleiben, bis sie älter als 12 Monate sind.

---

## Phase 2: KI-Kurzzusammenfassung (vorbereitet, noch nicht eingebaut)

Die Struktur ist angelegt:

- **Eigener, abschaltbarer Schritt** in `scripts/lib/summarize.mjs`. Er bearbeitet **nur Meldungen mit `zusammenfassung: null`**, die neuesten zuerst, höchstens `maxProLauf` pro Lauf.
- **Anbieter per Konfiguration** in `config/settings.json` → `zusammenfassung.anbieter`. Vorbereitet sind die Platzhalter `anthropic` und `openai` sowie `test` (ohne KI, nimmt die ersten Sätze des Auszugs, um Ablauf und Anzeige zu prüfen).
- **API-Key aus einem GitHub Secret:** Die Action reicht `secrets.SUMMARY_API_KEY` als Umgebungsvariable `SUMMARY_API_KEY` an das Skript durch. Der Name ist in `apiKeyUmgebungsvariable` einstellbar. Ein Key steht nie in einer Datei.
- **Oberfläche:** Gibt es eine Zusammenfassung, wird sie statt des Auszugs angezeigt. Das ist schon umgesetzt.

**Später einschalten:**
1. In `scripts/lib/summarize.mjs` den gewünschten Anbieter umsetzen. Das ist eine Funktion `({ meldung, prompt, modell, apiKey }) => text` mit einem `fetch` auf die API des Anbieters.
2. **Settings → Secrets and variables → Actions → New repository secret**: Name `SUMMARY_API_KEY`, Wert = API-Key.
3. In `config/settings.json` die Felder `anbieter` und `modell` setzen und `aktiv: true` eintragen.

Zum Testen geht es auch ohne Änderung der Datei. Starte den Lauf manuell und gib im Feld „KI-Zusammenfassung“ `an` oder `aus` ein. Lokal entspricht das der Umgebungsvariable `ZUSAMMENFASSUNG=an`.

Fehlt der Key oder schlägt der Anbieter fehl, bricht der Lauf **nicht** ab. Das Ergebnis steht dann in `news.json` unter `zusammenfassung`.

---

## Grenzen und Hinweise

- **Stichwortfilter ohne KI:** Fehltreffer und übersehene Meldungen sind möglich. Am besten die Stichwortliste in den ersten Wochen nachschärfen. Die Statustabelle zeigt je Quelle „relevant von gefunden“.
- **HTML-Quellen (DWA, UBA)** hängen vom Seitenaufbau ab. Ändert der Betreiber das Layout, meldet der Lauf „Keine Einträge erkannt“ und die Seite zeigt den gelben Hinweis. Dann muss `html.block` angepasst werden.
- **DIN-Normen** mit einem Ausgabedatum in der Zukunft (z. B. Ausgabe 2027-01) erscheinen mit dem Datum ihres ersten Abrufs.
- Maßgeblich ist immer die verlinkte Originalquelle.
