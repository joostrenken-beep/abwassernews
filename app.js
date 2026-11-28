// Abwasser-Recht aktuell – Oberfläche ohne Framework.
// Lädt data/news.json einmal und filtert danach rein im Browser.
'use strict';

(() => {
  const $ = sel => document.querySelector(sel);
  const EBENEN_STD = { 1: 'DWA-Regelwerk', 2: 'DIN-Normen', 3: 'EU-Recht', 4: 'Bundesrecht', 5: 'Landesrecht Niedersachsen' };
  const EBENEN_KURZ = { 1: 'DWA', 2: 'DIN', 3: 'EU', 4: 'Bund', 5: 'Niedersachsen' };
  const CHIP_KURZ = { 1: 'DWA', 2: 'DIN', 3: 'EU', 4: 'Bund', 5: 'Nds.' }; // passt mobil in eine Zeile

  const state = { ebenen: new Set(), quelle: '', tage: 365, suche: '' };
  let daten = { meldungen: [], sourceStatus: [], ebenen: EBENEN_STD };
  let ebenenNamen = EBENEN_STD;

  const fmtDatum = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
  const fmtStand = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });
  const fmtLang = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });

  // Suchtext normalisieren: klein, ohne Akzente, ß→ss (damit „Klarschlamm“/„Klärschlamm“ und „Strasse“ passen)
  const norm = s => (s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');

  // ---------- URL-Hash <-> Filterzustand (Filter lassen sich als Link teilen) ----------
  function ausHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    state.ebenen = new Set((p.get('ebene') || '').split(',').filter(x => /^[1-5]$/.test(x)).map(Number));
    state.quelle = p.get('quelle') || '';
    state.tage = [7, 30, 365].includes(+p.get('tage')) ? +p.get('tage') : 365;
    state.suche = p.get('q') || '';
  }
  function inHash() {
    const p = new URLSearchParams();
    if (state.ebenen.size) p.set('ebene', [...state.ebenen].sort().join(','));
    if (state.quelle) p.set('quelle', state.quelle);
    if (state.tage !== 365) p.set('tage', state.tage);
    if (state.suche) p.set('q', state.suche);
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }

  // ---------- Aufbau der Bedienelemente ----------
  function baueChips() {
    const box = $('#ebenen');
    box.innerHTML = '';
    Object.keys(ebenenNamen).forEach(k => {
      const n = Number(k);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip e${n}`;
      b.dataset.ebene = n;
      b.textContent = CHIP_KURZ[n] || ebenenNamen[k];
      b.title = ebenenNamen[k];
      b.setAttribute('aria-label', ebenenNamen[k]);
      b.setAttribute('aria-pressed', state.ebenen.has(n));
      b.addEventListener('click', () => {
        state.ebenen.has(n) ? state.ebenen.delete(n) : state.ebenen.add(n);
        b.setAttribute('aria-pressed', state.ebenen.has(n));
        aktualisieren();
      });
      box.appendChild(b);
    });
  }

  function baueQuellen() {
    const sel = $('#quelle');
    const namen = [...new Set(daten.meldungen.map(m => m.quelle))];
    const reihenfolge = new Map(daten.sourceStatus.map((s, i) => [s.name, i]));
    namen.sort((a, b) => (reihenfolge.get(a) ?? 99) - (reihenfolge.get(b) ?? 99) || a.localeCompare(b, 'de'));
    sel.length = 1;
    for (const n of namen) {
      const anz = daten.meldungen.filter(m => m.quelle === n).length;
      const o = new Option(`${n} (${anz})`, n);
      sel.add(o);
    }
    if (state.quelle && !namen.includes(state.quelle)) state.quelle = '';
    sel.value = state.quelle;
  }

  // ---------- Kopfzeile, Warnhinweis, Quellentabelle ----------
  function zeigeStand() {
    const stand = daten.stand ? new Date(daten.stand) : null;
    $('#stand').textContent = stand ? `Stand: ${fmtStand.format(stand)} Uhr` : 'Stand: unbekannt';
    if (stand) $('#stand').title = fmtLang.format(stand);

    const fehler = daten.sourceStatus.filter(s => s.aktiv && s.ok === false);
    const w = $('#warnung');
    if (fehler.length) {
      $('#warnung-text').textContent = fehler.length === 1
        ? '1 Quelle konnte beim letzten Abruf nicht gelesen werden'
        : `${fehler.length} Quellen konnten beim letzten Abruf nicht gelesen werden`;
      const ul = $('#warnung-liste');
      ul.innerHTML = '';
      for (const s of fehler) {
        const li = document.createElement('li');
        li.textContent = `${s.name}: ${s.fehler || 'Fehler'}`;
        ul.appendChild(li);
      }
      w.hidden = false;
    } else {
      w.hidden = true;
    }

    const tb = $('#quellen-tabelle');
    tb.innerHTML = '';
    for (const s of daten.sourceStatus) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      const a = document.createElement('a');
      a.href = s.url; a.textContent = s.name; a.target = '_blank'; a.rel = 'noopener noreferrer';
      tdName.appendChild(a);
      const tdE = document.createElement('td');
      tdE.textContent = EBENEN_KURZ[s.ebene] || s.ebene;
      const tdS = document.createElement('td');
      if (!s.aktiv) { tdS.textContent = 'deaktiviert'; tdS.className = 'aus'; tdS.title = s.hinweis || ''; }
      else if (s.ok) { tdS.textContent = 'OK'; tdS.className = 'ok'; }
      else if (s.ok === null) { tdS.textContent = 'nicht benötigt'; tdS.className = 'aus'; tdS.title = [s.hinweis, s.fehler].filter(Boolean).join(' – '); }
      else { tdS.textContent = 'Fehler'; tdS.className = 'fehl'; tdS.title = s.fehler || ''; }
      const tdT = document.createElement('td');
      tdT.textContent = s.aktiv ? `${s.relevant} von ${s.gefunden}` : '–';
      tr.append(tdName, tdE, tdS, tdT);
      tb.appendChild(tr);
    }
  }

  // ---------- Filtern und Darstellen ----------
  function gefiltert() {
    const grenze = Date.now() - state.tage * 86400000;
    const woerter = norm(state.suche).split(/\s+/).filter(Boolean);
    return daten.meldungen.filter(m => {
      if (state.ebenen.size && !state.ebenen.has(m.ebene)) return false;
      if (state.quelle && m.quelle !== state.quelle) return false;
      if (new Date(m.datum).getTime() < grenze) return false;
      if (woerter.length) {
        const hay = m._such || (m._such = norm(`${m.titel} ${m.auszug || ''} ${m.zusammenfassung || ''}`));
        if (!woerter.every(w => hay.includes(w))) return false;
      }
      return true;
    });
  }

  // Text mit hervorgehobenen Suchbegriffen sicher (ohne innerHTML) in ein Element schreiben.
  function schreibeMitTreffer(el, text) {
    const woerter = norm(state.suche).split(/\s+/).filter(w => w.length > 1);
    if (!woerter.length) { el.append(text); return; }
    const n = norm(text);
    // norm() verändert die Länge bei ß→ss; dann ohne Hervorhebung ausgeben
    if (n.length !== text.length) { el.append(text); return; }
    const marks = [];
    for (const w of woerter) {
      let i = 0;
      while ((i = n.indexOf(w, i)) !== -1) { marks.push([i, i + w.length]); i += w.length; }
    }
    if (!marks.length) { el.append(text); return; }
    marks.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [s, e] of marks) {
      if (s < pos) continue;
      el.append(text.slice(pos, s));
      const mk = document.createElement('mark');
      mk.textContent = text.slice(s, e);
      el.append(mk);
      pos = e;
    }
    el.append(text.slice(pos));
  }

  function relativ(d) {
    const heute = new Date(); heute.setHours(0, 0, 0, 0);
    const tag = new Date(d); tag.setHours(0, 0, 0, 0);
    const diff = Math.round((heute - tag) / 86400000);
    if (diff === 0) return 'heute';
    if (diff === 1) return 'gestern';
    return fmtDatum.format(d);
  }

  const tpl = $('#karte');
  const externIcon = '<svg class="extern" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14V3zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg>';

  function render() {
    const liste = $('#liste');
    const treffer = gefiltert();
    liste.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const m of treffer) {
      const node = tpl.content.firstElementChild.cloneNode(true);
      node.classList.add(`e${m.ebene}`);
      const badge = node.querySelector('.badge');
      badge.textContent = EBENEN_KURZ[m.ebene] || ebenenNamen[m.ebene];
      badge.title = ebenenNamen[m.ebene] || '';
      node.querySelector('.quelle').textContent = m.quelle;
      const t = node.querySelector('time');
      const d = new Date(m.datum);
      t.dateTime = m.datum;
      t.textContent = (m.datumGeschaetzt ? 'erfasst ' : '') + relativ(d);
      t.title = m.datumGeschaetzt ? `Die Quelle nennt kein Datum – erstmals erfasst am ${fmtDatum.format(d)}` : fmtLang.format(d);
      const a = node.querySelector('h2 a');
      a.href = m.link;
      schreibeMitTreffer(a, m.titel);
      a.insertAdjacentHTML('beforeend', externIcon);
      const sr = document.createElement('span');
      sr.className = 'visually-hidden';
      sr.textContent = ` (${ebenenNamen[m.ebene]}, ${m.quelle}, öffnet Originalquelle in neuem Tab)`;
      a.append(sr);
      const p = node.querySelector('.text');
      if (m.zusammenfassung) {
        const l = document.createElement('span');
        l.className = 'label'; l.textContent = 'Kurz gefasst';
        p.append(l);
        schreibeMitTreffer(p, m.zusammenfassung);
      } else if (m.auszug) {
        schreibeMitTreffer(p, m.auszug);
      } else {
        p.remove();
      }
      frag.appendChild(node);
    }
    if (!treffer.length) {
      const leer = document.createElement('div');
      leer.className = 'leer';
      leer.innerHTML = daten.meldungen.length
        ? '<strong>Keine Meldungen gefunden</strong>Passe die Filter an oder wähle einen längeren Zeitraum.'
        : '<strong>Noch keine Meldungen</strong>Der erste Abruf ist noch nicht gelaufen.';
      frag.appendChild(leer);
    }
    liste.appendChild(frag);

    const gesamt = daten.meldungen.length;
    $('#anzahl').textContent = treffer.length === gesamt
      ? `${gesamt} Meldungen`
      : `${treffer.length} von ${gesamt} Meldungen`;
    const aktiv = state.ebenen.size || state.quelle || state.tage !== 365 || state.suche;
    $('#zuruecksetzen').hidden = !aktiv;
  }

  function aktualisieren() { inHash(); render(); }

  function controlsAusState() {
    $('#suche').value = state.suche;
    $('#quelle').value = state.quelle;
    const r = document.querySelector(`input[name="zeitraum"][value="${state.tage}"]`);
    if (r) r.checked = true;
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', state.ebenen.has(+c.dataset.ebene)));
  }

  function verdrahten() {
    let t;
    $('#suche').addEventListener('input', e => {
      clearTimeout(t);
      t = setTimeout(() => { state.suche = e.target.value.trim(); aktualisieren(); }, 120);
    });
    $('#suche').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); $('#liste').focus(); }
    });
    $('#quelle').addEventListener('change', e => { state.quelle = e.target.value; aktualisieren(); });
    document.querySelectorAll('input[name="zeitraum"]').forEach(r =>
      r.addEventListener('change', e => { state.tage = +e.target.value; aktualisieren(); }));
    $('#zuruecksetzen').addEventListener('click', () => {
      state.ebenen.clear(); state.quelle = ''; state.tage = 365; state.suche = '';
      controlsAusState(); aktualisieren(); $('#suche').focus();
    });
    window.addEventListener('hashchange', () => { ausHash(); controlsAusState(); render(); });
  }

  async function start() {
    ausHash();
    baueChips();
    verdrahten();
    try {
      const res = await fetch('data/news.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      daten = await res.json();
      daten.meldungen = (daten.meldungen || []).sort((a, b) => b.datum.localeCompare(a.datum));
      daten.sourceStatus = daten.sourceStatus || [];
      if (daten.ebenen) { ebenenNamen = { ...EBENEN_STD, ...daten.ebenen }; baueChips(); }
    } catch (e) {
      $('#stand').textContent = 'Meldungen konnten nicht geladen werden';
      $('#liste').innerHTML = '';
      const d = document.createElement('div');
      d.className = 'leer';
      d.innerHTML = '<strong>Daten nicht erreichbar</strong>';
      d.append(`data/news.json konnte nicht geladen werden (${e.message}). Bei lokaler Nutzung bitte über einen Webserver öffnen, z. B. „npx serve“ oder „python3 -m http.server“.`);
      $('#liste').appendChild(d);
      return;
    }
    baueQuellen();
    zeigeStand();
    controlsAusState();
    render();
  }

  start();
})();
