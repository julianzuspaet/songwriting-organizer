// Anmeldung über Google Identity Services (Token-Modell, ohne eigenen Server).
// Das Zugriffs-Token gilt eine Stunde und liegt im localStorage dieses Geräts.
// Am PC: Anmeldefenster. Auf dem iPhone / in der installierten App: Weiterleitung zu Google und zurück,
// weil Anmeldefenster dort oft hängen bleiben.
import { DRIVE_SCOPE, GOOGLE_CLIENT_ID } from '../config';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(opts?: { prompt?: string; login_hint?: string }): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

const SPEICHER = 'gtoken';
const STATUS = 'gstate';
let client: TokenClient | null = null;
let token: string | null = null;
let gueltigBis = 0;
let warten: { ok: (t: string) => void; fehler: (e: Error) => void } | null = null;

(() => {
  try {
    const roh = localStorage.getItem(SPEICHER);
    if (roh) {
      const g = JSON.parse(roh) as { token: string; bis: number };
      if (g.bis > Date.now() + 60_000) {
        token = g.token;
        gueltigBis = g.bis;
      }
    }
  } catch {
    /* kaputter Eintrag – neu anmelden */
  }
})();

function skriptLaden(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, fehler) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => fehler(new Error('Google-Anmeldung konnte nicht geladen werden. Bist du online?'));
    document.head.appendChild(s);
  });
}

export async function vorbereiten(): Promise<void> {
  await skriptLaden();
  if (client) return;
  client = window.google!.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: (r) => {
      const w = warten;
      warten = null;
      if (r.error || !r.access_token) {
        w?.fehler(new Error(r.error_description || r.error || 'Anmeldung abgebrochen'));
        return;
      }
      speichern(r.access_token, r.expires_in);
      w?.ok(r.access_token);
    },
    error_callback: (e) => {
      const w = warten;
      warten = null;
      w?.fehler(new Error(e.type === 'popup_closed' ? 'Anmeldefenster geschlossen' : e.message || e.type));
    },
  });
}

function speichern(t: string, sekunden?: number | string): void {
  token = t;
  gueltigBis = Date.now() + Number(sekunden ?? 3600) * 1000;
  localStorage.setItem(SPEICHER, JSON.stringify({ token, bis: gueltigBis }));
}

/** Installierte App (Home-Bildschirm) oder iPhone/iPad: Weiterleitung statt Fenster. */
export function perWeiterleitung(): boolean {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return standalone || ios;
}

function rueckkehrAdresse(): string {
  return location.origin + import.meta.env.BASE_URL;
}

function weiterleiten(): void {
  const status = crypto.getRandomValues(new Uint32Array(2)).join('-');
  localStorage.setItem(STATUS, status);
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: rueckkehrAdresse(),
    response_type: 'token',
    scope: DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state: status,
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

/**
 * Nach der Rückkehr von Google steht das Token im Adress-Anhang (#access_token=…).
 * Gibt eine Fehlermeldung zurück, falls Google die Anmeldung abgelehnt hat.
 */
export function weiterleitungAuswerten(): string | null {
  if (!location.hash.includes('access_token=') && !location.hash.includes('error=')) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  const erwartet = localStorage.getItem(STATUS);
  localStorage.removeItem(STATUS);
  history.replaceState(null, '', location.pathname + location.search);
  if (p.get('error')) return p.get('error') === 'access_denied' ? 'Anmeldung abgebrochen.' : `Google meldet: ${p.get('error')}`;
  if (!erwartet || p.get('state') !== erwartet) return 'Anmeldung konnte nicht bestätigt werden. Bitte nochmal versuchen.';
  speichern(p.get('access_token')!, p.get('expires_in') ?? undefined);
  return null;
}

/** Muss aus einem Klick heraus aufgerufen werden, sonst blockt der Browser das Anmeldefenster. */
export async function anmelden(): Promise<string> {
  if (perWeiterleitung()) {
    weiterleiten();
    return new Promise(() => {}); // die Seite wird gleich verlassen
  }
  await vorbereiten();
  return new Promise((ok, fehler) => {
    warten = { ok, fehler };
    client!.requestAccessToken({ prompt: '' });
  });
}

export function aktuellesToken(): string | null {
  return token && gueltigBis > Date.now() + 30_000 ? token : null;
}

export function abmelden(): void {
  if (token) window.google?.accounts.oauth2.revoke(token);
  token = null;
  gueltigBis = 0;
  localStorage.removeItem(SPEICHER);
}
