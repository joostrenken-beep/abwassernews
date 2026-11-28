#!/usr/bin/env node
// Abruf-Skript „Abwasser-Recht aktuell“.
// Ablauf: Quellen abrufen → parsen → filtern → mit Bestand zusammenführen (Duplikate raus,
// älter als 12 Monate raus) → optional zusammenfassen (Phase 2) → data/news.json schreiben.
//
// Aufruf:  node scripts/fetch-news.mjs [--quelle "Name"] [--trocken]
//   --quelle  nur diese Quelle(n) abrufen (Teilstring, mehrfach möglich); andere behalten ihren Status
//   --trocken nichts schreiben, nur Ergebnis anzeigen
// Ein Fehler bei einer Quelle bricht den Lauf nicht ab; er landet in sourceStatus.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchText } from './lib/fetcher.mjs';
import { parseFeed, parseHtml } from './lib/parsers.mjs';
import { createFilter } from './lib/filter.mjs';
import { hashId, normTitle, parseDate, truncate } from './lib/text.mjs';
import { istAktiv, summarize } from './lib/summarize.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = {
  sources: join(ROOT, 'config/sources.json'),
  keywords: join(ROOT, 'config/keywords.json'),
  settings: join(ROOT, 'config/settings.json'),
  news: join(ROOT, 'data/news.json'),
  detailCache: join(ROOT, 'data/detail-cache.json')
};

const args = process.argv.slice(2);
const nurQuellen = args.flatMap((a, i) => (a === '--quelle' ? [args[i + 1].toLowerCase()] : []));
const trocken = args.includes('--trocken');

const readJson = async (p, fallback) => {
  try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) {
    if (fallback !== undefined && e.code === 'ENOENT') return fallback;
    throw new Error(`${p}: ${e.message}`);
  }
};

async function main() {
  const [sources, keywords, settings, bestand, detailCache] = await Promise.all([
    readJson(P.sources), readJson(P.keywords), readJson(P.settings),
    readJson(P.news, { meldungen: [], sourceStatus: [] }),
    readJson(P.detailCache, {})
  ]);
  const jetzt = new Date();
  const filter = createFilter(keywords);
  const maxAuszug = settings.auszugMaxZeichen ?? 300;
  const grenze = new Date(jetzt); grenze.setMonth(grenze.getMonth() - (settings.aufbewahrungMonate ?? 12));

  const alt = new Map((bestand.meldungen || []).map(m => [m.id, m]));
  const altStatus = new Map((bestand.sourceStatus || []).map(s => [s.name, s]));
  const neuGefunden = new Map(); // id → Meldung (aus diesem Lauf)
  const status = [];

  const quellen = sources.quellen.filter(q =>
    !nurQuellen.length || nurQuellen.some(n => q.name.toLowerCase().includes(n)));

  // Quellen parallel abrufen (wenige, kleine Seiten), Ergebnisse in Konfig-Reihenfolge verarbeiten.
  const ergebnisse = await Promise.all(quellen.map(async q => {
    if (!q.aktiv) return { q, inaktiv: true };
    const t0 = Date.now();
    try {
      const body = await fetchText(q.url, { timeoutMs: (settings.timeoutSekunden ?? 30) * 1000, userAgent: settings.userAgent });
      const eintraege = q.typ === 'html' ? parseHtml(body, q) : parseFeed(body, q);
      if (q.datumAusDetailseite) await datumAusDetailseiten(q, eintraege, detailCache, settings);
      return { q, eintraege, ms: Date.now() - t0 };
    } catch (e) {
      return { q, fehler: e.message, ms: Date.now() - t0 };
    }
  }));

  console.log(`Abruf ${jetzt.toISOString()}\n`);
  for (const { q, inaktiv, eintraege, fehler, ms } of ergebnisse) {
    const s = { name: q.name, ebene: q.ebene, url: q.url, typ: q.typ, aktiv: q.aktiv, ok: null,
                gefunden: 0, relevant: 0, neu: 0, fehler: null, abgerufen: jetzt.toISOString() };
    if (inaktiv) {
      s.hinweis = q.hinweis || 'deaktiviert';
      status.push(s);
      console.log(`  –  ${q.name}: deaktiviert`);
      continue;
    }
    if (fehler) {
      s.ok = false; s.fehler = fehler;
      status.push(s);
      console.log(`  ✗  ${q.name}: FEHLER ${fehler}`);
      continue;
    }
    s.ok = true;
    s.gefunden = eintraege.length;
    if (eintraege.length === 0) {
      s.ok = false;
      s.fehler = 'Keine Einträge erkannt – hat sich der Seitenaufbau geändert?';
    }
    const titelRe = q.titelEntfernen ? new RegExp(q.titelEntfernen, 'u') : null;
    for (const e of eintraege) {
      if (!e.link || !e.titel) continue;
      const { relevant } = filter.pruefe(e, q);
      if (!relevant) continue;
      s.relevant++;
      const id = hashId(e.link);
      if (neuGefunden.has(id)) continue;
      const vorher = alt.get(id);
      let datum = q.datumIgnorieren ? null : parseDate(e.datumRoh);
      let datumGeschaetzt = false;
      if (!datum) {
        datum = vorher ? new Date(vorher.datum) : jetzt;
        datumGeschaetzt = true;
      }
      // Zukunftsdaten (Termine, Norm-Ausgaben) nicht oben festkleben lassen – und nicht täglich „mitwandern“
      if (datum > jetzt) datum = vorher ? new Date(vorher.datum) : jetzt;
      if (datum < grenze) continue;
      // titelAusText: Feed mit Nummer als Titel und eigentlichem Titel im Text (z. B. "BGBl. 2026 I Nr. 358")
      const rohTitel = q.titelAusText && e.text ? e.text : e.titel;
      const rohText = q.titelAusText && e.text ? e.titel : e.text;
      const titel = titelRe ? rohTitel.replace(titelRe, '').trim() : rohTitel;
      const m = {
        id,
        titel,
        link: e.link,
        quelle: q.name,
        ebene: q.ebene,
        datum: datum.toISOString(),
        auszug: truncate(rohText && rohText !== titel ? rohText : '', maxAuszug) || null,
        zusammenfassung: vorher?.zusammenfassung ?? null,
        erfasst: vorher?.erfasst ?? jetzt.toISOString()
      };
      if (datumGeschaetzt) m.datumGeschaetzt = true;
      if (!vorher) s.neu++;
      neuGefunden.set(id, m);
    }
    status.push(s);
    console.log(`  ${s.ok ? '✓' : '!'}  ${q.name}: ${s.gefunden} gefunden, ${s.relevant} relevant, ${s.neu} neu (${ms} ms)${s.fehler ? ' – ' + s.fehler : ''}`);
  }

  // Ersatzquellen (ersatzFuer): Fällt die Ersatzquelle aus, während die Hauptquelle funktioniert,
  // ist das kein Problem – dann nicht als Fehler werten (keine Warnung in der Oberfläche).
  for (const s of status) {
    const q = quellen.find(x => x.name === s.name);
    if (!q?.ersatzFuer || s.ok !== false) continue;
    const haupt = status.find(x => x.name === q.ersatzFuer);
    if (haupt?.ok) {
      s.ok = null;
      s.hinweis = `Ersatzquelle nicht erreichbar – nicht benötigt, weil „${q.ersatzFuer}“ funktioniert hat.`;
      console.log(`  (i) ${s.name}: Fehler ignoriert, Hauptquelle „${q.ersatzFuer}“ war erreichbar`);
    }
  }

  // Bestand übernehmen: alles, was in diesem Lauf nicht (erneut) gefunden wurde, bleibt erhalten.
  // Die Ebene kommt immer aus der aktuellen sources.json – so wirken Änderungen dort auch auf alte Meldungen.
  const ebeneVon = new Map(sources.quellen.map(q => [q.name, q.ebene]));
  const alle = new Map(neuGefunden);
  for (const [id, m] of alt) if (!alle.has(id)) alle.set(id, { ...m, ebene: ebeneVon.get(m.quelle) ?? m.ebene });

  // Aufräumen: zu alt raus, quellenübergreifende Dubletten (gleicher Titel aus verschiedenen Quellen) raus.
  // Behalten wird die Meldung der Quelle, die in sources.json weiter oben steht.
  const reihenfolge = new Map(sources.quellen.map((q, i) => [q.name, i]));
  const gesehen = new Map(); // normierter Titel → Quelle
  let meldungen = [...alle.values()]
    .filter(m => new Date(m.datum) >= grenze)
    .sort((a, b) => (reihenfolge.get(a.quelle) ?? 99) - (reihenfolge.get(b.quelle) ?? 99))
    .filter(m => {
      const k = normTitle(m.titel);
      const quelleVorher = gesehen.get(k);
      if (quelleVorher && quelleVorher !== m.quelle) return false;
      gesehen.set(k, m.quelle); return true;
    })
    .sort((a, b) => b.datum.localeCompare(a.datum));

  // Status nicht abgerufener Quellen (bei --quelle) aus dem letzten Lauf übernehmen.
  const statusNamen = new Set(status.map(s => s.name));
  const sourceStatus = [
    ...status,
    ...sources.quellen.filter(q => !statusNamen.has(q.name) && altStatus.has(q.name)).map(q => altStatus.get(q.name))
  ].sort((a, b) => (reihenfolge.get(a.name) ?? 99) - (reihenfolge.get(b.name) ?? 99));

  // Phase 2: Zusammenfassung (abschaltbar).
  let zusammenfassung = { aktiv: false };
  if (istAktiv(settings.zusammenfassung)) {
    const r = await summarize(meldungen, settings.zusammenfassung);
    zusammenfassung = { aktiv: true, anbieter: settings.zusammenfassung.anbieter, ...r };
  }

  const out = {
    stand: jetzt.toISOString(),
    ebenen: sources.ebenen,
    anzahl: meldungen.length,
    zusammenfassung,
    sourceStatus,
    meldungen
  };

  const fehlerhaft = sourceStatus.filter(s => s.aktiv && s.ok === false);
  console.log(`\nGesamt: ${meldungen.length} Meldungen (${[...neuGefunden.values()].filter(m => !alt.has(m.id)).length} neu), ` +
              `${fehlerhaft.length} Quelle(n) mit Fehlern.`);

  if (trocken) { console.log('(--trocken: nichts geschrieben)'); return; }
  await mkdir(dirname(P.news), { recursive: true });
  await writeFile(P.news, JSON.stringify(out, null, 2) + '\n', 'utf8');
  await writeFile(P.detailCache, JSON.stringify(detailCache, null, 1) + '\n', 'utf8');
  console.log(`Geschrieben: ${P.news}`);
}

/**
 * Für Feeds ohne Datum (z. B. DIN): Datum aus der verlinkten Detailseite lesen.
 * Ergebnisse landen in data/detail-cache.json – jede Detailseite wird nur einmal abgerufen.
 * Konfiguration: "datumAusDetailseite": { "muster": "Regex mit einer Gruppe für das Datum" }
 */
async function datumAusDetailseiten(q, eintraege, cache, settings) {
  const re = new RegExp(q.datumAusDetailseite.muster, 'i');
  const offen = [];
  for (const e of eintraege) {
    if (!e.link || parseDate(e.datumRoh)) continue;
    if (e.link in cache) e.datumRoh = cache[e.link] || '';
    else offen.push(e);
  }
  const parallel = 4;
  for (let i = 0; i < offen.length; i += parallel) {
    await Promise.all(offen.slice(i, i + parallel).map(async e => {
      try {
        const html = await fetchText(e.link, { timeoutMs: (settings.timeoutSekunden ?? 30) * 1000, userAgent: settings.userAgent });
        const m = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').match(re);
        e.datumRoh = m ? m[1] : '';
        cache[e.link] = e.datumRoh; // auch "nicht gefunden" merken, damit nicht täglich erneut abgerufen wird
      } catch { /* Netzfehler: beim nächsten Lauf erneut versuchen */ }
    }));
  }
  if (offen.length) console.log(`     ${q.name}: ${offen.length} Detailseite(n) für das Datum abgerufen`);
}

main().catch(e => {
  // Nur Konfigurationsfehler o. Ä. landen hier – Quellenfehler werden oben abgefangen.
  console.error('Abbruch:', e.message);
  process.exit(1);
});
