// Lettore di codici a barre con la fotocamera.
// 1) API nativa BarcodeDetector dove esiste (Chrome per Android, macOS, ChromeOS).
// 2) Altrimenti (Safari/iPhone, Firefox, Chrome su Windows) la libreria ZXing in WebAssembly,
//    servita dai file del sito (vendor/zxing, licenza MIT) e caricata solo quando serve.
// Richiede HTTPS o localhost.

const FORMATI_NATIVI = ['ean_13', 'ean_8', 'upc_a'];
const FORMATI_ZXING = ['EAN13', 'EAN8', 'UPCA'];

/** Controlla la cifra di controllo di un codice GTIN (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function gtinValido(codice) {
  if (!/^(\d{8}|\d{12,14})$/.test(codice)) return false;
  const cifre = codice.split('').map(Number);
  const controllo = cifre.pop();
  let somma = 0;
  cifre.reverse().forEach((n, i) => { somma += n * (i % 2 === 0 ? 3 : 1); });
  return (10 - (somma % 10)) % 10 === controllo;
}

/** La scansione è possibile se c'è una fotocamera accessibile (il decodificatore c'è sempre). */
export function scannerSupportato() {
  return Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext;
}

async function lettoreNativo() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const supportati = await BarcodeDetector.getSupportedFormats();
    const formati = FORMATI_NATIVI.filter((f) => supportati.includes(f));
    if (!formati.length) return null;
    const detector = new BarcodeDetector({ formats: formati });
    return {
      nome: 'nativo',
      async leggi(video) { return (await detector.detect(video)).map((r) => r.rawValue); },
    };
  } catch {
    return null;
  }
}

let zxingPronto = null;
function caricaZXing() {
  if (!zxingPronto) {
    zxingPronto = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/zxing/zxing-reader.js', import.meta.url).href;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('libreria di scansione non caricata'));
      document.head.appendChild(s);
    }).then(async () => {
      const wasm = new URL('../vendor/zxing/zxing_reader.wasm', import.meta.url).href;
      // il file .wasm viene dal nostro sito, non dalla CDN predefinita della libreria
      await window.ZXingWASM.prepareZXingModule({
        overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm : prefix + path) },
        fireImmediately: true,
      });
      return window.ZXingWASM;
    });
    zxingPronto.catch(() => { zxingPronto = null; }); // permette di riprovare
  }
  return zxingPronto;
}

async function lettoreZXing() {
  const zxing = await caricaZXing();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return {
    nome: 'zxing',
    async leggi(video) {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return [];
      // si analizza solo la parte centrale dell'immagine (dove sta il mirino), ridotta: più veloce
      const sw = Math.round(w * 0.85);
      const sh = Math.round(h * 0.5);
      const scala = Math.min(1, 960 / sw);
      canvas.width = Math.round(sw * scala);
      canvas.height = Math.round(sh * scala);
      ctx.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const ris = await zxing.readBarcodes(img, { formats: FORMATI_ZXING, tryHarder: true, maxNumberOfSymbols: 1 });
      return ris.filter((r) => r.isValid).map((r) => r.text);
    },
  };
}

/**
 * Avvia la fotocamera posteriore nel <video> e chiama onCodice(codice) appena legge
 * lo stesso codice valido due volte di fila (evita letture sbagliate).
 * Restituisce una funzione che ferma la fotocamera (si può chiamare più volte).
 */
export async function avviaScanner(video, onCodice) {
  // fotocamera e decodificatore si preparano insieme
  const [esitoCamera, esitoLettore] = await Promise.allSettled([
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    }),
    lettoreNativo().then((l) => l ?? lettoreZXing()),
  ]);
  if (esitoCamera.status === 'rejected') throw esitoCamera.reason;
  const stream = esitoCamera.value;
  if (esitoLettore.status === 'rejected') {
    stream.getTracks().forEach((t) => t.stop());
    throw esitoLettore.reason;
  }
  const lettore = esitoLettore.value;

  let attivo = true;
  const ferma = () => {
    if (!attivo) return;
    attivo = false;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };

  video.setAttribute('playsinline', ''); // iPhone: niente schermo intero automatico
  video.srcObject = stream;
  await video.play();

  let ultimo = null;
  let conferme = 0;
  const ciclo = async () => {
    if (!attivo) return;
    try {
      if (video.readyState >= 2) {
        for (const codice of await lettore.leggi(video)) {
          if (!gtinValido(codice)) continue;
          conferme = codice === ultimo ? conferme + 1 : 1;
          ultimo = codice;
          if (conferme >= 2) {
            ferma();
            onCodice(codice);
            return;
          }
        }
      }
    } catch { /* fotogramma non leggibile: si riprova */ }
    if (attivo) setTimeout(ciclo, lettore.nome === 'zxing' ? 60 : 120);
  };
  ciclo();
  return ferma;
}
