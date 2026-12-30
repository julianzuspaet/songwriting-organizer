// Songs aus der Drive-Struktur lesen:
//   Songwriting/Songs/<Song>/audio | texte | bilder | video
//   Songwriting/Songs/<Song>/song.md (Status, Tags, Teile, Ablauf, Text)
import { ROOT_FOLDER, SONG_FILE, SONGS_FOLDER } from './config';
import {
  DriveDatei, ORDNER, alsText, eigenschaftenSetzen, endungVon, inhalt, ordnerFinden, pruefsumme, suchen,
  textAnlegen, textErsetzen, zitat,
} from './google/drive';
import { Status, statusVon } from './songdatei';
import type { SpeicherIO } from './songspeicher';

export interface Song {
  id: string;
  name: string;
  geaendert?: string;
  status?: Status;
  tags: string[];
}

export type Art = 'audio' | 'text' | 'bild' | 'video' | 'sonstiges';

export interface SongDatei extends DriveDatei {
  art: Art;
  titel: string;
  datum?: string; // JJJJ-MM-TT aus dem Dateinamen
}

export interface SongInhalt {
  dateien: SongDatei[];
}

const ENDUNGEN: Record<Exclude<Art, 'sonstiges'>, string[]> = {
  audio: ['m4a', 'mp3', 'wav', 'aac', '3gp', '3ga', 'amr', 'ogg', 'opus', 'flac', 'wma', 'caf', 'aif', 'aiff', 'weba'],
  text: ['txt', 'md', 'rtf', 'text', 'docx', 'odt'],
  bild: ['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif'],
  video: ['mp4', 'mov', '3gpp', 'webm', 'mkv'],
};

export function artVon(d: DriveDatei): Art {
  if (d.mimeType === 'application/vnd.google-apps.document') return 'text';
  const e = endungVon(d.name);
  for (const [art, liste] of Object.entries(ENDUNGEN)) if (liste.includes(e)) return art as Art;
  if (d.mimeType.startsWith('audio/')) return 'audio';
  if (d.mimeType.startsWith('image/')) return 'bild';
  if (d.mimeType.startsWith('video/')) return 'video';
  return 'sonstiges';
}

/** Für Suchen: klein, ohne Akzente, ß → ss */
export function normal(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}

export function songSortieren(a: Song, b: Song): number {
  return a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true });
}

/** „2023-06-21_Grau auf grau.m4a“ → Datum 2023-06-21, Titel „Grau auf grau“ */
export function namenZerlegen(name: string): { titel: string; datum?: string } {
  const ohneEndung = name.replace(/\.[^.]+$/, '');
  const m = /^(\d{4}-\d{2}-\d{2})_(.+)$/.exec(ohneEndung);
  return m ? { datum: m[1], titel: m[2] } : { titel: ohneEndung };
}

export function datumDeutsch(iso?: string): string {
  if (!iso) return '';
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${t}.${m}.${j}`;
}

let songsOrdnerId: string | null = null;
let wurzelId: string | null = null;

export class OrdnerFehlt extends Error {}

export async function wurzelOrdner(): Promise<string> {
  if (wurzelId) return wurzelId;
  const wurzel = await ordnerFinden(ROOT_FOLDER);
  if (!wurzel) throw new OrdnerFehlt(`Der Ordner „${ROOT_FOLDER}“ wurde in deinem Drive nicht gefunden.`);
  wurzelId = wurzel.id;
  return wurzel.id;
}

export async function songsOrdner(): Promise<string> {
  if (songsOrdnerId) return songsOrdnerId;
  const songs = await ordnerFinden(SONGS_FOLDER, await wurzelOrdner());
  if (!songs) throw new OrdnerFehlt(`In „${ROOT_FOLDER}“ fehlt der Ordner „${SONGS_FOLDER}“.`);
  songsOrdnerId = songs.id;
  return songs.id;
}

// Drive erlaubt 124 Bytes pro Eigenschaft und 30 Eigenschaften, deshalb je Tag ein eigenes Feld
export const MAX_TAGS = 20;
export const MAX_TAG_LAENGE = 30;
const TAG_FELDER = Array.from({ length: MAX_TAGS }, (_, i) => `tag${i}`);

export const driveSpeicher: SpeicherIO = {
  async laden(songId) {
    const treffer = await suchen(`name=${zitat(SONG_FILE)} and ${zitat(songId)} in parents`);
    const datei = treffer.sort((a, b) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? ''))[0];
    if (!datei) return null;
    // Prüfsumme einzeln abfragen: Suchergebnisse können kurz nach dem Speichern veraltet sein
    const [md5, text] = await Promise.all([pruefsumme(datei.id), alsText(datei)]);
    return md5 ? { id: datei.id, md5, text } : null;
  },
  stand: pruefsumme,
  async anlegen(songId, text) {
    const d = await textAnlegen(SONG_FILE, songId, text);
    return { id: d.id, md5: d.md5Checksum! };
  },
  async ersetzen(id, text) {
    const d = await textErsetzen(id, text);
    return { id: d.id, md5: d.md5Checksum! };
  },
  merkmale(songId, { status, tags }) {
    const felder = TAG_FELDER.map((k, i) => [k, tags[i]?.slice(0, MAX_TAG_LAENGE) ?? null]);
    return eigenschaftenSetzen(songId, { status: status ?? null, ...Object.fromEntries(felder) });
  },
  entwuerfe: localStorage,
};

export async function songsLaden(): Promise<Song[]> {
  const ordner = await inhalt(await songsOrdner());
  return ordner
    .filter((d) => d.mimeType === ORDNER)
    .map((d) => ({
      id: d.id,
      name: d.name,
      geaendert: d.modifiedTime,
      status: statusVon(d.appProperties?.status),
      tags: TAG_FELDER.map((k) => d.appProperties?.[k]).filter((t): t is string => !!t),
    }))
    .sort(songSortieren);
}

export function alsSongDatei(d: DriveDatei): SongDatei {
  return { ...d, art: artVon(d), ...namenZerlegen(d.name) };
}

export async function songInhaltLaden(song: Song): Promise<SongInhalt> {
  const oben = await inhalt(song.id);
  const unterordner = oben.filter((d) => d.mimeType === ORDNER);
  const tiefer = await Promise.all(unterordner.map((o) => inhalt(o.id)));
  const alle = [
    ...oben.filter((d) => d.mimeType !== ORDNER && d.name !== SONG_FILE),
    ...tiefer.flat().filter((d) => d.mimeType !== ORDNER),
  ];
  const dateien = alle.map(alsSongDatei);
  // Neueste zuerst, Dateien ohne Datum ans Ende
  dateien.sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? '') || a.titel.localeCompare(b.titel, 'de'));
  return { dateien };
}
