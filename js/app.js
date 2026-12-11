import { db, richiediPersistenza } from './db.js';
import {
  NUTRIENTI, PASTI, scala, somma, parseNum, fmt, normalizza, dataISO, spostaGiorni,
} from './nutrienti.js';
import { cercaOFF, prodottoOFF } from './off.js';
import { scannerSupportato, avviaScanner } from './scanner.js';
import {
  $, esc, nomePasto, nuovoId, pastoDefault, dataBreve, toast,
} from './ui.js';
import { initRicette, renderRicette, ricetteComeAlimenti } from './ricette.js';


// ---------- stato ----------
const stato = {
  vista: 'diario',
  data: dataISO(),
  base: [],          // alimenti-base.json
  personali: [],     // store "alimenti" (custom + OFF salvati)
  voci: new Map(),   // voci del giorno mostrato, per id
  pastoScelto: pastoDefault(),
  porzione: null,    // { alimento, voce }
  alimentoInModifica: null,
};
const registro = new Map(); // id alimento -> alimento, per i click sulle liste
let offController = null;

// ---------- navigazione ----------
const TITOLI = { diario: 'Diario', aggiungi: 'Aggiungi', ricette: 'Ricette', alimenti: 'I miei alimenti' };

function vai(vista) {
  stato.vista = vista;
  for (const v of Object.keys(TITOLI)) $(`#vista-${v}`).hidden = v !== vista;
  document.querySelectorAll('.tabbar button').forEach((b) => {
    if (b.dataset.vista === vista) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  let titolo = TITOLI[vista];
  if (vista === 'aggiungi' && stato.data !== dataISO()) titolo += ` · ${dataBreve(stato.data)}`;
  $('#titolo').textContent = titolo;
  if (vista === 'diario') renderDiario();
  if (vista === 'alimenti') renderAlimenti();
  if (vista === 'ricette') renderRicette();
  if (vista === 'aggiungi') {
    $('#sel-pasto').value = stato.pastoScelto;
    renderLocali();
  }
  window.scrollTo(0, 0);
}

// ---------- diario ----------
function quantita(v) {
  const a = v.alimento;
  if (a.fonte === 'ricetta' && a.porzione) {
    const p = v.grammi / a.porzione;
    return `${fmt(p, 1)} porz. (${fmt(v.grammi, 0)} g)`;
  }
  return `${fmt(v.grammi, 1)} g`;
}

async function renderDiario() {
  const voci = await db.perIndice('diario', 'data', stato.data);
  voci.sort((a, b) => a.creato - b.creato);
  stato.voci = new Map(voci.map((v) => [v.id, v]));

  const oggi = dataISO();
  const [y, m, g] = stato.data.split('-').map(Number);
  const lungo = new Date(y, m - 1, g).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const prefisso = stato.data === oggi ? 'Oggi · '
    : stato.data === spostaGiorni(oggi, -1) ? 'Ieri · ' : '';
  const etichetta = prefisso + lungo;
  $('#data-label').textContent = etichetta.charAt(0).toUpperCase() + etichetta.slice(1);
  $('[data-azione="giorno-succ"]').disabled = stato.data >= oggi;

  const valori = voci.map((v) => scala(v.alimento.per100, v.grammi));
  const tot = somma(valori);
  const incompleti = voci.some((v) => NUTRIENTI.some((n) => v.alimento.per100[n.k] == null));

  const kP = tot.proteine * 4, kC = tot.carboidrati * 4, kG = tot.grassi * 9;
  const kT = kP + kC + kG;
  const perc = (x) => (kT > 0 ? (x / kT) * 100 : 0);
  $('#totali').innerHTML = `
    <div class="kcal"><b>${fmt(tot.kcal, 0)}</b><span>kcal</span></div>
    <div class="barra" role="img" aria-label="Ripartizione calorie: proteine ${fmt(perc(kP), 0)}%, carboidrati ${fmt(perc(kC), 0)}%, grassi ${fmt(perc(kG), 0)}%">
      <i style="width:${perc(kP)}%;background:var(--prot)"></i>
      <i style="width:${perc(kC)}%;background:var(--carb)"></i>
      <i style="width:${perc(kG)}%;background:var(--gras)"></i>
    </div>
    <div class="macro">
      <div><b>${fmt(tot.proteine)} g</b><span class="pallino" style="background:var(--prot)"></span>Proteine</div>
      <div><b>${fmt(tot.carboidrati)} g</b><span class="pallino" style="background:var(--carb)"></span>Carboidrati</div>
      <div><b>${fmt(tot.grassi)} g</b><span class="pallino" style="background:var(--gras)"></span>Grassi</div>
    </div>
    <div class="extra">
      <span>Zuccheri ${fmt(tot.zuccheri)} g</span>
      <span>Saturi ${fmt(tot.grassi_saturi)} g</span>
      <span>Fibre ${fmt(tot.fibre)} g</span>
      <span>Sale ${fmt(tot.sale, 2)} g</span>
    </div>
    ${incompleti ? '<div class="extra">* Alcuni alimenti non hanno tutti i valori: i totali possono essere sottostimati.</div>' : ''}`;

  $('#pasti').innerHTML = PASTI.map((p) => {
    const vp = voci.filter((v) => v.pasto === p.k);
    const kcal = somma(vp.map((v) => scala(v.alimento.per100, v.grammi))).kcal;
    const righe = vp.map((v) => {
      const kc = scala(v.alimento.per100, v.grammi).kcal;
      return `<li><button type="button" class="voce" data-voce="${v.id}">
        <div class="n"><div>${esc(v.alimento.nome)}</div><small>${quantita(v)}${v.alimento.marca ? ' · ' + esc(v.alimento.marca) : ''}</small></div>
        <span class="k">${fmt(kc, 0)} kcal</span></button></li>`;
    }).join('');
    return `<section class="card pasto">
      <div class="pasto-testa">
        <h2>${p.label}</h2>
        ${vp.length ? `<span class="kc">${fmt(kcal, 0)} kcal</span>` : ''}
        <button type="button" class="btn-add" data-add-pasto="${p.k}" aria-label="Aggiungi a ${p.label}">+</button>
      </div>
      ${righe ? `<ul class="voci">${righe}</ul>` : ''}
    </section>`;
  }).join('');
}

// ---------- ricerca ----------
function rigaAlimento(a, dettaglio = '') {
  registro.set(a.id, a);
  const badge = a.fonte === 'off' ? '<span class="fonte off">OFF</span>'
    : a.fonte === 'custom' ? '<span class="fonte custom">MIO</span>'
    : a.fonte === 'ricetta' ? '<span class="fonte ricetta">RICETTA</span>' : '';
  const sotto = [a.marca, dettaglio].filter(Boolean).map(esc).join(' · ');
  return `<li><button type="button" class="riga" data-ali="${esc(a.id)}">
    <div class="n"><div>${esc(a.nome)}</div><small>${badge}${sotto}</small></div>
    <span class="k">${fmt(a.per100.kcal, 0)} kcal</span></button></li>`;
}

async function renderLocali() {
  const box = $('#risultati-locali');
  const q = normalizza($('#q').value);

  if (!q) {
    // nessuna ricerca: mostra gli alimenti usati di recente
    const tutte = await db.getAll('diario');
    tutte.sort((a, b) => b.creato - a.creato);
    const visti = new Set();
    const recenti = [];
    for (const v of tutte) {
      if (visti.has(v.alimento.id)) continue;
      visti.add(v.alimento.id);
      recenti.push(v.alimento);
      if (recenti.length >= 15) break;
    }
    box.innerHTML = recenti.length
      ? `<h3 class="gruppo-titolo">Usati di recente</h3><ul class="lista">${recenti.map((a) => rigaAlimento(a, 'per 100 g')).join('')}</ul>`
      : '<p class="vuoto">Scrivi il nome di un alimento, ad esempio «pasta» o «mela».</p>';
    return;
  }

  const parole = q.split(/\s+/);
  const candidati = [...stato.personali, ...ricetteComeAlimenti(), ...stato.base];
  const trovati = candidati
    .map((a) => {
      const testo = normalizza(`${a.nome} ${a.marca || ''} ${a.codice || ''}`);
      if (!parole.every((p) => testo.includes(p))) return null;
      let punti = 0;
      if (normalizza(a.nome).startsWith(parole[0])) punti -= 10;
      if (a.fonte === 'custom') punti -= 3;
      return { a, punti: punti + a.nome.length / 100 };
    })
    .filter(Boolean)
    .sort((x, y) => x.punti - y.punti)
    .slice(0, 30)
    .map((x) => x.a);

  box.innerHTML = trovati.length
    ? `<h3 class="gruppo-titolo">Nei tuoi alimenti</h3><ul class="lista">${trovati.map((a) => rigaAlimento(a, 'per 100 g')).join('')}</ul>`
    : '<p class="vuoto">Nessun risultato locale. Premi «Cerca» per Open Food Facts.</p>';
}

async function cercaOnline(e) {
  e.preventDefault();
  const testo = $('#q').value.trim();
  const box = $('#risultati-off');
  if (testo.length < 2) { toast('Scrivi almeno 2 caratteri'); return; }
  if (!navigator.onLine) {
    box.innerHTML = '<p class="vuoto">Sei offline: puoi cercare solo tra i tuoi alimenti.</p>';
    return;
  }
  $('#q').blur();
  if (/^\d{8,14}$/.test(testo)) return cercaCodice(testo);
  offController?.abort();
  offController = new AbortController();
  box.innerHTML = '<p class="vuoto">Cerco su Open Food Facts…</p>';
  try {
    const lista = await cercaOFF(testo, offController.signal);
    box.innerHTML = lista.length
      ? `<h3 class="gruppo-titolo">Open Food Facts</h3><ul class="lista">${lista.map((a) => rigaAlimento(a, 'per 100 g')).join('')}</ul>`
      : `<p class="vuoto">Nessun prodotto trovato su Open Food Facts.</p>`;
  } catch (err) {
    if (err.name === 'AbortError') return;
    box.innerHTML = `<p class="vuoto">Ricerca non riuscita: ${esc(err.message)}</p>`;
  }
}

// ---------- codici a barre ----------
// Ricerca a cascata: 1) alimenti salvati sul telefono  2) Open Food Facts
// 3) se non trovato, l'utente crea l'alimento collegato al codice: la volta dopo è al punto 1.
function schedaCodiceMancante(codice, motivo) {
  return `<div class="card vuoto-codice">
    <p>${motivo}</p>
    <p class="nota">Codice ${esc(codice)}. Copia i valori dalla tabella nutrizionale sulla confezione:
    dalla prossima scansione lo troverai subito, anche offline.</p>
    <button type="button" class="btn btn-pieno btn-largo" data-azione="crea-da-codice">Crea alimento con questo codice</button>
  </div>`;
}

async function cercaCodice(codice) {
  const box = $('#risultati-off');
  $('#q').value = codice;
  renderLocali();

  const locale = stato.personali.find((a) => a.codice === codice);
  if (locale) {
    box.innerHTML = '';
    return apriPorzione(locale);
  }

  stato.bozza = { codice, per100: {} };
  if (!navigator.onLine) {
    box.innerHTML = schedaCodiceMancante(codice, 'Sei offline e questo codice non è tra i tuoi alimenti.');
    return;
  }

  offController?.abort();
  offController = new AbortController();
  box.innerHTML = '<p class="vuoto">Cerco il codice a barre…</p>';
  try {
    const p = await prodottoOFF(codice, offController.signal);
    if (p && p.per100.kcal != null) {
      box.innerHTML = `<h3 class="gruppo-titolo">Open Food Facts</h3><ul class="lista">${rigaAlimento(p, 'per 100 g')}</ul>`;
      return apriPorzione(p);
    }
    if (p) {
      // prodotto noto ma senza valori: precompilo nome, marca e i valori presenti
      stato.bozza = { codice, nome: p.nome === '(senza nome)' ? '' : p.nome, marca: p.marca, porzione: p.porzione, per100: p.per100 };
      box.innerHTML = schedaCodiceMancante(codice, `«${esc(p.nome)}» è su Open Food Facts, ma senza valori nutrizionali.`);
    } else {
      box.innerHTML = schedaCodiceMancante(codice, 'Prodotto non presente su Open Food Facts.');
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    box.innerHTML = schedaCodiceMancante(codice, `Ricerca online non riuscita: ${esc(err.message)}`);
  }
}

let fermaScanner = null;
async function apriScanner() {
  if (!scannerSupportato()) {
    toast('Fotocamera non disponibile in questo browser: scrivi il numero sotto il codice e premi Cerca.');
    $('#q').focus();
    return;
  }
  const dlg = $('#dlg-scanner');
  $('#scan-msg').textContent = 'Inquadra il codice a barre';
  dlg.showModal();
  try {
    const ferma = await avviaScanner($('#scan-video'), (codice) => {
      navigator.vibrate?.(80);
      dlg.close();
      cercaCodice(codice);
    });
    if (dlg.open) fermaScanner = ferma;
    else ferma(); // chiuso mentre la fotocamera si avviava
  } catch (err) {
    $('#scan-msg').textContent = err.name === 'NotAllowedError'
      ? 'Permesso fotocamera negato: abilitalo nelle impostazioni del browser per questo sito.'
      : err.name === "NotFoundError" ? "Nessuna fotocamera trovata su questo dispositivo."
      : `Scansione non disponibile (${err.message}).`;
  }
}

// ---------- dialog porzione ----------
function aggiornaTabella() {
  const { alimento } = stato.porzione;
  const g = parseNum($('#por-grammi').value);
  const valido = g != null && !Number.isNaN(g) && g > 0;
  const v = scala(alimento.per100, valido ? g : 0);
  $('#por-tabella').innerHTML = `
    <thead><tr><th></th><th>100 g</th><th>${valido ? fmt(g, 1) : '–'} g</th></tr></thead>
    <tbody>${NUTRIENTI.map((n) => `<tr class="${n.sub ? 'sub' : ''}">
      <td>${n.label}</td>
      <td>${fmt(alimento.per100[n.k], n.dec)}${alimento.per100[n.k] == null ? '' : ' ' + n.u}</td>
      <td>${valido ? fmt(v[n.k], n.dec) + (v[n.k] == null ? '' : ' ' + n.u) : '–'}</td></tr>`).join('')}
    </tbody>`;
  $('#por-ok').disabled = !valido;
}

function apriPorzione(alimento, voce = null) {
  if (!alimento) return;
  stato.porzione = { alimento, voce };
  const fonte = { base: 'Alimenti base', off: 'Open Food Facts', custom: 'Mio alimento', ricetta: 'Calcolata dagli ingredienti' }[alimento.fonte] ?? '';
  $('#por-nome').textContent = alimento.nome;
  $('#por-info').textContent = [alimento.marca, fonte].filter(Boolean).join(' · ');
  $('#por-grammi').value = String(voce?.grammi ?? alimento.porzione ?? 100).replace('.', ',');
  const chips = [50, 100, 150, 200].map((n) => `<button type="button" data-grammi="${n}">${n} g</button>`);
  if (alimento.porzione) chips.unshift(`<button type="button" data-grammi="${alimento.porzione}">1 porzione (${fmt(alimento.porzione)} g)</button>`);
  $('#por-chips').innerHTML = chips.join('');
  $('#por-pasto').value = voce?.pasto ?? stato.pastoScelto;
  $('#por-elimina').hidden = !voce;
  $('#por-ok').textContent = voce ? 'Salva' : 'Aggiungi';
  aggiornaTabella();
  $('#dlg-porzione').showModal();
}

let salvataggioInCorso = false;
async function salvaPorzione(e) {
  e.preventDefault();
  if (salvataggioInCorso) return; // evita doppi inserimenti con doppio tocco
  salvataggioInCorso = true;
  try { await registraPorzione(); } finally { salvataggioInCorso = false; }
}

async function registraPorzione() {
  const { alimento, voce } = stato.porzione;
  const g = parseNum($('#por-grammi').value);
  if (g == null || Number.isNaN(g) || g <= 0 || g > 5000) { toast('Inserisci una quantità tra 0 e 5000 g'); return; }
  const pasto = $('#por-pasto').value;

  if (voce) {
    await db.put('diario', { ...voce, grammi: g, pasto });
    toast('Voce aggiornata');
  } else {
    const snapshot = {
      id: alimento.id, nome: alimento.nome, marca: alimento.marca || '', fonte: alimento.fonte,
      porzione: alimento.porzione ?? null, per100: { ...alimento.per100 },
    };
    if (alimento.fonte === 'off') {
      // salvo il prodotto così è cercabile anche offline
      await db.put('alimenti', { ...snapshot, codice: alimento.codice, salvato: Date.now() });
      stato.personali = await db.getAll('alimenti');
    }
    await db.put('diario', { data: stato.data, pasto, grammi: g, alimento: snapshot, creato: Date.now() });
    stato.pastoScelto = pasto;
    $('#sel-pasto').value = pasto;
    toast(`Aggiunto a ${nomePasto(pasto)}${stato.data !== dataISO() ? ` (${dataBreve(stato.data)})` : ''}`);
  }
  $('#dlg-porzione').close();
  if (stato.vista === 'diario') renderDiario();
  else if (stato.vista === 'aggiungi' && !$('#q').value.trim()) renderLocali();
}

async function eliminaVoce() {
  const { voce } = stato.porzione;
  if (!voce || !confirm(`Eliminare «${voce.alimento.nome}» dal diario?`)) return;
  await db.delete('diario', voce.id);
  $('#dlg-porzione').close();
  toast('Voce eliminata');
  renderDiario();
}

// ---------- alimenti personali ----------
async function renderAlimenti() {
  stato.personali = await db.getAll('alimenti');
  const ord = (a, b) => a.nome.localeCompare(b.nome, 'it');
  const miei = stato.personali.filter((a) => a.fonte === 'custom').sort(ord);
  const off = stato.personali.filter((a) => a.fonte === 'off').sort(ord);
  const riga = (a) => {
    registro.set(a.id, a);
    const azione = a.fonte === 'custom' ? 'modifica-ali' : 'vedi-ali';
    return `<li style="display:flex;align-items:center">
      <button type="button" class="riga" data-azione="${azione}" data-id="${esc(a.id)}">
        <div class="n"><div>${esc(a.nome)}</div><small>${[a.marca, `${fmt(a.per100.kcal, 0)} kcal/100 g`].filter(Boolean).map(esc).join(' · ')}</small></div>
      </button>
      <button type="button" class="btn btn-piccolo" style="margin-right:10px" data-azione="elimina-ali" data-id="${esc(a.id)}" aria-label="Elimina ${esc(a.nome)}">✕</button>
    </li>`;
  };
  $('#lista-alimenti').innerHTML = `
    <h3 class="gruppo-titolo">Creati da me</h3>
    ${miei.length ? `<ul class="lista">${miei.map(riga).join('')}</ul>` : '<p class="vuoto">Nessun alimento personale.</p>'}
    <h3 class="gruppo-titolo">Salvati da Open Food Facts</h3>
    ${off.length ? `<ul class="lista">${off.map(riga).join('')}</ul>` : '<p class="vuoto">I prodotti che aggiungi dal web vengono salvati qui e restano disponibili offline.</p>'}
    <p class="nota">Modificare o eliminare un alimento non cambia le voci già registrate nel diario.</p>`;
}

/** alimento: da modificare; bozza: valori iniziali per uno nuovo (es. dal codice a barre). */
function apriAlimento(alimento = null, bozza = null) {
  stato.alimentoInModifica = alimento;
  const f = $('#form-alimento');
  f.reset();
  $('#ali-titolo').textContent = alimento ? 'Modifica alimento' : 'Nuovo alimento';
  $('#ali-errore').textContent = '';
  const src = alimento ?? bozza;
  if (src) {
    f.nome.value = src.nome || '';
    f.marca.value = src.marca || '';
    f.porzione.value = src.porzione ? fmt(src.porzione, 1) : '';
    f.codice.value = src.codice || '';
    for (const n of NUTRIENTI) {
      const v = src.per100?.[n.k];
      f[n.k].value = v == null ? '' : fmt(v, 2).replace(/\./g, '');
    }
  }
  $('#dlg-alimento').showModal();
  if (bozza && !f.nome.value) f.nome.focus();
}

async function salvaAlimento(e) {
  e.preventDefault();
  const f = $('#form-alimento');
  const errore = (m) => { $('#ali-errore').textContent = m; };
  const nome = f.nome.value.trim();
  if (!nome) return errore('Il nome è obbligatorio.');

  const per100 = {};
  for (const n of NUTRIENTI) {
    const v = parseNum(f[n.k].value);
    if (Number.isNaN(v)) return errore(`${n.label}: valore non valido.`);
    if (v != null && v < 0) return errore(`${n.label}: non può essere negativo.`);
    per100[n.k] = v;
  }
  if (per100.kcal == null) return errore('L\'energia (kcal) è obbligatoria.');
  if (per100.kcal > 900) return errore('Energia oltre 900 kcal per 100 g: controlla il valore.');
  if (per100.zuccheri != null && per100.carboidrati != null && per100.zuccheri > per100.carboidrati) {
    return errore('Gli zuccheri non possono superare i carboidrati.');
  }
  if (per100.grassi_saturi != null && per100.grassi != null && per100.grassi_saturi > per100.grassi) {
    return errore('I grassi saturi non possono superare i grassi totali.');
  }
  const massa = ['proteine', 'carboidrati', 'grassi', 'fibre', 'sale'].reduce((s, k) => s + (per100[k] ?? 0), 0);
  if (massa > 100.5) return errore('La somma di proteine, carboidrati, grassi, fibre e sale supera 100 g.');

  const porzione = parseNum(f.porzione.value);
  if (Number.isNaN(porzione) || (porzione != null && porzione <= 0)) return errore('Porzione non valida.');

  const codice = f.codice.value.replace(/\s/g, '');
  if (codice && !/^\d{8,14}$/.test(codice)) return errore('Il codice a barre deve avere da 8 a 14 cifre.');

  const vecchio = stato.alimentoInModifica;
  const nuovo = {
    id: vecchio?.id ?? `custom:${nuovoId()}`,
    nome, marca: f.marca.value.trim(), fonte: 'custom', porzione, codice: codice || null, per100,
    creato: vecchio?.creato ?? Date.now(), modificato: Date.now(),
  };
  await db.put('alimenti', nuovo);
  $('#dlg-alimento').close();
  toast(vecchio ? 'Alimento aggiornato' : 'Alimento creato');
  await renderAlimenti();
  // creato dalla schermata Aggiungi (es. dopo una scansione): si passa subito alla porzione
  if (!vecchio && stato.vista === 'aggiungi') {
    $('#risultati-off').innerHTML = '';
    renderLocali();
    apriPorzione(nuovo);
  }
}

async function eliminaAlimento(id) {
  const a = registro.get(id);
  if (!a || !confirm(`Eliminare «${a.nome}»? Le voci già nel diario restano.`)) return;
  await db.delete('alimenti', id);
  toast('Alimento eliminato');
  renderAlimenti();
}

// ---------- eventi ----------
function collegaEventi() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.vista) return vai(d.vista);
    if (d.ali) return apriPorzione(registro.get(d.ali));
    if (d.voce) { const v = stato.voci.get(Number(d.voce)); return v && apriPorzione(v.alimento, v); }
    if (d.addPasto) { stato.pastoScelto = d.addPasto; return vai('aggiungi'); }
    if (d.grammi) { $('#por-grammi').value = String(d.grammi).replace('.', ','); return aggiornaTabella(); }
    if ('chiudi' in d) return b.closest('dialog').close();
    switch (d.azione) {
      case 'giorno-prec': stato.data = spostaGiorni(stato.data, -1); return renderDiario();
      case 'giorno-succ': stato.data = spostaGiorni(stato.data, 1); return renderDiario();
      case 'giorno-oggi': stato.data = dataISO(); return renderDiario();
      case 'nuovo-alimento': return apriAlimento();
      case 'modifica-ali': return apriAlimento(registro.get(d.id));
      case 'vedi-ali': return apriPorzione(registro.get(d.id));
      case 'elimina-ali': return eliminaAlimento(d.id);
      case 'scansiona': return apriScanner();
      case 'crea-da-codice': return apriAlimento(null, stato.bozza);
    }
  });

  $('#dlg-scanner').addEventListener('close', () => {
    fermaScanner?.();
    fermaScanner = null;
  });

  // chiusura del foglio toccando lo sfondo
  document.querySelectorAll('dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  });

  $('#q').addEventListener('input', () => {
    $('#risultati-off').innerHTML = '';
    renderLocali();
  });
  $('#form-cerca').addEventListener('submit', cercaOnline);
  $('#sel-pasto').addEventListener('change', (e) => { stato.pastoScelto = e.target.value; });
  $('#por-grammi').addEventListener('input', aggiornaTabella);
  $('#form-porzione').addEventListener('submit', salvaPorzione);
  $('#por-elimina').addEventListener('click', eliminaVoce);
  $('#form-alimento').addEventListener('submit', salvaAlimento);

  const aggiornaOnline = () => { $('#offline').hidden = navigator.onLine; };
  window.addEventListener('online', aggiornaOnline);
  window.addEventListener('offline', aggiornaOnline);
  aggiornaOnline();
}

// ---------- avvio ----------
async function avvio() {
  const opzioni = PASTI.map((p) => `<option value="${p.k}">${p.label}</option>`).join('');
  $('#sel-pasto').innerHTML = opzioni;
  $('#por-pasto').innerHTML = opzioni;
  $('#ali-campi').innerHTML = NUTRIENTI.map((n) => `
    <label class="campo"><span>${n.label} (${n.u})${n.k === 'kcal' ? ' *' : ''}</span>
    <input name="${n.k}" inputmode="decimal" autocomplete="off"></label>`).join('');

  collegaEventi();

  try {
    const r = await fetch('data/alimenti-base.json');
    const j = await r.json();
    stato.base = j.alimenti.map((a) => ({ ...a, fonte: 'base' }));
  } catch {
    toast('Impossibile caricare gli alimenti base');
  }
  try {
    stato.personali = await db.getAll('alimenti');
  } catch (err) {
    toast(`Archivio non disponibile: ${err.message}`);
  }

  await initRicette({
    alimentiBase: () => stato.base,
    // ingredienti: alimenti personali (custom e OFF salvati) + alimenti base
    alimentiPerIngredienti: () => [...stato.personali, ...stato.base],
    aggiungiAlDiario: (alimento) => apriPorzione(alimento),
  });

  vai('diario');
  richiediPersistenza();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* es. http non sicuro */ });
  }
}

avvio();
