// Kleiner Drive-v3-Client: nur das, was die App braucht.
import { aktuellesToken } from './auth';

const API = 'https://www.googleapis.com/drive/v3';
const HOCHLADEN = 'https://www.googleapis.com/upload/drive/v3';
export const ORDNER = 'application/vnd.google-apps.folder';
const GOOGLE_DOC = 'application/vnd.google-apps.document';

export interface DriveDatei {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
  md5Checksum?: string;
  parents?: string[];
}

/** Token fehlt oder ist abgelaufen – die Oberfläche zeigt dann „Neu anmelden“. */
export class AnmeldungNoetig extends Error {
  constructor() {
    super('Bitte neu anmelden.');
  }
}

class DriveFehler extends Error {
  status: number;
  constructor(status: number, text: string) {
    super(`Drive antwortet mit Fehler ${status}${text ? ': ' + text : ''}`);
    this.status = status;
  }
}

/** Der Browser meldet ein Funkloch nur als „Failed to fetch“. */
function netz(url: string, opts: RequestInit): Promise<Response> {
  return fetch(url, opts).catch(() => {
    throw new Error('Keine Verbindung zu Drive.');
  });
}

async function anfrage(
  pfad: string,
  params: Record<string, string> = {},
  schreiben?: { method: 'POST' | 'PATCH'; body: unknown; typ?: string },
  api = API,
): Promise<Response> {
  const token = aktuellesToken();
  if (!token) throw new AnmeldungNoetig();
  const url = `${api}/${pfad}${Object.keys(params).length ? '?' + new URLSearchParams(params) : ''}`;
  const r = await netz(url, {
    method: schreiben?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(schreiben ? { 'Content-Type': schreiben.typ ?? 'application/json' } : {}),
    },
    body: schreiben ? (schreiben.typ ? (schreiben.body as string) : JSON.stringify(schreiben.body)) : undefined,
  });
  if (r.status === 401) throw new AnmeldungNoetig();
  if (!r.ok) {
    let text = '';
    try {
      text = ((await r.json()) as { error?: { message?: string } }).error?.message ?? '';
    } catch {
      /* keine JSON-Antwort */
    }
    throw new DriveFehler(r.status, text);
  }
  return r;
}

const FELDER = 'id,name,mimeType,size,modifiedTime,webViewLink,appProperties,md5Checksum,parents';

export function zitat(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export async function suchen(q: string): Promise<DriveDatei[]> {
  const alle: DriveDatei[] = [];
  let seite: string | undefined;
  do {
    const params: Record<string, string> = {
      q: `${q} and trashed=false`,
      fields: `nextPageToken,files(${FELDER})`,
      pageSize: '1000',
      orderBy: 'name_natural',
    };
    if (seite) params.pageToken = seite;
    const daten = (await (await anfrage('files', params)).json()) as {
      files: DriveDatei[];
      nextPageToken?: string;
    };
    alle.push(...daten.files);
    seite = daten.nextPageToken;
  } while (seite);
  return alle;
}

export function inhalt(ordnerId: string): Promise<DriveDatei[]> {
  return suchen(`${zitat(ordnerId)} in parents`);
}

/** Inhalt vieler Ordner auf einmal, damit nicht jeder Song eine eigene Anfrage braucht */
export async function inhaltVieler(ordnerIds: string[]): Promise<DriveDatei[]> {
  const pakete: string[][] = [];
  for (let i = 0; i < ordnerIds.length; i += 30) pakete.push(ordnerIds.slice(i, i + 30));
  const teile = await Promise.all(pakete.map((p) => suchen(`(${p.map((id) => `${zitat(id)} in parents`).join(' or ')})`)));
  return teile.flat();
}

export async function ordnerFinden(name: string, elternId = 'root'): Promise<DriveDatei | null> {
  const treffer = await suchen(
    `name=${zitat(name)} and mimeType=${zitat(ORDNER)} and ${zitat(elternId)} in parents`,
  );
  return treffer[0] ?? null;
}

// ------------------------------------------------------------------ Schreiben
// Originale werden nie verändert, verschoben oder gelöscht. Die App legt Kopien an, schreibt ihre
// eigenen song.md und merkt sich Entscheidungen als unsichtbare App-Eigenschaft.

/** Prüfsumme des Inhalts, null wenn die Datei im Papierkorb liegt */
export async function pruefsumme(id: string): Promise<string | null> {
  const r = await anfrage(`files/${id}`, { fields: 'md5Checksum,trashed' });
  const d = (await r.json()) as { md5Checksum: string; trashed: boolean };
  return d.trashed ? null : d.md5Checksum;
}

export async function textAnlegen(name: string, elternId: string, text: string): Promise<DriveDatei> {
  const grenze = `grenze${crypto.randomUUID()}`;
  const teil = (typ: string, inhalt: string) => `--${grenze}\r\nContent-Type: ${typ}; charset=UTF-8\r\n\r\n${inhalt}\r\n`;
  const body =
    teil('application/json', JSON.stringify({ name, parents: [elternId], mimeType: 'text/markdown' })) +
    teil('text/markdown', text) +
    `--${grenze}--`;
  const r = await anfrage(
    'files',
    { uploadType: 'multipart', fields: FELDER },
    { method: 'POST', body, typ: `multipart/related; boundary=${grenze}` },
    HOCHLADEN,
  );
  return r.json();
}

export async function textErsetzen(id: string, text: string): Promise<DriveDatei> {
  const r = await anfrage(
    `files/${id}`,
    { uploadType: 'media', fields: FELDER },
    { method: 'PATCH', body: text, typ: 'text/markdown; charset=UTF-8' },
    HOCHLADEN,
  );
  return r.json();
}

export async function ordnerAnlegen(name: string, elternId: string): Promise<DriveDatei> {
  const r = await anfrage('files', { fields: FELDER }, {
    method: 'POST',
    body: { name, mimeType: ORDNER, parents: [elternId] },
  });
  return r.json();
}

export async function kopieren(id: string, name: string, elternId: string): Promise<DriveDatei> {
  const r = await anfrage(`files/${id}/copy`, { fields: FELDER }, {
    method: 'POST',
    body: { name, parents: [elternId] },
  });
  return r.json();
}

/** ID im Voraus holen: Ein wiederholter Upload mit derselben ID kann keine zweite Datei anlegen. */
export async function idVergeben(): Promise<string> {
  const r = await anfrage('files/generateIds', { count: '1', space: 'drive' });
  return ((await r.json()) as { ids: string[] }).ids[0];
}

export async function blobHochladen(
  blob: Blob,
  angaben: Pick<DriveDatei, 'id' | 'name' | 'mimeType' | 'appProperties'> & { parents: string[]; createdTime?: string },
): Promise<DriveDatei> {
  try {
    const start = await anfrage(
      'files',
      { uploadType: 'resumable', fields: FELDER },
      { method: 'POST', body: angaben },
      HOCHLADEN,
    );
    const r = await netz(start.headers.get('Location')!, { method: 'PUT', body: blob });
    if (!r.ok) throw new DriveFehler(r.status, '');
    return r.json();
  } catch (e) {
    // 409: Der vorige Versuch war doch angekommen, nur die Antwort ging verloren
    if (!(e instanceof DriveFehler) || e.status !== 409) throw e;
    return (await anfrage(`files/${angaben.id}`, { fields: FELDER })).json();
  }
}

/** Wert null entfernt die Eigenschaft wieder. */
export async function eigenschaftenSetzen(id: string, werte: Record<string, string | null>): Promise<void> {
  await anfrage(`files/${id}`, { fields: 'id' }, { method: 'PATCH', body: { appProperties: werte } });
}

/** Nur für Kopien, die die App selbst angelegt hat (Rückgängig). Landet im Papierkorb, nicht endgültig weg. */
export async function inPapierkorb(id: string): Promise<void> {
  await anfrage(`files/${id}`, { fields: 'id' }, { method: 'PATCH', body: { trashed: true } });
}

export async function alsBlob(datei: DriveDatei): Promise<Blob> {
  const r = await anfrage(`files/${datei.id}`, { alt: 'media' });
  return r.blob();
}

export async function alsText(datei: DriveDatei): Promise<string> {
  if (datei.mimeType === GOOGLE_DOC) {
    const r = await anfrage(`files/${datei.id}/export`, { mimeType: 'text/plain' });
    return r.text();
  }
  const blob = await alsBlob(datei);
  const endung = endungVon(datei.name);
  if (endung === 'docx' || endung === 'odt') return officeText(blob, endung);
  const roh = new Uint8Array(await blob.arrayBuffer());
  let text = textDekodieren(roh);
  if (endung === 'rtf') text = rtfText(text);
  return text;
}

export function endungVon(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

function textDekodieren(roh: Uint8Array): string {
  if (roh[0] === 0xff && roh[1] === 0xfe) return new TextDecoder('utf-16le').decode(roh);
  if (roh[0] === 0xfe && roh[1] === 0xff) return new TextDecoder('utf-16be').decode(roh);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(roh).replace(/^\ufeff/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(roh);
  }
}

function rtfText(rtf: string): string {
  return rtf
    .replace(/\\'([0-9a-f]{2})/gi, (_, h: string) =>
      new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(h, 16)])),
    )
    .replace(/\\par[d]?\b ?/g, '\n')
    .replace(/\\[a-z]+-?\d* ?|[{}]/gi, '')
    .trim();
}

async function officeText(blob: Blob, endung: string): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(blob);
  const innen = endung === 'docx' ? 'word/document.xml' : 'content.xml';
  const datei = zip.file(innen);
  if (!datei) return '';
  let xml = await datei.async('string');
  xml =
    endung === 'docx'
      ? xml.replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<w:tab\/>/g, '\t')
      : xml.replace(/<\/text:p>|<text:line-break\/>/g, '\n');
  const doc = new DOMParser().parseFromString(`<x>${xml.replace(/<[^>]+>/g, '')}</x>`, 'text/html');
  return (doc.body.textContent ?? '').trim();
}
