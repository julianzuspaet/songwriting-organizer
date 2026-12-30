// Songs aus der Drive-Struktur lesen:
//   Songwriting/Songs/<Song>/audio | texte | bilder | video
import { ROOT_FOLDER, SONGS_FOLDER } from './config';
import { DriveDatei, ORDNER, endungVon, inhalt, ordnerFinden } from './google/drive';

export interface Song {
  id: string;
  name: string;
  geaendert?: string;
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

/** „2023-06-21_Grau auf grau.m4a“ → Datum 2023-06-21, Titel „Grau auf grau“ */
/** Für Suchen: klein, ohne Akzente, ß → ss */
export function normal(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}

export function songSortieren(a: Song, b: Song): number {
  return a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true });
}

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

export async function songsLaden(): Promise<Song[]> {
  const ordner = await inhalt(await songsOrdner());
  return ordner
    .filter((d) => d.mimeType === ORDNER)
    .map((d) => ({ id: d.id, name: d.name, geaendert: d.modifiedTime }))
    .sort(songSortieren);
}

export async function songInhaltLaden(song: Song): Promise<SongInhalt> {
  const oben = await inhalt(song.id);
  const unterordner = oben.filter((d) => d.mimeType === ORDNER);
  const tiefer = await Promise.all(unterordner.map((o) => inhalt(o.id)));
  const alle = [...oben.filter((d) => d.mimeType !== ORDNER), ...tiefer.flat().filter((d) => d.mimeType !== ORDNER)];
  const dateien = alle.map((d) => ({ ...d, art: artVon(d), ...namenZerlegen(d.name) }));
  // Neueste zuerst, Dateien ohne Datum ans Ende
  dateien.sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? '') || a.titel.localeCompare(b.titel, 'de'));
  return { dateien };
}
