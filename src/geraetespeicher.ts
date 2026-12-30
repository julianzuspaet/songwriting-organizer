// Aufnahmen im Gerätespeicher (IndexedDB), bis sie sicher in Drive liegen.
import type { Aufnahme, Lager } from './aufnahmen';

let db: Promise<IDBDatabase> | null = null;

function oeffnen(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((ok, fehler) => {
    const r = indexedDB.open('songwriting', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('aufnahmen', { keyPath: 'id' });
      r.result.createObjectStore('stuecke'); // Schlüssel [Aufnahme-ID, Nummer]
    };
    r.onsuccess = () => {
      // iOS schließt die Verbindung im Hintergrund manchmal; dann beim nächsten Zugriff neu öffnen
      r.result.onclose = () => (db = null);
      ok(r.result);
    };
    r.onerror = () => fehler(r.error);
  });
  db.catch(() => (db = null));
  return db;
}

async function vorgang<T>(modus: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const t = (await oeffnen()).transaction(['aufnahmen', 'stuecke'], modus);
  return new Promise((ok, fehler) => {
    const r = f(t);
    t.oncomplete = () => ok(r?.result as T);
    t.onerror = t.onabort = () => fehler(t.error);
  });
}

const vonId = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export const geraetespeicher: Lager = {
  liste: () => vorgang<Aufnahme[]>('readonly', (t) => t.objectStore('aufnahmen').getAll()),
  sichern: (a) => vorgang<void>('readwrite', (t) => void t.objectStore('aufnahmen').put(a)),
  stueckSichern: (id, nr, daten) => vorgang<void>('readwrite', (t) => void t.objectStore('stuecke').put(daten, [id, nr])),
  stuecke: (id) => vorgang<ArrayBuffer[]>('readonly', (t) => t.objectStore('stuecke').getAll(vonId(id))),
  loeschen: (id) =>
    vorgang<void>('readwrite', (t) => {
      t.objectStore('aufnahmen').delete(id);
      t.objectStore('stuecke').delete(vonId(id));
    }),
};
