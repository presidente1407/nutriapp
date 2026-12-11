// Lettore di codici a barre con la fotocamera, tramite l'API nativa BarcodeDetector.
// Disponibile su Chrome per Android (e Chrome su macOS/ChromeOS); NON su Safari/iPhone.
// Richiede HTTPS o localhost.

const FORMATI = ['ean_13', 'ean_8', 'upc_a'];

/** Controlla la cifra di controllo di un codice GTIN (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function gtinValido(codice) {
  if (!/^(\d{8}|\d{12,14})$/.test(codice)) return false;
  const cifre = codice.split('').map(Number);
  const controllo = cifre.pop();
  let somma = 0;
  cifre.reverse().forEach((n, i) => { somma += n * (i % 2 === 0 ? 3 : 1); });
  return (10 - (somma % 10)) % 10 === controllo;
}

export async function scannerSupportato() {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) return false;
  try {
    const supportati = await BarcodeDetector.getSupportedFormats();
    return FORMATI.some((f) => supportati.includes(f));
  } catch {
    return false;
  }
}

/**
 * Avvia la fotocamera posteriore nel <video> e chiama onCodice(codice) appena legge
 * lo stesso codice valido due volte di fila (evita letture sbagliate).
 * Restituisce una funzione che ferma la fotocamera (si può chiamare più volte).
 */
export async function avviaScanner(video, onCodice) {
  const supportati = await BarcodeDetector.getSupportedFormats();
  const detector = new BarcodeDetector({ formats: FORMATI.filter((f) => supportati.includes(f)) });
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });

  let attivo = true;
  const ferma = () => {
    if (!attivo) return;
    attivo = false;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };

  video.srcObject = stream;
  await video.play();

  let ultimo = null;
  let conferme = 0;
  const ciclo = async () => {
    if (!attivo) return;
    try {
      if (video.readyState >= 2) {
        const trovati = await detector.detect(video);
        for (const t of trovati) {
          const codice = t.rawValue;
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
    if (attivo) setTimeout(ciclo, 120);
  };
  ciclo();
  return ferma;
}
