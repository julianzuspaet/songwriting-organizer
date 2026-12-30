// Kleiner Drive-v3-Client: nur das, was die App braucht.
import { aktuellesToken } from './auth';

const API = 'https://www.googleapis.com/drive/v3';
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
}

/** Token fehlt oder ist abgelaufen – die Oberfläche zeigt dann „Neu anmelden“. */
export class AnmeldungNoetig extends Error {
  constructor() {
    super('Bitte neu anmelden.');
  }
}

async function anfrage(
  pfad: string,
  params: Record<string, string> = {},
  schreiben?: { method: 'POST' | 'PATCH'; body: unknown },
): Promise<Response> {
  const token = aktuellesToken();
  if (!token) throw new AnmeldungNoetig();
  const url = `${API}/${pfad}${Object.keys(params).length ? '?' + new URLSearchParams(params) : ''}`;
  const r = await fetch(url, {
    method: schreiben?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(schreiben ? { 'Content-Type': 'application/json' } : {}),
    },
    body: schreiben ? JSON.stringify(schreiben.body) : undefined,
  });
  if (r.status === 401) throw new AnmeldungNoetig();
  if (!r.ok) {
    let text = '';
    try {
      text = ((await r.json()) as { error?: { message?: string } }).error?.message ?? '';
    } catch {
      /* keine JSON-Antwort */
    }
    throw new Error(`Drive antwortet mit Fehler ${r.status}${text ? ': ' + text : ''}`);
  }
  return r;
}

const FELDER = 'id,name,mimeType,size,modifiedTime,webViewLink,appProperties';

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

export async function ordnerFinden(name: string, elternId = 'root'): Promise<DriveDatei | null> {
  const treffer = await suchen(
    `name=${zitat(name)} and mimeType=${zitat(ORDNER)} and ${zitat(elternId)} in parents`,
  );
  return treffer[0] ?? null;
}

// ------------------------------------------------------------------ Schreiben
// Die App legt nur Kopien an und merkt sich Entscheidungen als unsichtbare App-Eigenschaft
// an der Originaldatei. Originale werden nie verschoben oder gelöscht.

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
