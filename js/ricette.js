// Sezione Ricette: ricette suggerite (data/ricette-base.json) e ricette personali (IndexedDB).
// I valori nutrizionali si calcolano sempre dagli ingredienti (per100 x grammi).
// Una ricetta va nel diario come "alimento" con valori per 100 g e porzione = peso di una porzione.

import { db } from './db.js';
import {
  NUTRIENTI, PASTI, scala, somma, parseNum, fmt, normalizza,
} from './nutrienti.js';
import { $, esc, toast, nuovoId } from './ui.js';

export const DIETE = [
  { k: 'vegetariana', label: 'Vegetariana' },
  { k: 'vegana', label: 'Vegana' },
  { k: 'senza_glutine', label: 'Senza glutine' },
  { k: 'senza_lattosio', label: 'Senza lattosio' },
];

// Profili nutrizionali: calcolati automaticamente sui valori PER PORZIONE.
export const PROFILI = [
  { k: 'leggera',  label: 'Leggera',           info: '≤ 400 kcal',   test: (v) => v.kcal <= 400 },
  { k: 'proteica', label: 'Proteica',          info: '≥ 20 g prot.', test: (v) => v.proteine >= 20 },
  { k: 'lowcarb',  label: 'Pochi carboidrati', info: '≤ 20 g carb.', test: (v) => v.carboidrati <= 20 },
  { k: 'fibre',    label: 'Ricca di fibre',    info: '≥ 6 g fibre',  test: (v) => v.fibre >= 6 },
];

const etichettaDieta = (k) => DIETE.find((d) => d.k === k)?.label ?? k;
const etichettaProfilo = (k) => PROFILI.find((p) => p.k === k)?.label ?? k;

export function calcola(r) {
  const pesoTot = r.ingredienti.reduce((s, i) => s + i.grammi, 0);
  const totale = somma(r.ingredienti.map((i) => scala(i.per100, i.grammi)));
  const perPorzione = {};
  const per100 = {};
  for (const n of NUTRIENTI) {
    perPorzione[n.k] = totale[n.k] / r.porzioni;
    per100[n.k] = pesoTot > 0 ? (totale[n.k] * 100) / pesoTot : 0;
  }
  return {
    pesoTot,
    pesoPorzione: pesoTot / r.porzioni,
    perPorzione,
    per100,
    profili: PROFILI.filter((p) => p.test(perPorzione)).map((p) => p.k),
    incompleto: r.ingredienti.some((i) => NUTRIENTI.some((n) => i.per100?.[n.k] == null)),
  };
}

export function comeAlimento(r) {
  const c = calcola(r);
  return {
    id: `ricetta:${r.id}`,
    nome: r.nome,
    marca: r.fonte === 'custom' ? 'Mia ricetta' : 'Ricetta',
    fonte: 'ricetta',
    porzione: Math.round(c.pesoPorzione),
    per100: c.per100,
  };
}

// ---------- stato del modulo ----------
const R = {
  ctx: null,
  base: [],
  mie: [],
  filtri: { testo: '', pasto: null, diete: new Set(), profili: new Set(), soloMie: false },
  aperta: null,     // ricetta mostrata nel dettaglio
  porzVista: 1,     // porzioni per cui scalare gli ingredienti nel dettaglio
  bozza: null,      // ricetta in modifica nell'editor
};

const tutte = () => [...R.mie, ...R.base];
const trova = (id) => tutte().find((r) => r.id === id);

export function ricetteComeAlimenti() {
  return tutte().map(comeAlimento);
}

// ---------- caricamento ----------
async function caricaMie() {
  R.mie = (await db.getAll('ricette')).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
}

async function caricaBase(alimentiBase) {
  const mappa = new Map(alimentiBase.map((a) => [a.id, a]));
  const j = await (await fetch('data/ricette-base.json')).json();
  R.base = j.ricette.map((r) => ({
    ...r,
    fonte: 'base',
    procedimento: r.procedimento ?? [],
    ingredienti: r.ingredienti
      .map(([id, grammi]) => {
        const a = mappa.get(`base:${id}`);
        if (!a) console.warn(`Ricetta «${r.nome}»: ingrediente base:${id} non trovato`);
        return a ? { id: a.id, nome: a.nome, grammi, per100: a.per100 } : null;
      })
      .filter(Boolean),
  }));
}

// ---------- elenco e filtri ----------
function passaFiltri(r, c) {
  const f = R.filtri;
  if (f.soloMie && r.fonte !== 'custom') return false;
  if (f.pasto && !r.pasti.includes(f.pasto)) return false;
  for (const d of f.diete) if (!r.diete.includes(d)) return false;
  for (const p of f.profili) if (!c.profili.includes(p)) return false;
  if (f.testo) {
    const testo = normalizza(`${r.nome} ${r.ingredienti.map((i) => i.nome).join(' ')}`);
    if (!normalizza(f.testo).split(/\s+/).every((p) => testo.includes(p))) return false;
  }
  return true;
}

function renderChips() {
  const f = R.filtri;
  const chip = (filtro, label, attivo, info = '') => `<button type="button" class="chip" data-filtro="${filtro}"
      aria-pressed="${attivo}">${esc(label)}${info ? ` <small>${esc(info)}</small>` : ''}</button>`;
  $('#r-chips').innerHTML = `
    <p class="chips-titolo">Pasto</p>
    <div class="chips">${PASTI.map((p) => chip(`pasto:${p.k}`, p.label, f.pasto === p.k)).join('')}</div>
    <p class="chips-titolo">Dieta</p>
    <div class="chips">${DIETE.map((d) => chip(`dieta:${d.k}`, d.label, f.diete.has(d.k))).join('')}</div>
    <p class="chips-titolo">Valori per porzione</p>
    <div class="chips">${PROFILI.map((p) => chip(`profilo:${p.k}`, p.label, f.profili.has(p.k), p.info)).join('')}</div>
    <p class="chips-titolo">Origine</p>
    <div class="chips">${chip('mie', 'Solo le mie ricette', f.soloMie)}</div>
    <button type="button" class="btn btn-piccolo" data-filtro="azzera">Azzera filtri</button>`;
  const n = (f.pasto ? 1 : 0) + f.diete.size + f.profili.size + (f.soloMie ? 1 : 0);
  $('#r-nfiltri').textContent = n ? `(${n} attivi)` : '';
}

export function renderRicette() {
  renderChips();
  const lista = tutte()
    .map((r) => ({ r, c: calcola(r) }))
    .filter(({ r, c }) => passaFiltri(r, c));
  $('#r-conteggio').textContent = `${lista.length} ricett${lista.length === 1 ? 'a' : 'e'}`;
  $('#r-lista').innerHTML = lista.length
    ? lista.map(({ r, c }) => `<li><button type="button" class="riga ricetta" data-ricetta="${esc(r.id)}">
        <div class="n">
          <div>${esc(r.nome)}</div>
          <small>${r.fonte === 'custom' ? '<span class="fonte custom">MIA</span>' : ''}${r.porzioni} porz.${r.tempo ? ` · ${r.tempo} min` : ''}
            · P ${fmt(c.perPorzione.proteine, 0)} · C ${fmt(c.perPorzione.carboidrati, 0)} · G ${fmt(c.perPorzione.grassi, 0)}</small>
          <div class="tags">${[...r.diete.map(etichettaDieta), ...c.profili.map(etichettaProfilo)]
            .map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        </div>
        <span class="k">${fmt(c.perPorzione.kcal, 0)}<small> kcal/porz.</small></span>
      </button></li>`).join('')
    : '<li class="vuoto">Nessuna ricetta con questi filtri.</li>';
}

function cambiaFiltro(valore) {
  const f = R.filtri;
  const [tipo, k] = valore.split(':');
  if (tipo === 'pasto') f.pasto = f.pasto === k ? null : k;
  else if (tipo === 'dieta') f.diete.has(k) ? f.diete.delete(k) : f.diete.add(k);
  else if (tipo === 'profilo') f.profili.has(k) ? f.profili.delete(k) : f.profili.add(k);
  else if (tipo === 'mie') f.soloMie = !f.soloMie;
  else if (tipo === 'azzera') {
    f.pasto = null; f.diete.clear(); f.profili.clear(); f.soloMie = false;
  }
  renderRicette();
}

// ---------- dettaglio ----------
function renderDettaglio() {
  const r = R.aperta;
  const c = calcola(r);
  const k = R.porzVista / r.porzioni;
  const tags = [...r.diete.map(etichettaDieta), ...c.profili.map(etichettaProfilo)];
  $('#ric-corpo').innerHTML = `
    <h2>${esc(r.nome)}</h2>
    <p class="sotto">${r.fonte === 'custom' ? 'Mia ricetta' : 'Ricetta suggerita'} · ${r.porzioni} porzion${r.porzioni === 1 ? 'e' : 'i'}${r.tempo ? ` · ${r.tempo} min` : ''}</p>
    ${tags.length ? `<div class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="card evidenza"><b>${fmt(c.perPorzione.kcal, 0)} kcal</b> per porzione
      <small>(circa ${fmt(c.pesoPorzione, 0)} g a crudo)</small></div>

    <div class="riga-titolo"><h3>Ingredienti</h3>
      <div class="stepper" role="group" aria-label="Porzioni">
        <button type="button" class="icon-btn" data-porz="-1" aria-label="Meno porzioni">−</button>
        <span>${R.porzVista} porz.</span>
        <button type="button" class="icon-btn" data-porz="1" aria-label="Più porzioni">+</button>
      </div></div>
    <ul class="ingr">${r.ingredienti.map((i) => `<li><span>${esc(i.nome)}</span><b>${fmt(i.grammi * k, 0)} g</b></li>`).join('')}</ul>

    ${r.procedimento.length ? `<h3>Preparazione</h3><ol class="passi">${r.procedimento.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}

    <h3>Valori per porzione</h3>
    <table class="tabella"><tbody>${NUTRIENTI.map((n) => `<tr class="${n.sub ? 'sub' : ''}">
      <td>${n.label}</td><td>${fmt(c.perPorzione[n.k], n.dec)} ${n.u}</td></tr>`).join('')}</tbody></table>
    <p class="nota">Calcolati sugli ingredienti a crudo; sale, spezie ed erbe esclusi.
    ${c.incompleto ? 'Alcuni ingredienti non hanno tutti i valori. ' : ''}Le diete indicate dipendono
    dai prodotti usati: per celiachia o intolleranze controlla sempre le etichette.</p>`;
  const mia = r.fonte === 'custom';
  $('#ric-elimina').hidden = !mia;
  $('#ric-modifica').textContent = mia ? 'Modifica' : 'Copia e modifica';
}

function apriDettaglio(id) {
  const r = trova(id);
  if (!r) return;
  R.aperta = r;
  R.porzVista = r.porzioni;
  renderDettaglio();
  $('#dlg-ricetta').showModal();
  $('#ric-corpo').scrollTop = 0;
}

async function eliminaRicetta() {
  const r = R.aperta;
  if (!r || r.fonte !== 'custom' || !confirm(`Eliminare la ricetta «${r.nome}»?`)) return;
  await db.delete('ricette', r.id);
  await caricaMie();
  $('#dlg-ricetta').close();
  toast('Ricetta eliminata');
  renderRicette();
}

// ---------- editor ----------
function apriEditor(ricetta = null, copia = false) {
  R.bozza = ricetta
    ? {
      ...structuredClone(ricetta),
      id: copia ? null : ricetta.id,
      nome: copia ? `${ricetta.nome} (mia)` : ricetta.nome,
      fonte: 'custom',
    }
    : { id: null, nome: '', porzioni: 2, tempo: null, pasti: [], diete: [], ingredienti: [], procedimento: [], fonte: 'custom' };
  const f = $('#form-ricetta');
  f.reset();
  $('#ed-titolo').textContent = R.bozza.id ? 'Modifica ricetta' : 'Nuova ricetta';
  $('#ed-errore').textContent = '';
  f.nome.value = R.bozza.nome;
  f.porzioni.value = R.bozza.porzioni;
  f.tempo.value = R.bozza.tempo ?? '';
  f.procedimento.value = R.bozza.procedimento.join('\n');
  $('#ed-pasti').innerHTML = PASTI.map((p) => `<label class="check"><input type="checkbox" name="pasti" value="${p.k}"
    ${R.bozza.pasti.includes(p.k) ? 'checked' : ''}> ${p.label}</label>`).join('');
  $('#ed-diete').innerHTML = DIETE.map((d) => `<label class="check"><input type="checkbox" name="diete" value="${d.k}"
    ${R.bozza.diete.includes(d.k) ? 'checked' : ''}> ${d.label}</label>`).join('');
  $('#ed-cerca').value = '';
  $('#ed-risultati').innerHTML = '';
  renderIngredientiEditor();
  if ($('#dlg-ricetta').open) $('#dlg-ricetta').close();
  $('#dlg-editor').showModal();
}

function aggiornaTotaleEditor() {
  const b = R.bozza;
  const porz = Math.max(1, Math.round(parseNum($('#form-ricetta').porzioni.value) || 1));
  if (!b.ingredienti.length) { $('#ed-totale').textContent = 'Aggiungi almeno un ingrediente.'; return; }
  const c = calcola({ ...b, porzioni: porz });
  $('#ed-totale').textContent = `Per porzione: ${fmt(c.perPorzione.kcal, 0)} kcal · P ${fmt(c.perPorzione.proteine, 0)} g · `
    + `C ${fmt(c.perPorzione.carboidrati, 0)} g · G ${fmt(c.perPorzione.grassi, 0)} g`;
}

function renderIngredientiEditor() {
  $('#ed-ingr').innerHTML = R.bozza.ingredienti.map((i, n) => `<li>
    <span class="n">${esc(i.nome)}</span>
    <input type="text" inputmode="decimal" data-ingr-g="${n}" value="${fmt(i.grammi, 1).replace(/\./g, '')}"
      aria-label="Grammi di ${esc(i.nome)}"><span>g</span>
    <button type="button" class="btn btn-piccolo" data-ingr-via="${n}" aria-label="Rimuovi ${esc(i.nome)}">✕</button>
  </li>`).join('');
  aggiornaTotaleEditor();
}

let candidatiEditor = [];
function cercaIngrediente() {
  const q = normalizza($('#ed-cerca').value);
  if (!q) { $('#ed-risultati').innerHTML = ''; return; }
  const parole = q.split(/\s+/);
  candidatiEditor = R.ctx.alimentiPerIngredienti()
    .filter((a) => parole.every((p) => normalizza(`${a.nome} ${a.marca || ''}`).includes(p)))
    .slice(0, 8);
  $('#ed-risultati').innerHTML = candidatiEditor.length
    ? candidatiEditor.map((a, n) => `<li><button type="button" class="riga" data-ingr-add="${n}">
        <div class="n"><div>${esc(a.nome)}</div><small>${esc(a.marca || '')} ${fmt(a.per100.kcal, 0)} kcal/100 g</small></div>
        <span class="k">＋</span></button></li>`).join('')
    : '<li class="vuoto">Nessun alimento: crealo prima in «Alimenti» o cercalo in «Aggiungi».</li>';
}

function aggiungiIngrediente(n) {
  const a = candidatiEditor[n];
  if (!a) return;
  R.bozza.ingredienti.push({ id: a.id, nome: a.nome, grammi: a.porzione ?? 100, per100: { ...a.per100 } });
  $('#ed-cerca').value = '';
  $('#ed-risultati').innerHTML = '';
  renderIngredientiEditor();
  const campi = document.querySelectorAll('[data-ingr-g]');
  campi[campi.length - 1]?.focus();
}

async function salvaRicetta(e) {
  e.preventDefault();
  const f = $('#form-ricetta');
  const b = R.bozza;
  const errore = (m) => { $('#ed-errore').textContent = m; };
  const nome = f.nome.value.trim();
  if (!nome) return errore('Il nome è obbligatorio.');
  const porzioni = parseNum(f.porzioni.value);
  if (!Number.isInteger(porzioni) || porzioni < 1 || porzioni > 50) return errore('Porzioni: un numero intero da 1 a 50.');
  const tempo = parseNum(f.tempo.value);
  if (Number.isNaN(tempo) || (tempo != null && (tempo <= 0 || tempo > 1440))) return errore('Tempo non valido.');
  if (!b.ingredienti.length) return errore('Aggiungi almeno un ingrediente.');
  if (b.ingredienti.some((i) => !(i.grammi > 0))) return errore('Ogni ingrediente deve avere una quantità maggiore di 0.');

  const ricetta = {
    id: b.id ?? `r-${nuovoId()}`,
    nome,
    fonte: 'custom',
    porzioni,
    tempo,
    pasti: [...f.querySelectorAll('[name=pasti]:checked')].map((x) => x.value),
    diete: [...f.querySelectorAll('[name=diete]:checked')].map((x) => x.value),
    ingredienti: b.ingredienti.map(({ id, nome: n, grammi, per100 }) => ({ id, nome: n, grammi, per100 })),
    procedimento: f.procedimento.value.split('\n').map((s) => s.trim()).filter(Boolean),
    creato: b.creato ?? Date.now(),
    modificato: Date.now(),
  };
  // "vegana" implica "vegetariana"
  if (ricetta.diete.includes('vegana') && !ricetta.diete.includes('vegetariana')) ricetta.diete.unshift('vegetariana');

  await db.put('ricette', ricetta);
  await caricaMie();
  $('#dlg-editor').close();
  toast(b.id ? 'Ricetta aggiornata' : 'Ricetta salvata');
  renderRicette();
  apriDettaglio(ricetta.id);
}

// ---------- avvio ----------
export async function initRicette(ctx) {
  R.ctx = ctx;
  try {
    await caricaBase(ctx.alimentiBase());
  } catch {
    toast('Impossibile caricare le ricette suggerite');
  }
  try {
    await caricaMie();
  } catch { /* archivio non disponibile: restano le suggerite */ }

  $('#r-q').addEventListener('input', (e) => { R.filtri.testo = e.target.value.trim(); renderRicette(); });
  $('#ed-cerca').addEventListener('input', cercaIngrediente);
  $('#form-ricetta').addEventListener('submit', salvaRicetta);
  $('#form-ricetta').porzioni.addEventListener('input', aggiornaTotaleEditor);
  $('#ed-ingr').addEventListener('input', (e) => {
    const n = e.target.dataset.ingrG;
    if (n == null) return;
    const g = parseNum(e.target.value);
    R.bozza.ingredienti[n].grammi = g == null || Number.isNaN(g) ? 0 : g;
    aggiornaTotaleEditor();
  });
  // Invio nel campo di ricerca ingredienti non deve inviare il modulo
  $('#ed-cerca').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (candidatiEditor.length) aggiungiIngrediente(0); }
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.ricetta) return apriDettaglio(d.ricetta);
    if (d.filtro) return cambiaFiltro(d.filtro);
    if (d.porz) {
      R.porzVista = Math.min(50, Math.max(1, R.porzVista + Number(d.porz)));
      return renderDettaglio();
    }
    if (d.ingrAdd != null) return aggiungiIngrediente(Number(d.ingrAdd));
    if (d.ingrVia != null) {
      R.bozza.ingredienti.splice(Number(d.ingrVia), 1);
      return renderIngredientiEditor();
    }
    switch (d.azione) {
      case 'nuova-ricetta': return apriEditor();
      case 'ricetta-modifica': return apriEditor(R.aperta, R.aperta.fonte !== 'custom');
      case 'ricetta-elimina': return eliminaRicetta();
      case 'ricetta-diario': {
        $('#dlg-ricetta').close();
        return ctx.aggiungiAlDiario(comeAlimento(R.aperta));
      }
    }
  });
}
