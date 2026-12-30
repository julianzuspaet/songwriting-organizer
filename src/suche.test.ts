import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dokument, suchText, suchen, trefferstelle } from './suche.ts';

const d = (id: string, text: string) => dokument({ id, titel: id, text });
const TEXT = 'Der Morgen riecht nach Bus\nich lauf (die) Straße runter\n\nUnd keiner weiß, ob ich’s noch könnte\nG#7 Dm7 Gm7 E';
const wo = (frage: string, text = TEXT) => {
  const s = trefferstelle(text, frage);
  return s && text.slice(s.von, s.bis);
};

test('verzeiht Groß/Klein, Umlaute, ß, Satzzeichen und Zeilenumbruch', () => {
  assert.equal(wo('STRASSE'), 'Straße');
  assert.equal(wo('konnte'), 'könnte');
  assert.equal(wo('weiß ob ichs'), 'weiß, ob ich’s');
  assert.equal(wo("weiss, ob ich's"), 'weiß, ob ich’s');
  assert.equal(wo('bus ich lauf'), 'Bus\nich lauf');
  assert.equal(wo('lauf die straße'), 'lauf (die) Straße');
  assert.equal(wo('  noch   könnte '), 'noch könnte');
});

test('Akkordfolgen', () => {
  assert.equal(wo('g#7 dm7'), 'G#7 Dm7');
  assert.equal(wo('G7 Dm7'), null);
});

test('zerlegte Umlaute vom iPhone', () => {
  const [f] = suchen([d('a', 'Und keiner ko\u0308nnte')], 'könnte');
  assert.equal(f.treffer, 'könnte');
});

test('Wortanfang vor Wortmitte vor verstreuten Wörtern, sonst nichts', () => {
  const docs = [d('verstreut', 'Licht am Ende, viel später Sonne'), d('mitte', 'im ASonne Lichtermeer'), d('anfang', 'das Sonne Licht'), d('nichts', 'Sonne')];
  assert.deepEqual(suchen(docs, 'sonne licht').map((f) => [f.dokument.id, f.rang]), [['anfang', 0], ['mitte', 1], ['verstreut', 2]]);
});

test('zu kurze Fragen finden nichts', () => {
  for (const f of ['', ' ', 'ic', '. ,']) assert.deepEqual(suchen([d('a', TEXT)], f), []);
});

test('Ausschnitt beginnt am Zeilenanfang und kürzt lange Zeilen an Wortgrenzen', () => {
  const [f] = suchen([d('a', TEXT)], 'straße');
  assert.deepEqual([f.vor, f.treffer], ['ich lauf (die) ', 'Straße']);
  assert.match(f.nach, /^ runter \/ Und keiner weiß/);
  const [l] = suchen([d('b', 'wort '.repeat(40) + 'Ziel ' + 'ende '.repeat(40))], 'ziel');
  assert.match(l.vor, /^…(wort )+$/);
  assert.match(l.nach, /ende …$/);
  const [k] = suchen([d('c', 'Ziel')], 'ziel');
  assert.deepEqual([k.vor, k.treffer, k.nach], ['', 'Ziel', '']);
});

test('Emojis verschieben die Stelle nicht', () => {
  assert.equal(wo('kater', '🎸🎸 Der Kater 🎸'), 'Kater');
});

test('song.md ohne Kopf und Abschnittstitel', () => {
  const s = suchText('---\ntitel: X\nstatus: Demo\n---\n\n## Teile\n\n### Strophe\nAm E\n\n## Text\n\nLa la\n');
  assert.deepEqual(s.split(/\n+/), ['Strophe', 'Am E', 'La la']);
});
