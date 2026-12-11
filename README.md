# NutriApp

PWA mobile-first per contare i valori nutrizionali dei pasti.
HTML/CSS/JS vanilla, nessun framework, nessun backend, nessuna libreria esterna.

## Struttura
```
index.html               pagina unica (3 viste + 2 fogli di dialogo)
css/style.css            stile mobile-first, tema chiaro/scuro
js/app.js                interfaccia e logica
js/db.js                 wrapper IndexedDB (store: alimenti, diario)
js/nutrienti.js          nutrienti, scala per 100 g -> porzione, formattazione
js/off.js                client Open Food Facts
js/scanner.js            lettore codici a barre (API nativa BarcodeDetector)
data/alimenti-base.json  alimenti comuni (valori indicativi per 100 g)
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
- Lettura con fotocamera tramite `BarcodeDetector` nativo: funziona su Chrome per Android, **non** su Safari/iPhone
  (lì si scrive il numero a mano). Ogni lettura deve ripetersi 2 volte e passare il controllo della cifra GTIN.
- Ricerca a cascata: alimenti salvati sul telefono -> Open Food Facts -> «Crea alimento con questo codice».
  Un alimento creato con il codice viene trovato subito alle scansioni successive, anche offline.
