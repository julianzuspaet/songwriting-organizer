// Volltextsuche: verzeiht Groß/Klein, Akzente, Satzzeichen und Zeilenumbrüche. Reine Logik, ohne Drive.
export interface Dokument {
  id: string; // Datei-ID
  songId?: string;
  titel: string;
  text: string;
  norm: string;
}

export interface Fund {
  dokument: Dokument;
  rang: number; // 0 = genau so am Wortanfang, 1 = genau so mitten im Wort, 2 = alle Wörter irgendwo
  vor: string;
  treffer: string;
  nach: string;
}

const zeichen = new Map<string, string>();
function vereinfacht(c: string): string {
  let z = zeichen.get(c);
  if (z === undefined) {
    z = c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
    // „ich's“ = „ichs“; alle anderen Satzzeichen trennen Wörter. # bleibt für Akkorde wie G#7.
    if (/^['’‘`´]$/.test(c)) z = '';
    else if (!/^[\p{L}\p{N}#]+$/u.test(z)) z = ' ';
    zeichen.set(c, z);
  }
  return z;
}

/** Suchform und zu jedem ihrer Zeichen die Stelle im Original (Text muss NFC sein). */
function normieren(text: string, karte?: number[]): string {
  let norm = '';
  let leer = true;
  let i = 0;
  for (const c of text) {
    const z = vereinfacht(c);
    if (z !== ' ' || !leer) {
      norm += z;
      if (karte) for (let k = 0; k < z.length; k++) karte.push(i);
    }
    if (z) leer = z === ' ';
    i += c.length;
  }
  return norm;
}

export function dokument(d: Omit<Dokument, 'norm'>): Dokument {
  const text = d.text.normalize('NFC');
  return { ...d, text, norm: normieren(text) };
}

export const MINDESTLAENGE = 3;

function stelle(norm: string, frage: string): { rang: number; von: number; laenge: number } | null {
  let i = norm.indexOf(frage);
  if (i >= 0) {
    // Ein Treffer am Wortanfang ist besser als mitten im Wort
    const amWort = i === 0 ? 0 : norm.indexOf(` ${frage}`) + 1;
    if (i === 0 || amWort > 0) return { rang: 0, von: amWort, laenge: frage.length };
    return { rang: 1, von: i, laenge: frage.length };
  }
  const woerter = frage.split(' ');
  if (woerter.length < 2 || !woerter.every((w) => norm.includes(w))) return null;
  const laengstes = woerter.reduce((a, b) => (b.length > a.length ? b : a));
  i = norm.indexOf(laengstes);
  return { rang: 2, von: i, laenge: laengstes.length };
}

const frageNorm = (frage: string) => normieren(frage.normalize('NFC')).trim();

/** Trefferstelle im Originaltext, für die Hervorhebung */
export function trefferstelle(text: string, frage: string): { von: number; bis: number } | null {
  const f = frageNorm(frage);
  if (f.length < MINDESTLAENGE) return null;
  const karte: number[] = [];
  const s = stelle(normieren(text, karte), f);
  if (!s) return null;
  const letztes = karte[s.von + s.laenge - 1];
  return { von: karte[s.von], bis: letztes + [...text.slice(letztes, letztes + 2)][0].length };
}

const DAVOR = 30;
const DANACH = 70;

function ausschnitt(text: string, von: number, bis: number): Pick<Fund, 'vor' | 'treffer' | 'nach'> {
  const glatt = (s: string) => s.replace(/\s*\n\s*/g, ' / ').replace(/[ \t]+/g, ' ');
  // Ab Zeilenanfang, bei langen Zeilen ab einem Wortanfang kurz vor dem Treffer
  let a = text.lastIndexOf('\n', von - 1) + 1;
  let vor = text.slice(a, von);
  if (von - a > DAVOR) {
    a = von - DAVOR;
    vor = '…' + text.slice(a, von).replace(/^\S*\s/, '');
  }
  let nach = text.slice(bis, bis + DANACH).trimEnd();
  if (bis + DANACH < text.length) nach = nach.replace(/\s\S*$/, '') + ' …';
  return { vor: glatt(vor), treffer: glatt(text.slice(von, bis)), nach: glatt(nach) };
}

export function suchen(dokumente: Iterable<Dokument>, frage: string): Fund[] {
  const f = frageNorm(frage);
  if (f.length < MINDESTLAENGE) return [];
  const funde: Fund[] = [];
  for (const d of dokumente) {
    if (!stelle(d.norm, f)) continue;
    const s = trefferstelle(d.text, frage)!;
    funde.push({ dokument: d, rang: stelle(d.norm, f)!.rang, ...ausschnitt(d.text, s.von, s.bis) });
  }
  return funde.sort((a, b) => a.rang - b.rang);
}

/** Aus einer song.md nur das, wonach man sucht: ohne Kopf und Abschnittstitel. */
export function suchText(songMd: string): string {
  return songMd
    .replace(/\r\n?/g, '\n')
    .replace(/^\ufeff?---\n[\s\S]*?\n---(?:\n|$)/, '')
    .replace(/^## (?:Teile|Griffe|Ablauf|Text)[ \t]*$/gim, '')
    .replace(/^### /gm, '')
    .trim();
}
