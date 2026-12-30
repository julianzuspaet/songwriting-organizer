// Speichert einen Song (song.md) selbstständig, ohne Drive oder Oberfläche zu kennen.
// - Jede Änderung liegt sofort als Entwurf auf dem Gerät und geht kurz danach nach Drive.
// - Wurde die Datei inzwischen woanders geändert, wird nichts überschrieben, sondern gefragt.
import { lesen, leererSong, schreiben } from './songdatei.ts';
import type { SongDaten } from './songdatei.ts';

export interface Fassung {
  id: string;
  md5: string;
  text: string;
}

export interface SpeicherIO {
  laden(songId: string): Promise<Fassung | null>;
  /** Prüfsumme der Datei in Drive, null wenn sie im Papierkorb liegt */
  stand(dateiId: string): Promise<string | null>;
  anlegen(songId: string, text: string): Promise<{ id: string; md5: string }>;
  ersetzen(dateiId: string, text: string): Promise<{ id: string; md5: string }>;
  /** Status und Tags am Song-Ordner, damit die Liste sie ohne Öffnen kennt */
  merkmale(songId: string, daten: SongDaten): Promise<void>;
  entwuerfe: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

export type Zustand = 'laedt' | 'gespeichert' | 'offen' | 'speichert' | 'fehler' | 'konflikt';

export const ENTWURF = 'entwurf:';
const WARTEZEIT = 1500;

interface Entwurf {
  name: string;
  basis: string | null; // Prüfsumme der Fassung, auf der die Änderungen aufbauen
  text: string;
}

interface Rueckruf {
  geaendert?: () => void;
  gespeichert?: (d: SongDaten) => void;
  fehler?: (e: unknown) => void;
}

const offeneSongs = new Set<string>();
const ausstehend = new Map<string, Promise<void>>();

export class SongSpeicher {
  daten: SongDaten = leererSong();
  zustand: Zustand = 'laedt';
  problem = '';

  private datei: { id: string; md5: string } | null = null;
  private andere: Fassung | null = null;
  private schmutzig = false;
  private laeuft: Promise<void> | null = null;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private merkmale = '';

  private song: { id: string; name: string };
  private io: SpeicherIO;
  private ruf: Rueckruf;

  constructor(song: { id: string; name: string }, io: SpeicherIO, ruf: Rueckruf = {}) {
    this.song = song;
    this.io = io;
    this.ruf = ruf;
  }

  async laden(): Promise<void> {
    offeneSongs.add(this.song.id);
    this.problem = '';
    this.setze('laedt');
    try {
      await ausstehend.get(this.song.id);
      const f = await this.io.laden(this.song.id);
      this.datei = f && { id: f.id, md5: f.md5 };
      const entwurf = this.entwurfLesen();
      if (!entwurf || entwurf.text === f?.text) {
        this.entwurfLoeschen();
        this.daten = f ? lesen(f.text) : leererSong();
        this.setze('gespeichert');
        return;
      }
      this.daten = lesen(entwurf.text);
      this.schmutzig = true;
      if (f && entwurf.basis !== f.md5) {
        this.andere = f;
        this.setze('konflikt');
      } else {
        this.setze('offen');
        void this.sichern();
      }
    } catch (e) {
      this.scheitern(e, 'laedt');
    }
  }

  aendern(daten: SongDaten): void {
    if (this.zustand === 'laedt') return;
    this.daten = daten;
    this.schmutzig = true;
    this.entwurfSchreiben();
    clearTimeout(this.uhr);
    if (this.zustand === 'konflikt') {
      this.setze('konflikt');
      return;
    }
    this.uhr = setTimeout(() => void this.sichern(), WARTEZEIT);
    this.setze(this.laeuft ? 'speichert' : 'offen');
  }

  /** Speichert sofort, falls etwas offen ist. Schlägt nie fehl, Probleme stehen in `zustand`. */
  sichern(): Promise<void> {
    clearTimeout(this.uhr);
    if (this.laeuft) return this.laeuft;
    if (!this.schmutzig || this.zustand === 'konflikt' || this.zustand === 'laedt') return Promise.resolve();
    this.laeuft = this.schleife().finally(() => {
      this.laeuft = null;
    });
    return this.laeuft;
  }

  konfliktLoesen(welche: 'meine' | 'andere'): Promise<void> {
    const andere = this.andere;
    if (!andere) return Promise.resolve();
    this.andere = null;
    this.datei = { id: andere.id, md5: andere.md5 };
    if (welche === 'andere') {
      this.daten = lesen(andere.text);
      this.schmutzig = false;
      this.entwurfLoeschen();
      this.setze('gespeichert');
      this.ruf.gespeichert?.(this.daten);
      return Promise.resolve();
    }
    this.entwurfSchreiben();
    this.setze('offen');
    return this.sichern();
  }

  /** Beim Verlassen des Songs: Rest noch speichern, erneutes Öffnen wartet darauf. */
  schliessen(): Promise<void> {
    const id = this.song.id;
    offeneSongs.delete(id);
    const p = this.sichern();
    ausstehend.set(id, p);
    return p.finally(() => {
      if (ausstehend.get(id) === p) ausstehend.delete(id);
    });
  }

  private async schleife(): Promise<void> {
    while (this.schmutzig) {
      const daten = this.daten;
      const text = schreiben(this.song.name, daten);
      this.schmutzig = false;
      this.setze('speichert');
      try {
        if (await this.fremdeFassung(text)) return;
        this.datei = this.datei
          ? await this.io.ersetzen(this.datei.id, text)
          : await this.io.anlegen(this.song.id, text);
        if (this.schmutzig) this.entwurfSchreiben();
        else this.entwurfLoeschen();
        const merkmale = JSON.stringify([daten.status, daten.tags]);
        if (merkmale !== this.merkmale) {
          await this.io.merkmale(this.song.id, daten);
          this.merkmale = merkmale;
        }
        this.ruf.gespeichert?.(daten);
      } catch (e) {
        this.schmutzig = true;
        this.entwurfSchreiben();
        this.scheitern(e, 'fehler');
        return;
      }
    }
    this.setze('gespeichert');
  }

  /** true = Konflikt, nicht schreiben */
  private async fremdeFassung(text: string): Promise<boolean> {
    if (this.datei) {
      const md5 = await this.io.stand(this.datei.id);
      if (md5 === this.datei.md5) return false;
    }
    const da = await this.io.laden(this.song.id);
    if (!da || da.text === text) {
      this.datei = da && { id: da.id, md5: da.md5 };
      return false;
    }
    this.andere = da;
    this.schmutzig = true;
    this.setze('konflikt');
    return true;
  }

  private scheitern(e: unknown, zustand: Zustand) {
    this.problem = e instanceof Error ? e.message : String(e);
    this.setze(zustand);
    this.ruf.fehler?.(e);
  }

  private setze(z: Zustand) {
    this.zustand = z;
    if (z !== 'fehler' && z !== 'laedt') this.problem = '';
    this.ruf.geaendert?.();
  }

  private entwurfLesen(): Entwurf | null {
    try {
      return JSON.parse(this.io.entwuerfe.getItem(ENTWURF + this.song.id) ?? 'null') as Entwurf | null;
    } catch {
      return null;
    }
  }

  private entwurfSchreiben() {
    const e: Entwurf = {
      name: this.song.name,
      basis: this.datei?.md5 ?? null,
      text: schreiben(this.song.name, this.daten),
    };
    try {
      this.io.entwuerfe.setItem(ENTWURF + this.song.id, JSON.stringify(e));
    } catch {
      /* Gerätespeicher voll: Drive bekommt die Änderung trotzdem */
    }
  }

  private entwurfLoeschen() {
    this.io.entwuerfe.removeItem(ENTWURF + this.song.id);
  }
}

/** Entwürfe nachreichen, die beim letzten Mal nicht mehr nach Drive kamen (offline, Anmeldung abgelaufen). */
export async function entwuerfeNachreichen(io: SpeicherIO, schluessel: string[], ruf: (id: string, d: SongDaten) => void) {
  for (const k of schluessel) {
    const id = k.slice(ENTWURF.length);
    if (!k.startsWith(ENTWURF) || offeneSongs.has(id)) continue;
    let name = '';
    try {
      name = (JSON.parse(io.entwuerfe.getItem(k) ?? '{}') as Entwurf).name;
    } catch {
      continue;
    }
    const s = new SongSpeicher({ id, name }, io, { gespeichert: (d) => ruf(id, d) });
    // Bei einem Konflikt bleibt der Entwurf liegen, gefragt wird beim Öffnen des Songs.
    const p = s.laden().then(() => s.sichern());
    offeneSongs.delete(id);
    ausstehend.set(id, p);
    await p;
    if (ausstehend.get(id) === p) ausstehend.delete(id);
  }
}
