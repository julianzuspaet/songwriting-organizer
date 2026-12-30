// Eingangskorb: alles in „Songwriting-Import“, was noch keinem Song zugeordnet ist.
// Die Einschätzung kommt aus dem Katalog (Songwriting/App-Daten/eingang.json, geschrieben von
// altbestand/eingang_export.py). Entscheidungen stehen als App-Eigenschaft an der Originaldatei,
// abgelegt wird immer eine Kopie – so bleibt der Import-Ordner unangetastet.
import { APP_DATA_FOLDER, APP_RECORDINGS_FOLDER, IDEAS_FOLDER, IMPORT_FOLDER } from './config';
import {
  DriveDatei,
  ORDNER,
  alsText,
  eigenschaftenSetzen,
  inPapierkorb,
  inhalt,
  kopieren,
  ordnerAnlegen,
  ordnerFinden,
} from './google/drive';
import { Art, Song, SongDatei, artVon, namenZerlegen, songsOrdner, wurzelOrdner } from './songs';

export type Einschaetzung = 'w' | 'u' | 'n';
export type Entscheidung = 'song' | 'idee' | 'aus';
export type Quelle = 'app' | 'memo' | 'notiz' | 'alt';

interface KatalogInfo {
  e: Einschaetzung;
  v?: string; // Vorschlag Song
  d?: string; // Datum „JJJJ-MM-TT HH:MM“
  l?: string; // Dauer
  p?: string; // Vorschau
  g?: string; // Gründe der Einschätzung
  x?: 1; // schon vom Skript einsortiert
  z?: string; // … in diesen Song
}

export interface EingangDatei extends SongDatei {
  pfad: string; // relativ zu Songwriting-Import, z. B. „iPhone Notizen/2024-05-03_Idee.txt“
  quelle: Quelle;
  einschaetzung: Einschaetzung;
  kat?: KatalogInfo;
  entscheidung?: Entscheidung;
  ziel?: string;
  kopieId?: string;
}

export const EINSCHAETZUNG_TEXT: Record<Einschaetzung, string> = {
  w: 'Musik wahrscheinlich',
  u: 'unklar',
  n: 'eher nicht',
};

const REIHENFOLGE: Record<Einschaetzung, number> = { w: 0, u: 1, n: 2 };

export function sortieren(a: EingangDatei, b: EingangDatei): number {
  return (
    REIHENFOLGE[a.einschaetzung] - REIHENFOLGE[b.einschaetzung] ||
    (b.datum ?? '').localeCompare(a.datum ?? '') ||
    a.titel.localeCompare(b.titel, 'de')
  );
}

async function katalogLaden(): Promise<Record<string, KatalogInfo>> {
  try {
    const daten = await ordnerFinden(APP_DATA_FOLDER, await wurzelOrdner());
    if (!daten) return {};
    const json = (await inhalt(daten.id)).find((d) => d.name === 'eingang.json');
    if (!json) return {};
    const roh = (JSON.parse(await alsText(json)) as { dateien: Record<string, KatalogInfo> }).dateien ?? {};
    // Umlaute einheitlich schreiben: iPhone liefert „u + ¨“, Windows „ü“
    return Object.fromEntries(Object.entries(roh).map(([k, v]) => [k.normalize('NFC'), v]));
  } catch {
    return {}; // ohne Katalog geht es auch, nur ohne Einschätzung
  }
}

/** Alle Dateien im Import-Ordner samt Unterordnern (Ebene für Ebene parallel). */
async function importDateien(): Promise<{ datei: DriveDatei; pfad: string }[]> {
  const wurzel = await ordnerFinden(IMPORT_FOLDER);
  if (!wurzel) return [];
  const ergebnis: { datei: DriveDatei; pfad: string }[] = [];
  let ebene = [{ id: wurzel.id, pfad: '' }];
  while (ebene.length) {
    const inhalte = await Promise.all(ebene.map((o) => inhalt(o.id).then((l) => ({ o, l }))));
    ebene = [];
    for (const { o, l } of inhalte)
      for (const d of l) {
        const pfad = o.pfad ? `${o.pfad}/${d.name}` : d.name;
        if (d.mimeType === ORDNER) ebene.push({ id: d.id, pfad });
        else ergebnis.push({ datei: d, pfad });
      }
  }
  return ergebnis;
}

const QUELLEN: [string, Quelle][] = [
  [`${APP_RECORDINGS_FOLDER}/`, 'app'],
  ['iPhone Sprachmemos/', 'memo'],
  ['iPhone Notizen/', 'notiz'],
];

function alsEingang(datei: DriveDatei, pfad: string, kat?: KatalogInfo): EingangDatei {
  const { titel, datum } = namenZerlegen(datei.name);
  const app = datei.appProperties ?? {};
  const quelle = QUELLEN.find(([ordner]) => pfad.startsWith(ordner))?.[1] ?? 'alt';
  let entscheidung = app.eingang as Entscheidung | undefined;
  let ziel: string | undefined = app.ziel;
  if (!entscheidung && kat?.x) {
    entscheidung = 'song';
    ziel = kat.z;
  }
  return {
    ...datei,
    art: artVon(datei),
    titel,
    datum: kat?.d?.slice(0, 10) ?? datum ?? datei.modifiedTime?.slice(0, 10),
    pfad,
    quelle,
    // Was in der App aufgenommen wurde, ist Musik
    einschaetzung: kat?.e ?? (quelle === 'app' ? 'w' : 'u'),
    kat,
    entscheidung,
    ziel,
    kopieId: app.kopie,
  };
}

/** Frisch in der App aufgenommen: gleich einreihen, ohne alles neu zu laden. */
export function aufnahmeEinreihen(liste: EingangDatei[], datei: DriveDatei): EingangDatei[] {
  if (liste.some((d) => d.id === datei.id)) return liste;
  return [...liste, alsEingang(datei, `${APP_RECORDINGS_FOLDER}/${datei.name}`)].sort(sortieren);
}

export async function eingangLaden(): Promise<EingangDatei[]> {
  const [dateien, katalog] = await Promise.all([importDateien(), katalogLaden()]);
  return dateien
    .map(({ datei, pfad }) => alsEingang(datei, pfad, katalog[pfad.normalize('NFC')]))
    .filter((d) => d.name !== 'desktop.ini' && !d.name.startsWith('.'))
    .sort(sortieren);
}

// ------------------------------------------------------------------ Ablegen

const SONG_UNTERORDNER: Record<Art, string> = {
  audio: 'audio',
  text: 'texte',
  bild: 'bilder',
  video: 'video',
  sonstiges: 'sonstiges',
};
const IDEEN_UNTERORDNER: Record<Art, string> = {
  audio: 'Audio-Snippets',
  text: 'Text-Snippets',
  bild: 'Bilder',
  video: 'Video',
  sonstiges: 'Sonstiges',
};

const ordnerCache = new Map<string, Promise<string>>();

/** Unterordner finden oder anlegen; gleichzeitige Anfragen teilen sich dasselbe Ergebnis. */
export function unterordner(elternId: string, name: string): Promise<string> {
  const schluessel = `${elternId}/${name}`;
  let p = ordnerCache.get(schluessel);
  if (!p) {
    p = ordnerFinden(name, elternId).then(async (o) => (o ?? (await ordnerAnlegen(name, elternId))).id);
    p.catch(() => ordnerCache.delete(schluessel));
    ordnerCache.set(schluessel, p);
  }
  return p;
}

export async function songAnlegen(name: string): Promise<Song> {
  const sauber = name.replace(/[<>:"/\\|?*]/g, '_').trim();
  const id = await unterordner(await songsOrdner(), sauber);
  return { id, name: sauber, tags: [] };
}

function zielName(d: EingangDatei): string {
  return d.datum && !/^\d{4}-\d{2}-\d{2}_/.test(d.name) ? `${d.datum}_${d.name}` : d.name;
}

/** Legt eine Kopie im Song bzw. bei den Ideen ab und merkt sich die Entscheidung am Original. */
export async function ablegen(
  d: EingangDatei,
  entscheidung: Entscheidung,
  song?: Song,
): Promise<Pick<EingangDatei, 'entscheidung' | 'ziel' | 'kopieId'>> {
  let kopieId: string | undefined;
  let ziel: string | undefined;
  if (entscheidung === 'song') {
    if (!song) throw new Error('Kein Song gewählt.');
    const ordner = await unterordner(song.id, SONG_UNTERORDNER[d.art]);
    kopieId = (await kopieren(d.id, zielName(d), ordner)).id;
    ziel = song.name;
  } else if (entscheidung === 'idee') {
    const ideen = await unterordner(await wurzelOrdner(), IDEAS_FOLDER);
    const ordner = await unterordner(ideen, IDEEN_UNTERORDNER[d.art]);
    kopieId = (await kopieren(d.id, zielName(d), ordner)).id;
    ziel = 'Ideen';
  }
  const werte: Record<string, string | null> = { eingang: entscheidung, ziel: ziel ?? null, kopie: kopieId ?? null };
  try {
    await eigenschaftenSetzen(d.id, werte);
  } catch (e) {
    if (kopieId) await inPapierkorb(kopieId).catch(() => {});
    throw e;
  }
  return { entscheidung, ziel, kopieId };
}

/** Macht eine Entscheidung rückgängig: Kopie in den Papierkorb, Markierung weg. */
export async function zuruecknehmen(d: EingangDatei): Promise<void> {
  if (d.kopieId) await inPapierkorb(d.kopieId);
  await eigenschaftenSetzen(d.id, { eingang: null, ziel: null, kopie: null });
}
