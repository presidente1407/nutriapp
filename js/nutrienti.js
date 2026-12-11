// Definizione dei nutrienti e funzioni di calcolo.
// Tutti i valori degli alimenti sono normalizzati PER 100 g (oggetto per100)
// e vengono scalati sulla porzione solo al momento del calcolo.

export const NUTRIENTI = [
  { k: 'kcal',          label: 'Energia',          u: 'kcal', dec: 0 },
  { k: 'proteine',      label: 'Proteine',         u: 'g',    dec: 1 },
  { k: 'carboidrati',   label: 'Carboidrati',      u: 'g',    dec: 1 },
  { k: 'zuccheri',      label: 'di cui zuccheri',  u: 'g',    dec: 1, sub: true },
  { k: 'grassi',        label: 'Grassi',           u: 'g',    dec: 1 },
  { k: 'grassi_saturi', label: 'di cui saturi',    u: 'g',    dec: 1, sub: true },
  { k: 'fibre',         label: 'Fibre',            u: 'g',    dec: 1 },
  { k: 'sale',          label: 'Sale',             u: 'g',    dec: 2 },
];

export const PASTI = [
  { k: 'colazione', label: 'Colazione' },
  { k: 'pranzo',    label: 'Pranzo' },
  { k: 'cena',      label: 'Cena' },
  { k: 'spuntini',  label: 'Spuntini' },
];

/** Valori per una porzione di `grammi` partendo dai valori per 100 g. null resta null (dato mancante). */
export function scala(per100, grammi) {
  const out = {};
  for (const n of NUTRIENTI) {
    const v = per100 ? per100[n.k] : null;
    out[n.k] = v == null ? null : (v * grammi) / 100;
  }
  return out;
}

/** Somma più insiemi di valori; i dati mancanti contano 0. */
export function somma(lista) {
  const out = {};
  for (const n of NUTRIENTI) out[n.k] = 0;
  for (const v of lista) {
    for (const n of NUTRIENTI) out[n.k] += v[n.k] ?? 0;
  }
  return out;
}

/** Converte un testo in numero accettando la virgola. '' -> null, non valido -> NaN. */
export function parseNum(s) {
  if (typeof s === 'number') return s;
  const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export function fmt(v, dec = 1) {
  if (v == null || Number.isNaN(v)) return '–';
  return v.toLocaleString('it-IT', { maximumFractionDigits: dec, minimumFractionDigits: 0 });
}

/** Testo normalizzato per la ricerca: minuscolo, senza accenti. */
export function normalizza(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Data locale in formato YYYY-MM-DD. */
export function dataISO(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export function spostaGiorni(iso, delta) {
  const [y, m, g] = iso.split('-').map(Number);
  return dataISO(new Date(y, m - 1, g + delta));
}
