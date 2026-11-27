// Einfache Parser ohne Abhängigkeiten.
// Ergebnis je Eintrag: { titel, link, datumRoh, text, volltext }
//   text     = Feed-/Teasertext (für den Auszug)
//   volltext = alles Lesbare des Eintrags (für den Stichwortfilter, inkl. Kategorien/Metadaten)
import { decodeEntities, htmlToText, stripCdata } from './text.mjs';

function tag(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = block.match(re);
  return m ? stripCdata(m[1]).trim() : '';
}

function absolutize(href, base) {
  try { return new URL(decodeEntities(href.trim()), base).href; } catch { return href; }
}

/** RSS 2.0, RSS 1.0 (RDF) und Atom. */
export function parseFeed(xml, quelle) {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const parts = xml.split(isAtom ? /<entry[\s>]/i : /<item[\s>]/i).slice(1);
  return parts.map(raw => {
    const block = raw.split(isAtom ? /<\/entry>/i : /<\/item>/i)[0];
    let link = '';
    if (isAtom) {
      link = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i)?.[1] ||
             block.match(/<link[^>]*href=["']([^"']+)/i)?.[1] || '';
    } else {
      link = tag(block, 'link') || block.match(/<link[^>]*href=["']([^"']+)/i)?.[1] || '';
      if (!link && /isPermaLink=["']?true/i.test(block)) link = tag(block, 'guid');
      if (!link) link = tag(block, 'guid');
    }
    const datumRoh = tag(block, 'pubDate') || tag(block, 'dc:date') || tag(block, 'published') ||
                     tag(block, 'updated') || tag(block, 'meta:ausfertigung');
    let text = htmlToText(tag(block, 'description') || tag(block, 'summary') ||
                          tag(block, 'content:encoded') || tag(block, 'content'));
    if (!text && quelle.auszugFelder) {
      text = quelle.auszugFelder.map(f => htmlToText(tag(block, f))).filter(Boolean).join(' · ');
    }
    return {
      titel: htmlToText(tag(block, 'title')),
      link: link ? absolutize(link, quelle.url) : '',
      datumRoh,
      text,
      volltext: htmlToText(block)
    };
  });
}

/**
 * Einfacher HTML-Listenparser. Die Seite wird an quelle.html.block (Text, der jeden Listeneintrag
 * einleitet) zerlegt. Je Block: erste Überschrift mit Link = Titel/Link, <time datetime> oder
 * TT.MM.JJJJ = Datum, erster <p> nach der Überschrift = Text.
 */
export function parseHtml(html, quelle) {
  const marker = quelle.html?.block;
  if (!marker) throw new Error('html.block fehlt in sources.json');
  const blocks = html.split(marker).slice(1);
  const out = [];
  for (const block of blocks) {
    const h = block.match(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/i);
    if (!h) continue;
    const a = h[2].match(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const afterHeading = block.slice(h.index + h[0].length);
    const paras = [...afterHeading.matchAll(/<p(\s[^>]*)?>([\s\S]*?)<\/p>/gi)]
      .filter(p => !/class=["'][^"']*\b(info|more)\b/i.test(p[1] || ''))
      .map(p => htmlToText(p[2]))
      .filter(Boolean);
    const datumRoh = block.match(/<time[^>]*datetime=["']([^"']+)/i)?.[1] ||
                     htmlToText(block).match(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/)?.[0] || '';
    out.push({
      titel: htmlToText(a[2]),
      link: absolutize(a[1], quelle.url),
      datumRoh,
      text: paras[0] || '',
      volltext: htmlToText(block)
    });
  }
  return out;
}
