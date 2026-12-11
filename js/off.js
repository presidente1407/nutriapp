// Client Open Food Facts. Converte i prodotti nel formato interno (valori per 100 g).
// Nota: l'API di ricerca ha un limite di circa 10 richieste/minuto: si cerca solo su richiesta esplicita.

const BASE = 'https://world.openfoodfacts.org';
const CAMPI = 'code,product_name,product_name_it,generic_name_it,brands,nutriments,serving_quantity';

function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function daOFF(p) {
  const n = p.nutriments || {};
  const g = (k) => num(n[`${k}_100g`]);
  let kcal = g('energy-kcal');
  if (kcal == null) {
    const kj = g('energy'); // energy_100g è in kJ
    if (kj != null) kcal = kj / 4.184;
  }
  return {
    id: `off:${p.code}`,
    codice: p.code,
    nome: (p.product_name_it || p.product_name || p.generic_name_it || '').trim() || '(senza nome)',
    marca: (p.brands || '').split(',')[0].trim(),
    fonte: 'off',
    porzione: num(p.serving_quantity),
    per100: {
      kcal,
      proteine: g('proteins'),
      carboidrati: g('carbohydrates'),
      zuccheri: g('sugars'),
      grassi: g('fat'),
      grassi_saturi: g('saturated-fat'),
      fibre: g('fiber'),
      sale: g('salt'),
    },
  };
}

export async function cercaOFF(testo, signal) {
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(testo)}`
    + `&search_simple=1&action=process&json=1&page_size=25&lc=it&fields=${CAMPI}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(r.status === 429 ? 'Troppe ricerche: riprova tra un minuto.' : `Errore ${r.status}`);
  const j = await r.json();
  return (j.products || [])
    .filter((p) => p.code && p.nutriments)
    .map(daOFF)
    .filter((a) => a.per100.kcal != null);
}

/**
 * Cerca un prodotto per codice a barre. Restituisce null se non trovato.
 * Il prodotto può avere per100.kcal null se su OFF mancano i valori nutrizionali.
 */
export async function prodottoOFF(codice, signal) {
  const r = await fetch(`${BASE}/api/v2/product/${encodeURIComponent(codice)}.json?fields=${CAMPI}`, { signal });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Errore ${r.status}`);
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  return daOFF({ ...j.product, code: j.product.code || codice });
}
