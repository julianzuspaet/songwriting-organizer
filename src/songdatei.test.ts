// npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { akkordNamen, altenTextZerlegen, istAkkordzeile, leererSong, lesen, schreiben, uebernehmen } from './songdatei.ts';
import type { SongDaten } from './songdatei.ts';

const ohneIds = (d: SongDaten) => ({
  ...d,
  teile: d.teile.map(({ name, akkorde }) => ({ name, akkorde })),
  griffe: d.griffe.map(({ name, bund }) => ({ name, bund })),
  ablauf: d.ablauf.map((s) => [d.teile.find((t) => t.id === s.teilId)?.name, s.notiz]),
});

const beispiel: SongDaten = {
  status: 'in Arbeit',
  tags: ['punk', 'über Döbeln'],
  teile: [
    { id: 'a', name: 'Strophe', akkorde: 'Am E G D\n2x  Am G#dim G F#dim\n      F F#dim F G' },
    { id: 'b', name: '1. Refrain', akkorde: '# nur Bass\nA5 G5' },
    { id: 'c', name: 'Solo', akkorde: '' },
  ],
  griffe: [
    { id: 'g1', name: 'Am7', bund: [null, 0, 2, 0, 1, 0] },
    { id: 'g2', name: 'Riff: oben', bund: [null, 10, 12, 12, 11, 10] },
  ],
  ablauf: [
    { id: '1', teilId: 'a', notiz: '2x – leise' },
    { id: '2', teilId: 'b', notiz: '' },
    { id: '3', teilId: 'a', notiz: '' },
  ],
  text: '\n  (Strophe 1)\n## kein Abschnitt\n---\n1. Zeile  \n\n\nEnde\n',
  weitereAngaben: ['tempo: 120'],
  weitereAbschnitte: [{ titel: 'Notizen', inhalt: '\nHallo\n### Unterpunkt' }],
};

test('Schreiben und Lesen ändert nichts', () => {
  const gelesen = lesen(schreiben('Test', beispiel));
  assert.deepEqual(ohneIds(gelesen), ohneIds(beispiel));
  assert.equal(schreiben('Test', gelesen), schreiben('Test', beispiel));
});

test('leerer Song', () => {
  assert.deepEqual(lesen(schreiben('X', leererSong())), leererSong());
  assert.deepEqual(lesen(''), leererSong());
});

test('Windows-Zeilenenden und BOM', () => {
  const win = '\ufeff' + schreiben('Test', beispiel).replace(/\n/g, '\r\n');
  assert.deepEqual(ohneIds(lesen(win)), ohneIds(beispiel));
});

test('Datei ohne Abschnitte ist Text, von Hand ergänzter Ablauf bleibt', () => {
  assert.equal(lesen('Nur Text\nzweite Zeile').text, 'Nur Text\nzweite Zeile');
  const d = lesen('## Ablauf\n- Intro\n- Strophe – leise\n- Intro\n## Text\nLa');
  assert.deepEqual(ohneIds(d).ablauf, [['Intro', ''], ['Strophe', 'leise'], ['Intro', '']]);
  assert.equal(d.teile.length, 2);
  assert.equal(d.text, 'La');
});

test('gleiche Teilnamen werden eindeutig, der Ablauf zeigt weiter auf den richtigen', () => {
  const d = lesen(schreiben('T', {
    ...leererSong(),
    teile: [{ id: 'a', name: 'Strophe', akkorde: 'Am' }, { id: 'b', name: 'Strophe', akkorde: 'C' }],
    ablauf: [{ id: '1', teilId: 'b', notiz: '' }],
  }));
  assert.equal(d.teile.find((t) => t.id === d.ablauf[0].teilId)?.akkorde, 'C');
});

test('Akkordzeilen', () => {
  for (const z of ['Am E G D', '2x  Am G#dim G F#dim', 'Dm7 Gm7 E (A7 G#7)', 'D D/C# D/H D/G', 'Fm7 G° G# A# C (Csus4)',
    'Am, E, G, Dsus, D', 'D+D D+C# D+H D+G', '4x G#7', 'Cmaj7 C#m7b5', 'Am7 Am7add6 Am7add#5'])
    assert.ok(istAkkordzeile(z), z);
  for (const z of ['', 'Annabell', 'Es ist kalt', '2x', 'Am Ende', 'Das Haus', 'Ich lieg hier'])
    assert.ok(!istAkkordzeile(z), z);
});

test('alter Text: Akkorde unter der Trennlinie', () => {
  const r = altenTextZerlegen('Erste Zeile\nZweite Zeile\n------\n(Strophe)\nAm E G D\n\n(Refrain)\n2x Am E\nF G\n1. Refrain\nC\nStrophe Am, E');
  assert.deepEqual(r.teile, [
    { name: 'Strophe', akkorde: 'Am E G D' },
    { name: 'Refrain', akkorde: '2x Am E\nF G' },
    { name: '1. Refrain', akkorde: 'C' },
    { name: 'Strophe', akkorde: 'Am, E' },
  ]);
  assert.equal(r.text, 'Erste Zeile\nZweite Zeile');
});

test('alter Text: Überschriften mit Liedtext bleiben, Akkorde über Textzeilen auch', () => {
  const lied = '(Strophe 1)\nAnnabell\naus der Stadt\n\nRefrain:\nAm G\nIch singe laut\n\n---\nzweite Fassung';
  assert.deepEqual(altenTextZerlegen(lied), { teile: [], text: lied });
});

test('zweimal übernehmen verdoppelt nichts', () => {
  const roh = 'La la\n-----\nStrophe:\nAm G';
  const eins = uebernehmen(leererSong(), roh);
  assert.equal(eins.neueTeile, 1);
  const zwei = uebernehmen(eins.daten, roh);
  assert.equal(zwei.neueTeile, 0);
  assert.equal(zwei.daten.text, 'La la');
});

test('Griffe von Hand: Kurzform geht, Unverständliches bleibt stehen', () => {
  const d = lesen('## Griffe\n- Am: x02210\n- E5: 022xxx\nPalm Mute!\n- C: x3\n## Text\nLa');
  assert.deepEqual(d.griffe.map((g) => [g.name, g.bund]), [['Am', [null, 0, 2, 2, 1, 0]], ['E5', [0, 2, 2, null, null, null]]]);
  const nochmal = lesen(schreiben('X', d));
  assert.equal(nochmal.griffe.length, 2);
  assert.deepEqual(nochmal.weitereAbschnitte.map((a) => a.inhalt.trim()), ['Palm Mute!\n- C: x3']);
  assert.equal(schreiben('X', nochmal), schreiben('X', lesen(schreiben('X', nochmal))));
});

test('Akkorde aus den Teilen sammeln', () => {
  const t = (akkorde: string) => ({ id: akkorde, name: 'x', akkorde });
  assert.deepEqual(akkordNamen([t('2x Am E (G D#)\nleise anfangen'), t('Am | Dsus4, F#dim')]), ['Am', 'E', 'Dsus4', 'F#dim']);
});
