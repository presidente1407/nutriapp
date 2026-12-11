# NutriApp

PWA mobile-first per contare i valori nutrizionali dei pasti.
HTML/CSS/JS vanilla, nessun framework, nessun backend, nessuna libreria esterna.

## Struttura
```
index.html               pagina unica (4 viste + fogli di dialogo)
css/style.css            stile mobile-first, tema chiaro/scuro
js/app.js                interfaccia e logica
js/db.js                 wrapper IndexedDB (store: alimenti, diario, ricette)
js/nutrienti.js          nutrienti, scala per 100 g -> porzione, formattazione
js/off.js                client Open Food Facts
js/scanner.js            lettore codici a barre (BarcodeDetector nativo, altrimenti ZXing)
js/ricette.js            sezione Ricette: elenco, filtri, dettaglio, editor
js/ui.js                 utilità di interfaccia condivise
vendor/zxing/            libreria zxing-wasm 3.1.9 (MIT), lettore EAN/UPC in WebAssembly
data/alimenti-base.json  alimenti comuni (valori indicativi per 100 g)
data/ricette-base.json   ricette suggerite (ingredienti = id di alimenti-base)
sw.js                    service worker (offline)
manifest.webmanifest     installazione come app
icons/                   icone
```

## Regole dei dati
- Ogni alimento ha `per100` = valori per 100 g; la porzione si calcola solo al momento (`scala()`).
- Una voce del diario salva una **copia** dell'alimento: modificarlo dopo non cambia il passato.
- I prodotti Open Food Facts aggiunti al diario vengono salvati nello store `alimenti` e sono cercabili offline.

## Avvio in locale
```
python -m http.server 8000 --bind 0.0.0.0
```
Sul PC: http://localhost:8000

Sul telefono (stessa rete Wi-Fi): `http://<IP-del-PC>:8000`.
Su http da IP di rete il service worker non parte (serve HTTPS): l'app funziona ma non offline né installabile.
Per svilupparla così su Android/Chrome: `chrome://flags` -> "Insecure origins treated as secure" -> aggiungi `http://<IP-del-PC>:8000`.

## Pubblicazione (HTTPS, installabile e offline)
Qualsiasi hosting statico: GitHub Pages, Netlify, Cloudflare Pages. Si carica la cartella così com'è.

## Aggiornamenti
A ogni rilascio incrementa `VERSIONE` in `sw.js` (es. `nutriapp-v2`), altrimenti i telefoni restano sulla versione in cache.

## Codici a barre
- Lettura con fotocamera: `BarcodeDetector` nativo dove esiste (Chrome Android), altrimenti ZXing in WebAssembly
  (iPhone/Safari, Firefox, desktop), caricato solo al bisogno dai file del sito, mai da CDN.
  Ogni lettura deve ripetersi 2 volte e passare il controllo della cifra GTIN.
- Ricerca a cascata: alimenti salvati sul telefono -> Open Food Facts -> «Crea alimento con questo codice».
  Un alimento creato con il codice viene trovato subito alle scansioni successive, anche offline.

## Ricette
- Valori sempre calcolati dagli ingredienti (grammi a crudo x valori per 100 g); sale e spezie esclusi.
- Diete (vegetariana, vegana, senza glutine, senza lattosio): indicate a mano, non verificate dall'app.
- Profili per porzione calcolati in automatico: leggera ≤ 400 kcal, proteica ≥ 20 g, pochi carboidrati ≤ 20 g, fibre ≥ 6 g.
- Nel diario una ricetta entra come alimento: valori per 100 g della ricetta, porzione = peso totale / porzioni.
- Le ricette suggerite si copiano con «Copia e modifica»; le personali stanno nello store `ricette`.
