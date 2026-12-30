// Alle Texte für die Suche: einmal aus Drive holen, auf dem Gerät merken, danach nur noch Geändertes.
import { SONG_FILE } from './config';
import type { EingangDatei } from './eingang';
import { AnmeldungNoetig, DriveDatei, ORDNER, alsText, inhaltVieler } from './google/drive';
import { Song, artVon, namenZerlegen } from './songs';
import { Dokument, dokument, suchText } from './suche';

interface Gemerkt {
  id: string;
  stand: string; // Prüfsumme bzw. Änderungszeit
  bereich: Bereich;
  text: string;
}
type Bereich = 'songs' | 'eingang';

const GLEICHZEITIG = 8;
const MAX_GROESSE = 3_000_000; // größere „Texte“ sind keine Songtexte

// Eigene Datenbank, damit die Suche den Aufnahmen auf dem Gerät nie in die Quere kommt
const DB = 'songwriting-texte';
let db: Promise<IDBDatabase> | null = null;
function oeffnen(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((ok, fehler) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('texte', { keyPath: 'id' });
    r.onsuccess = () => {
      r.result.onclose = () => (db = null);
      ok(r.result);
    };
    r.onerror = () => fehler(r.error);
  });
  db.catch(() => (db = null));
  return db;
}
async function speicher<T>(modus: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const t = (await oeffnen()).transaction('texte', modus);
  return new Promise((ok, fehler) => {
    const r = f(t.objectStore('texte'));
    t.oncomplete = () => ok(r?.result as T);
    t.onerror = t.onabort = () => fehler(t.error);
  });
}

const standVon = (d: DriveDatei) => d.md5Checksum ?? d.modifiedTime ?? '';

export class Textindex {
  readonly songs = new Map<string, Dokument>();
  readonly eingang = new Map<string, Dokument>();
  /** Fortschritt beim ersten Laden, sonst null */
  fortschritt: Record<Bereich, { fertig: number; von: number } | null> = { songs: null, eingang: null };

  private onFehler: (e: unknown) => void;
  private gemerkt: Promise<Map<string, Gemerkt>> | null = null;
  private laeuft: Partial<Record<Bereich, Promise<void>>> = {};
  private hoerer = new Set<() => void>();
  private version = 0;
  private lauf = 0; // erhöht sich beim Abmelden, alte Ladevorgänge hören dann auf

  constructor(onFehler: (e: unknown) => void) {
    this.onFehler = onFehler;
  }

  abonnieren = (f: () => void) => {
    this.hoerer.add(f);
    return () => void this.hoerer.delete(f);
  };
  stand = () => this.version;
  private melden() {
    this.version++;
    this.hoerer.forEach((f) => f());
  }

  /** song.md und alte Texte aller Songs */
  songsLaden(songs: Song[]): Promise<void> {
    return this.einmal('songs', async () => {
      const oben = await inhaltVieler(songs.map((s) => s.id));
      const ordner = new Map(oben.filter((d) => d.mimeType === ORDNER).map((o) => [o.id, o.parents![0]]));
      const unten = await inhaltVieler([...ordner.keys()]);
      const dateien = [
        ...oben.filter((d) => d.mimeType !== ORDNER).map((d) => ({ d, songId: d.parents![0] })),
        ...unten.map((d) => ({ d, songId: ordner.get(d.parents![0])! })),
      ];
      await this.abgleichen('songs', dateien);
    });
  }

  eingangLaden(dateien: EingangDatei[]): Promise<void> {
    return this.einmal('eingang', () => this.abgleichen('eingang', dateien.map((d) => ({ d }))));
  }

  /** Gerade in der App gespeichert: sofort findbar, ohne neu zu laden */
  songGespeichert(songId: string, songMd: string) {
    for (const [id, d] of this.songs) if (d.songId === songId && d.titel === SONG_FILE) this.songs.delete(id);
    this.songs.set(`neu:${songId}`, dokument({ id: `neu:${songId}`, songId, titel: SONG_FILE, text: suchText(songMd) }));
    this.melden();
  }

  /** Beim Abmelden: keine Texte auf dem Gerät zurücklassen */
  leeren() {
    this.lauf++;
    this.songs.clear();
    this.eingang.clear();
    this.gemerkt = null;
    this.laeuft = {};
    this.fortschritt = { songs: null, eingang: null };
    void speicher<void>('readwrite', (s) => void s.clear()).catch(() => {});
    this.melden();
  }

  private einmal(bereich: Bereich, f: () => Promise<void>): Promise<void> {
    return (this.laeuft[bereich] ??= f()
      .catch(this.onFehler)
      .finally(() => {
        this.laeuft[bereich] = undefined;
        this.fortschritt[bereich] = null;
        this.melden();
      }));
  }

  private async abgleichen(bereich: Bereich, alle: { d: DriveDatei; songId?: string }[]) {
    const lauf = this.lauf;
    this.gemerkt ??= speicher<Gemerkt[]>('readonly', (s) => s.getAll())
      .then((l) => new Map(l.map((g) => [g.id, g])))
      .catch(() => new Map<string, Gemerkt>());
    const gemerkt = await this.gemerkt;
    const texte = alle.filter(({ d }) => artVon(d) === 'text' && !(Number(d.size) > MAX_GROESSE));
    const ziel = this[bereich];

    const aufnehmen = (d: DriveDatei, songId: string | undefined, text: string) => {
      const istSong = d.name === SONG_FILE;
      if (istSong) ziel.delete(`neu:${songId}`);
      ziel.set(d.id, dokument({ id: d.id, songId, titel: istSong ? SONG_FILE : namenZerlegen(d.name).titel, text: istSong ? suchText(text) : text }));
    };

    // Verschwundenes vergessen
    const da = new Set(texte.map(({ d }) => d.id));
    for (const id of ziel.keys()) if (!da.has(id) && !id.startsWith('neu:')) ziel.delete(id);
    const weg = [...gemerkt.values()].filter((g) => g.bereich === bereich && !da.has(g.id)).map((g) => g.id);
    weg.forEach((id) => gemerkt.delete(id));
    if (weg.length) void speicher<void>('readwrite', (s) => weg.forEach((id) => void s.delete(id))).catch(() => {});

    const fehlt: typeof texte = [];
    for (const t of texte) {
      const g = gemerkt.get(t.d.id);
      if (g && g.stand === standVon(t.d)) aufnehmen(t.d, t.songId, g.text);
      else fehlt.push(t);
    }
    if (!fehlt.length) return;

    this.fortschritt[bereich] = { fertig: 0, von: fehlt.length };
    this.melden();
    let i = 0;
    let abbruch: unknown = null;
    const arbeiter = async () => {
      while (i < fehlt.length && !abbruch && lauf === this.lauf) {
        const { d, songId } = fehlt[i++];
        try {
          const text = await alsText(d);
          if (lauf !== this.lauf) return;
          aufnehmen(d, songId, text);
          const g = { id: d.id, stand: standVon(d), bereich, text };
          gemerkt.set(d.id, g);
          void speicher<void>('readwrite', (s) => void s.put(g)).catch(() => {});
        } catch (e) {
          // Eine kaputte Datei überspringen; ohne Anmeldung oder Netz hat Weitermachen keinen Sinn
          if (e instanceof AnmeldungNoetig || !navigator.onLine) abbruch = e;
        }
        const f = this.fortschritt[bereich];
        if (f && ++f.fertig % 25 === 0) this.melden();
      }
    };
    await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeiter));
    if (abbruch) throw abbruch;
  }
}
