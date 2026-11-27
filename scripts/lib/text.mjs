// Hilfsfunktionen für Text: Entities, HTML bereinigen, kürzen, Datum, Hash.
import { createHash } from 'node:crypto';

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
  eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', ccedil: 'ç',
  ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', sbquo: '‚', laquo: '«', raquo: '»', euro: '€',
  sect: '§', shy: '', bull: '•', middot: '·', deg: '°', copy: '©', reg: '®',
  sup2: '²', sup3: '³', times: '×', frac12: '½'
};

export function decodeEntities(s) {
  if (!s) return '';
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch { return m; }
    }
    return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
  });
}

export function stripCdata(s) {
  return (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/** HTML → reiner Text. Entities werden zweimal dekodiert, weil viele Feeds HTML escaped einbetten. */
export function htmlToText(s) {
  let t = stripCdata(s || '');
  t = decodeEntities(t); // &lt;p&gt; → <p>
  t = t
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h\d)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t);
  return t.replace(/[ \s]+/g, ' ').trim();
}

/** Kürzt auf max Zeichen (inkl. „…“), möglichst an einer Wortgrenze. */
export function truncate(s, max) {
  if (!s || s.length <= max) return s || '';
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–-]+$/, '') + '…';
}

export function hashId(url) {
  const norm = (url || '').trim().replace(/#.*$/, '').replace(/\/+$/, '');
  return createHash('sha1').update(norm).digest('hex').slice(0, 16);
}

const MONATE = { januar: 1, februar: 2, märz: 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 };

/** Datum aus RFC 822, ISO 8601, "TT.MM.JJJJ" oder "1. November 2026". Liefert Date oder null. */
export function parseDate(raw) {
  if (!raw) return null;
  const s = decodeEntities(String(raw)).trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) return mk(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})\.\s*([A-Za-zäÄ]+)\s+(\d{4})/);
  if (m && MONATE[m[2].toLowerCase()]) return mk(+m[3], MONATE[m[2].toLowerCase()], +m[1]);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, mo, d] = s.split('-').map(Number); return mk(y, mo, d); }
  if (/^\d{4}-\d{2}$/.test(s)) { const [y, mo] = s.split('-').map(Number); return mk(y, mo, 1); } // z. B. DIN-Ausgabe "2026-11"
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

// Reine Datumsangaben als 12:00 Uhr UTC speichern, damit sie in jeder Zeitzone auf denselben Tag fallen.
function mk(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  return isNaN(dt) ? null : dt;
}

/** Für Vergleiche: nur Buchstaben/Ziffern, klein. */
export function normTitle(s) {
  return (s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
}
