// Aufnahmen verwalten: erst sicher auf dem Gerät, dann nach Drive. Ohne Mikrofon-, Drive- oder
// Oberflächen-Code, damit sich das Verhalten bei Funkloch und Abbruch testen lässt.
export interface Aufnahme {
  id: string;
  beginn: number; // Zeitstempel in ms
  dauer: number; // Sekunden
  typ: string; // MIME-Typ
  name: string; // leer = Standardname
  song?: { id: string; name: string }; // ohne Song: Eingangskorb
  status: 'laeuft' | 'offen' | 'bereit'; // offen = noch nicht entschieden, bereit = soll nach Drive
  driveId?: string; // vorab vergeben, damit ein wiederholter Upload keine zweite Datei anlegt
}

export interface Lager {
  liste(): Promise<Aufnahme[]>;
  sichern(a: Aufnahme): Promise<void>;
  stueckSichern(id: string, nr: number, daten: ArrayBuffer): Promise<void>;
  stuecke(id: string): Promise<ArrayBuffer[]>;
  loeschen(id: string): Promise<void>;
}

export interface Hochlader<T> {
  neueId(): Promise<string>;
  /** Muss bei bereits vorhandener ID die vorhandene Datei liefern statt eine zweite anzulegen. */
  hochladen(a: Aufnahme & { driveId: string }, dateiname: string, blob: Blob): Promise<{ groesse: number; ergebnis: T }>;
}

const zwei = (n: number) => String(n).padStart(2, '0');

export function standardName(a: Pick<Aufnahme, 'beginn' | 'song'>): string {
  const d = new Date(a.beginn);
  return `${a.song?.name ?? 'Idee'} ${zwei(d.getHours())}-${zwei(d.getMinutes())} Uhr`;
}

/** z. B. „2026-12-30_Refrain neu.m4a“ – so wie alle anderen Aufnahmen im Song-Ordner */
export function dateiname(a: Aufnahme): string {
  const d = new Date(a.beginn);
  const sauber = (a.name || standardName(a)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  // .weba statt .webm: .webm gilt überall als Video
  const endung = a.typ.includes('mp4') ? 'm4a' : a.typ.includes('ogg') ? 'ogg' : 'weba';
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}_${sauber}.${endung}`;
}

export function dauerText(sekunden: number): string {
  const s = Math.max(0, Math.round(sekunden));
  return `${Math.floor(s / 60)}:${zwei(s % 60)}`;
}

export class Aufnahmen<T> {
  liste: Aufnahme[] = [];
  laedtHoch: string | null = null;
  probleme: Record<string, string> = {};
  /** Gesetzt, wenn das Gerät nichts speichern kann – dann liegt die Aufnahme nur im Arbeitsspeicher. */
  warnung = '';

  private lager: Lager;
  private hochlader: Hochlader<T>;
  private onFertig: (a: Aufnahme, ergebnis: T) => void;
  private onFehler: (e: unknown) => void;
  private hoerer = new Set<() => void>();
  private version = 0;
  private imSpeicher = new Map<string, ArrayBuffer[]>();
  private schreibt = new Map<string, Promise<void>>();
  private laeuft: Promise<void> | null = null;
  private geholt: Promise<void> | null = null;

  constructor(
    lager: Lager,
    hochlader: Hochlader<T>,
    onFertig: (a: Aufnahme, ergebnis: T) => void,
    onFehler: (e: unknown) => void = () => {},
  ) {
    this.lager = lager;
    this.hochlader = hochlader;
    this.onFertig = onFertig;
    this.onFehler = onFehler;
  }

  // Für useSyncExternalStore
  abonnieren = (f: () => void) => {
    this.hoerer.add(f);
    return () => void this.hoerer.delete(f);
  };
  stand = () => this.version;
  private melden() {
    this.version++;
    this.hoerer.forEach((f) => f());
  }

  /** Beim Start: Was vom letzten Mal übrig ist, zurückholen. */
  wiederherstellen(laeuftNoch: (id: string) => Promise<boolean> = async () => false): Promise<void> {
    this.geholt ??= this.holen(laeuftNoch);
    return this.geholt;
  }

  private async holen(laeuftNoch: (id: string) => Promise<boolean>): Promise<void> {
    let alte: Aufnahme[];
    try {
      alte = await this.lager.liste();
    } catch {
      return;
    }
    for (const a of alte) {
      if (this.liste.some((x) => x.id === a.id)) continue;
      if (a.status === 'laeuft') {
        if (await laeuftNoch(a.id)) continue; // nimmt gerade in einem anderen Fenster auf
        a.status = 'offen';
        if (!(await this.lager.stuecke(a.id)).length) {
          await this.lager.loeschen(a.id);
          continue;
        }
        await this.lager.sichern(a);
      }
      this.liste.push(a);
    }
    this.liste.sort((a, b) => a.beginn - b.beginn);
    this.melden();
  }

  async beginnen(a: Aufnahme): Promise<void> {
    this.liste = [...this.liste, a];
    this.imSpeicher.set(a.id, []);
    this.melden();
    await this.sichern(a);
  }

  /** Laufend aufgerufen, damit bei einem Absturz höchstens die letzten Sekunden fehlen. */
  stueck(id: string, blob: Blob, dauer: number): void {
    const teile = this.imSpeicher.get(id);
    if (!teile || !blob.size) return;
    // Der Reihe nach, sonst könnten Stücke vertauscht werden
    const p = (this.schreibt.get(id) ?? Promise.resolve()).then(async () => {
      const daten = await blob.arrayBuffer();
      teile.push(daten);
      try {
        await this.lager.stueckSichern(id, teile.length - 1, daten);
        const a = this.finden(id);
        if (a) await this.lager.sichern({ ...a, dauer });
      } catch {
        this.warnen();
      }
    });
    this.schreibt.set(id, p);
  }

  async beenden(id: string, dauer: number): Promise<void> {
    await this.schreibt.get(id);
    this.schreibt.delete(id);
    if (!this.imSpeicher.get(id)?.length) {
      await this.verwerfen(id);
      throw new Error('Es kam kein Ton an, deshalb wurde nichts gespeichert.');
    }
    await this.aendern(id, { status: 'offen', dauer });
  }

  async blob(a: Aufnahme): Promise<Blob> {
    const teile = this.imSpeicher.get(a.id) ?? (await this.lager.stuecke(a.id));
    return new Blob(teile, { type: a.typ.split(';')[0] });
  }

  async aendern(id: string, werte: Partial<Aufnahme>): Promise<void> {
    this.liste = this.liste.map((a) => (a.id === id ? { ...a, ...werte } : a));
    delete this.probleme[id];
    this.melden();
    const a = this.finden(id);
    if (a) await this.sichern(a);
  }

  async ablegen(id: string): Promise<void> {
    await this.aendern(id, { status: 'bereit' });
    await this.hochladen();
  }

  async verwerfen(id: string): Promise<void> {
    this.liste = this.liste.filter((a) => a.id !== id);
    this.imSpeicher.delete(id);
    delete this.probleme[id];
    this.melden();
    try {
      await this.lager.loeschen(id);
    } catch {
      /* war nie gespeichert */
    }
  }

  /** Alles Fertige nach Drive bringen, eins nach dem anderen. Schlägt nie fehl, Probleme stehen in `probleme`. */
  hochladen(): Promise<void> {
    this.laeuft ??= this.alleHochladen().finally(() => {
      this.laeuft = null;
      this.laedtHoch = null;
      this.melden();
      // Kam genau beim Fertigwerden noch etwas dazu?
      if (this.liste.some((a) => a.status === 'bereit' && !this.probleme[a.id])) void this.hochladen();
    });
    return this.laeuft;
  }

  private async alleHochladen() {
    const versucht = new Set<string>();
    for (;;) {
      const a = this.liste.find((x) => x.status === 'bereit' && !versucht.has(x.id));
      if (!a) return;
      versucht.add(a.id);
      delete this.probleme[a.id];
      this.laedtHoch = a.id;
      this.melden();
      try {
        const driveId = a.driveId ?? (await this.hochlader.neueId());
        if (!a.driveId) await this.aendern(a.id, { driveId });
        const blob = await this.blob(a);
        const { groesse, ergebnis } = await this.hochlader.hochladen({ ...a, driveId }, dateiname(a), blob);
        // Erst vom Gerät löschen, wenn Drive wirklich alles hat
        if (groesse !== blob.size) throw new Error('Die Aufnahme kam nicht vollständig in Drive an.');
        await this.verwerfen(a.id);
        this.onFertig(a, ergebnis);
      } catch (e) {
        this.probleme[a.id] = e instanceof Error ? e.message : String(e);
        this.onFehler(e);
      }
    }
  }

  private finden(id: string) {
    return this.liste.find((a) => a.id === id);
  }

  private async sichern(a: Aufnahme) {
    try {
      await this.lager.sichern(a);
    } catch {
      this.warnen();
    }
  }

  private warnen() {
    this.warnung = 'Dieses Gerät kann die Aufnahme nicht zwischenspeichern. Lass die App offen, bis sie hochgeladen ist.';
    this.melden();
  }
}
