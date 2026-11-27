// Abruf einer URL als Text. Erst eingebautes fetch, bei Fehlern ein zweiter Versuch mit curl
// (manche Behördenserver reagieren auf fetch empfindlich; curl ist auf GitHub-Runnern vorhanden).
import { execFile } from 'node:child_process';

export async function fetchText(url, { timeoutMs = 30000, userAgent } = {}) {
  let firstError;
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': userAgent,
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
        'accept-language': 'de-DE,de;q=0.9,en;q=0.5'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    return decode(buf, res.headers.get('content-type'));
  } catch (e) {
    firstError = e;
  }
  try {
    const buf = await curl(url, timeoutMs, userAgent);
    return decode(buf, null);
  } catch (e) {
    const a = firstError?.cause?.code || firstError?.message || String(firstError);
    throw new Error(`fetch: ${a}; curl: ${e.message}`);
  }
}

function curl(url, timeoutMs, userAgent) {
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sSL', '--fail', '--retry', '2', '--retry-delay', '3', '--retry-all-errors', '--max-time', String(Math.ceil(timeoutMs / 1000) + 10), '-A', userAgent, url],
      { encoding: 'buffer', maxBuffer: 30 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error((stderr?.toString() || err.message).trim().split('\n').pop()));
        resolve(stdout);
      });
  });
}

/** Zeichensatz aus Header, XML-Deklaration oder meta-Tag ermitteln; Standard UTF-8. */
function decode(buf, contentType) {
  const head = buf.subarray(0, 2048).toString('latin1');
  const cs =
    (contentType || '').match(/charset=["']?([\w-]+)/i)?.[1] ||
    head.match(/<\?xml[^>]*encoding=["']([\w-]+)/i)?.[1] ||
    head.match(/<meta[^>]*charset=["']?([\w-]+)/i)?.[1] ||
    'utf-8';
  let label = cs.toLowerCase();
  if (label === 'iso-8859-1' || label === 'latin1') label = 'windows-1252';
  try {
    return new TextDecoder(label).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
  }
}
