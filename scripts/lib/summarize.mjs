// Phase 2: KI-Kurzzusammenfassung (2–3 Sätze, Deutsch, sachlich).
//
// Dieser Schritt ist abschaltbar (config/settings.json → zusammenfassung.aktiv oder
// Umgebungsvariable ZUSAMMENFASSUNG=an|aus) und bearbeitet nur Meldungen mit zusammenfassung === null.
// Der API-Key wird aus einer Umgebungsvariable gelesen (Standard: SUMMARY_API_KEY), die die
// GitHub Action aus einem gleichnamigen Secret befüllt.
//
// Einen Anbieter ergänzen: unten in ANBIETER eine async-Funktion
//   ({ meldung, prompt, modell, apiKey }) => string
// eintragen und in settings.json unter zusammenfassung.anbieter auswählen.

const ANBIETER = {
  // Testanbieter ohne KI: nimmt die ersten zwei Sätze des Auszugs. Dient nur dazu,
  // den Ablauf und die Anzeige in der Oberfläche zu prüfen.
  async test({ meldung }) {
    const saetze = (meldung.auszug || '').replace(/…$/, '').match(/[^.!?]+[.!?]/g) || [];
    return saetze.slice(0, 2).join(' ').trim() || meldung.auszug || meldung.titel;
  },

  // Platzhalter für Phase 2 – hier den HTTP-Aufruf des gewählten Anbieters einbauen.
  async anthropic() { throw new Error('Anbieter "anthropic" ist noch nicht umgesetzt (Phase 2).'); },
  async openai() { throw new Error('Anbieter "openai" ist noch nicht umgesetzt (Phase 2).'); }
};

export function istAktiv(cfg) {
  const env = (process.env.ZUSAMMENFASSUNG || '').toLowerCase();
  if (env === 'an' || env === 'true' || env === '1') return true;
  if (env === 'aus' || env === 'false' || env === '0') return false;
  return !!cfg?.aktiv;
}

/** Ergänzt zusammenfassung bei bis zu cfg.maxProLauf Meldungen. Gibt eine Statuszeile zurück. */
export async function summarize(meldungen, cfg, log = console.log) {
  const fn = ANBIETER[cfg.anbieter];
  if (!fn) return { ok: false, fehler: `Unbekannter Anbieter "${cfg.anbieter}"`, bearbeitet: 0 };
  const apiKey = process.env[cfg.apiKeyUmgebungsvariable || 'SUMMARY_API_KEY'] || '';
  if (!apiKey && cfg.anbieter !== 'test') {
    return { ok: false, fehler: `API-Key fehlt (Umgebungsvariable ${cfg.apiKeyUmgebungsvariable})`, bearbeitet: 0 };
  }
  const offen = meldungen.filter(m => m.zusammenfassung == null)
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .slice(0, cfg.maxProLauf ?? 25);
  let bearbeitet = 0, fehler = 0, letzterFehler = null;
  for (const meldung of offen) {
    try {
      const text = await fn({ meldung, prompt: cfg.prompt, modell: cfg.modell, apiKey });
      if (text) { meldung.zusammenfassung = text.trim(); bearbeitet++; }
    } catch (e) {
      fehler++; letzterFehler = e.message;
      if (fehler >= 3) break; // bei Dauerfehlern nicht alle Meldungen durchprobieren
    }
  }
  log(`  Zusammenfassung (${cfg.anbieter}): ${bearbeitet} ergänzt, ${fehler} Fehler, ${meldungen.filter(m => m.zusammenfassung == null).length} noch offen`);
  return { ok: fehler === 0, fehler: letzterFehler, bearbeitet };
}
