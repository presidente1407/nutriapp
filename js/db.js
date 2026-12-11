// Wrapper minimale su IndexedDB.
// Store:
//   alimenti : alimenti custom e prodotti Open Food Facts salvati (keyPath id)
//   diario   : voci del diario (autoIncrement, indice "data" = 'YYYY-MM-DD')
//   ricette  : ricette personali (keyPath id)

const DB_NAME = 'nutriapp';
const DB_VERSION = 2;

let dbPromise = null;

function apri() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('alimenti')) {
          const s = db.createObjectStore('alimenti', { keyPath: 'id' });
          s.createIndex('fonte', 'fonte');
        }
        if (!db.objectStoreNames.contains('diario')) {
          const s = db.createObjectStore('diario', { keyPath: 'id', autoIncrement: true });
          s.createIndex('data', 'data');
        }
        if (!db.objectStoreNames.contains('ricette')) {
          db.createObjectStore('ricette', { keyPath: 'id' });
        }
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        resolve(r.result);
      };
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Database bloccato: chiudi le altre schede di NutriApp.'));
    });
  }
  return dbPromise;
}

function esito(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(nome, modo = 'readonly') {
  const db = await apri();
  return db.transaction(nome, modo).objectStore(nome);
}

export const db = {
  async get(nome, chiave) { return esito((await store(nome)).get(chiave)); },
  async getAll(nome) { return esito((await store(nome)).getAll()); },
  async put(nome, valore) { return esito((await store(nome, 'readwrite')).put(valore)); },
  async delete(nome, chiave) { return esito((await store(nome, 'readwrite')).delete(chiave)); },
  async perIndice(nome, indice, valore) {
    return esito((await store(nome)).index(indice).getAll(valore));
  },
};

// Chiede al browser di non cancellare i dati quando lo spazio scarseggia.
export async function richiediPersistenza() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch { /* non critico */ }
  return false;
}
