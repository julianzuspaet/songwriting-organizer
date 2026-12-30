import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ausschnitt, erkennen, griffLesen, griffText, midi, schieben, stufe, tonName } from './akkord.ts';

const name = (s: string) => erkennen(griffLesen(s)!)[0]?.name;

test('gängige Griffe werden erkannt', () => {
  const soll: Record<string, string> = {
    x32010: 'C', x02210: 'Am', '022100': 'E', '320003': 'G', xx0232: 'D', '133211': 'F', x24442: 'H', x24432: 'Hm',
    x02010: 'Am7', '020100': 'E7', xx0211: 'Dm7', x32000: 'Cmaj7', xx0233: 'Dsus4', xx0230: 'Dsus2', x02200: 'Asus2',
    '022xxx': 'E5', x355xx: 'C5', x32310: 'C7', x3434x: 'Cm7b5', xx0101: 'Ddim7', x32110: 'Caug',
    x35555: 'C6', x02212: 'Am6', x32030: 'Cadd9', '020200': 'E7sus4', x46454: 'C#m7', x46464: 'C#7',
    x68676: 'D#m7', x68686: 'D#7', x68696: 'D#7sus4', '353333': 'Gm7', '464444': 'G#m7', x13321: 'A#m', x13331: 'A#', x7678x: 'E7#9', x3233x: 'C9', x21202: 'H7',
    x01212: 'Adim7', x02110: 'Am(maj7)', xx0222: 'Dmaj7', '3x443x': 'Gmaj7', '3x343x': 'G7', '3x342x': 'G7b5',
  };
  const falsch = Object.entries(soll).filter(([g, n]) => name(g) !== n).map(([g, n]) => `${g}: ${n} ≠ ${name(g)}`);
  assert.deepEqual(falsch, []);
});

test('Umkehrungen und fremder Bass', () => {
  assert.equal(name('032010'), 'C/E');
  assert.equal(name('2x0232'), 'D/F#');
  assert.equal(name('x4x232'), 'D/C#');
  assert.equal(name('x2x232'), 'Hm7'); // D über H ist dasselbe wie Hm7 …
  assert.ok(erkennen(griffLesen('x2x232')!).some((e) => e.name === 'D/H')); // … wird aber auch angeboten
  assert.equal(name('x0x333'), 'Gm/A');
});

test('Mehrdeutiges: der Bass entscheidet, die andere Lesart steht dabei', () => {
  const am7 = erkennen(griffLesen('x02010')!).map((e) => e.name);
  assert.equal(am7[0], 'Am7');
  assert.ok(am7.includes('C6/A'));
});

test('zu wenig Töne', () => {
  assert.deepEqual(erkennen(griffLesen('xxxxxx')!), []);
  assert.deepEqual(erkennen(griffLesen('0xxxx0')!), []);
});

test('Töne und Stufen', () => {
  const g = griffLesen('x02010')!;
  const e = erkennen(g)[0];
  const toene = g.flatMap((b, s) => (b === null ? [] : [midi(s, b)]));
  assert.deepEqual(toene.map(tonName), ['A', 'E', 'G', 'C', 'E']);
  assert.deepEqual(toene.map((t) => stufe(t, e)), ['1', '5', 'b7', 'b3', '5']);
  assert.equal(tonName(midi(4, 0)), 'H');
});

test('Schieben, Ausschnitt, Schreibweise', () => {
  assert.deepEqual(schieben(griffLesen('133211')!, 1), griffLesen('244322'));
  assert.equal(schieben(griffLesen('x02210')!, -1), null);
  assert.equal(schieben(griffLesen('x x x x x 15')!, 1), null);
  assert.deepEqual(ausschnitt(griffLesen('x02210')!), { von: 1, anzahl: 4 });
  assert.deepEqual(ausschnitt(griffLesen('x 10 12 12 11 10')!), { von: 10, anzahl: 4 });
  assert.deepEqual(ausschnitt(griffLesen('x 3 x x 8 x')!), { von: 3, anzahl: 6 });
  assert.equal(griffText(griffLesen('x 10 12 12 11 10')!), 'x 10 12 12 11 10');
  for (const s of ['x0221', 'x 0 2 2 1 16', 'Am', '']) assert.equal(griffLesen(s), null, s);
});
