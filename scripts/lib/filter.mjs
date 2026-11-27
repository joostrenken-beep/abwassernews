// Relevanzfilter über Stichworte (ohne KI).

function compile(list) {
  return (list || []).map(k => {
    if (k.startsWith('re:')) return new RegExp(k.slice(3), 'iu');
    const esc = k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(esc, 'iu');
  });
}

export function createFilter(keywords) {
  const inc = compile(keywords.einschluss);
  const exc = compile(keywords.ausschluss);
  const cache = new Map();
  return {
    /**
     * Ausschluss gilt für alle Quellen, Einschluss nur für Quellen mit filtern: true.
     * quelle.zusatzStichworte ergänzt die Einschlussliste nur für diese Quelle.
     */
    pruefe(eintrag, quelle) {
      const filtern = quelle.filtern !== false;
      if (!cache.has(quelle)) cache.set(quelle, [...inc, ...compile(quelle.zusatzStichworte)]);
      const liste = cache.get(quelle);
      const text = `${eintrag.titel} ${eintrag.volltext || eintrag.text}`;
      const aus = exc.find(r => r.test(text));
      if (aus) return { relevant: false, grund: `Ausschluss ${aus}` };
      if (!filtern) return { relevant: true };
      const treffer = liste.find(r => r.test(text));
      return treffer ? { relevant: true, treffer: treffer.source } : { relevant: false, grund: 'kein Stichwort' };
    }
  };
}
