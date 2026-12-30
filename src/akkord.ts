// Griffe → Töne → Akkordnamen. Deutsche Schreibweise wie in den Songs: H statt B, sonst immer Kreuze.
export const TOENE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
/** Standardstimmung als MIDI-Töne, von der tiefen zur hohen Saite */
export const STIMMUNG = [40, 45, 50, 55, 59, 64];
export const SAITEN = ['E', 'A', 'D', 'G', 'H', 'e'];
export const MAX_BUND = 15;

/** Bund je Saite, von tief nach hoch; null = gedämpft */
export type Bund = number | null;

export const leererGriff = (): Bund[] => STIMMUNG.map(() => null);
export const midi = (saite: number, bund: number) => STIMMUNG[saite] + bund;
export const tonName = (m: number) => TOENE[m % 12];

export interface Erkannt {
  name: string;
  grundton: number; // 0–11
  /** Halbtonabstand zum Grundton → „b3“, „5“ … */
  stufen: Map<number, string>;
}

const HALBTOENE: Record<string, number> = {
  '1': 0, b9: 1, '2': 2, '9': 2, b3: 3, '#9': 3, '3': 4, '4': 5, '11': 5, b5: 6, '#11': 6,
  '5': 7, '#5': 8, '6': 9, '13': 9, bb7: 9, b7: 10, '7': 11,
};
const STANDARD_STUFEN = ['1', 'b9', '9', 'b3', '3', '11', 'b5', '5', '#5', '6', 'b7', '7'];

// Endung, Stufen, weglassbare Stufen. Reihenfolge = Vorrang bei Mehrdeutigkeit.
const VORLAGEN: [string, string, string?][] = [
  ['', '1 3 5'], ['m', '1 b3 5'], ['5', '1 5'],
  ['7', '1 3 5 b7', '5'], ['m7', '1 b3 5 b7', '5'], ['maj7', '1 3 5 7', '5'],
  ['sus4', '1 4 5'], ['sus2', '1 2 5'], ['dim', '1 b3 b5'], ['aug', '1 3 #5'],
  ['6', '1 3 5 6'], ['m6', '1 b3 5 6'], ['m7b5', '1 b3 b5 b7'], ['dim7', '1 b3 b5 bb7'],
  ['add9', '1 3 5 9'], ['madd9', '1 b3 5 9'], ['7sus4', '1 4 5 b7', '5'],
  ['9', '1 3 5 b7 9', '5'], ['m9', '1 b3 5 b7 9', '5'], ['maj9', '1 3 5 7 9', '5'],
  ['m(maj7)', '1 b3 5 7', '5'], ['7b5', '1 3 b5 b7'], ['7#5', '1 3 #5 b7'],
  ['7b9', '1 3 5 b7 b9', '5'], ['7#9', '1 3 5 b7 #9', '5'], ['maj7#11', '1 3 5 7 #11', '5'],
  ['6/9', '1 3 5 6 9', '5'], ['add11', '1 3 5 11'], ['madd11', '1 b3 5 11'], ['9sus4', '1 4 5 b7 9', '5'],
  ['m11', '1 b3 5 b7 9 11', '5 9'], ['13', '1 3 5 b7 9 13', '5 9'], ['m13', '1 b3 5 b7 9 13', '5 9'],
  ['7sus2', '1 2 5 b7', '5'], ['m7#5', '1 b3 #5 b7'], ['maj7#5', '1 3 #5 7'], ['b5', '1 3 b5'],
  ['(no5)', '1 3'], ['m(no5)', '1 b3'],
];
const TABELLE = VORLAGEN.map(([endung, stufen, ohne = '']) => ({
  endung,
  stufen: new Map(stufen.split(' ').map((s) => [HALBTOENE[s], s])),
  pflicht: stufen.split(' ').filter((s) => !ohne.split(' ').includes(s)).map((s) => HALBTOENE[s]),
}));

function treffer(klassen: Set<number>, grundton: number) {
  const abstaende = [...klassen].map((k) => (k - grundton + 12) % 12);
  return TABELLE.map((v, rang) => ({ ...v, rang, fehlt: v.stufen.size - abstaende.length })).filter(
    (v) => abstaende.every((a) => v.stufen.has(a)) && v.pflicht.every((p) => abstaende.includes(p)),
  );
}

/** Mögliche Namen, der naheliegendste zuerst. Leer bei weniger als zwei verschiedenen Tönen. */
export function erkennen(griff: Bund[]): Erkannt[] {
  const toene = griff.flatMap((b, s) => (b === null ? [] : [midi(s, b)])).sort((a, b) => a - b);
  const klassen = new Set(toene.map((t) => t % 12));
  if (klassen.size < 2) return [];
  const bass = toene[0] % 12;
  const liste: (Erkannt & { punkte: number })[] = [];
  const dazu = (grundton: number, t: ReturnType<typeof treffer>[number], punkte: number, stufen = t.stufen) => {
    const name = TOENE[grundton] + t.endung + (grundton === bass ? '' : `/${TOENE[bass]}`);
    if (!liste.some((x) => x.name === name)) liste.push({ name, grundton, stufen, punkte });
  };

  for (const k of klassen)
    for (const t of treffer(klassen, k)) dazu(k, t, t.rang * 0.1 + t.fehlt * 3 + (k === bass ? 0 : 6));

  // Dreiklang über fremdem Basston, z. B. D/C# oder Gm/A
  const oben = new Set(toene.slice(1).map((t) => t % 12));
  if (!oben.has(bass) && oben.size >= 3)
    for (const k of oben)
      for (const t of treffer(oben, k).filter((x) => x.rang < 2)) {
        const abstand = (bass - k + 12) % 12;
        dazu(k, t, 5 + t.rang * 0.1, new Map([...t.stufen, [abstand, STANDARD_STUFEN[abstand]]]));
      }
  return liste.sort((a, b) => a.punkte - b.punkte).map(({ punkte: _, ...e }) => e);
}

export function stufe(m: number, e?: Erkannt): string {
  if (!e) return '';
  const abstand = (m - e.grundton + 120) % 12;
  return e.stufen.get(abstand) ?? STANDARD_STUFEN[abstand];
}

/** Ganzen Griff um einen Bund verschieben; null, wenn es nicht geht. */
export function schieben(griff: Bund[], um: 1 | -1): Bund[] | null {
  const neu = griff.map((b) => (b === null ? null : b + um));
  return neu.every((b) => b === null || (b >= 0 && b <= MAX_BUND)) && neu.some((b) => b !== null) ? neu : null;
}

/** Ausschnitt für das kleine Bild: erster gezeigter Bund und Anzahl der Bünde (mindestens 4). */
export function ausschnitt(griff: Bund[]): { von: number; anzahl: number } {
  const gegriffen = griff.filter((b): b is number => !!b);
  if (!gegriffen.length) return { von: 1, anzahl: 4 };
  const max = Math.max(...gegriffen);
  const von = max <= 4 ? 1 : Math.min(...gegriffen);
  return { von, anzahl: Math.max(4, max - von + 1) };
}

export const griffText = (griff: Bund[]) => griff.map((b) => b ?? 'x').join(' ');

/** „x 0 2 0 1 0“ oder kurz „x02010“ */
export function griffLesen(s: string): Bund[] | null {
  const teile = /^[x\d]{6}$/i.test(s.trim()) ? s.trim().split('') : s.trim().split(/[\s-]+/);
  if (teile.length !== 6 || !teile.every((t) => /^(?:x|\d{1,2})$/i.test(t) && !(Number(t) > MAX_BUND))) return null;
  return teile.map((t) => (/x/i.test(t) ? null : Number(t)));
}
