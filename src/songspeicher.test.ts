import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leererSong, lesen, schreiben } from './songdatei.ts';
import { ENTWURF, SongSpeicher, entwuerfeNachreichen } from './songspeicher.ts';
import type { SpeicherIO } from './songspeicher.ts';

let lfd = 0;
function welt(start?: string) {
  const w = {
    id: `song${lfd++}`,
    datei: start === undefined ? null : ({ id: 'd1', text: start } as { id: string; text: string } | null),
    lokal: new Map<string, string>(),
    schreibvorgaenge: 0,
    merkmale: 0,
    offline: false,
    bremse: undefined as Promise<void> | undefined,
  };
  const netz = async () => {
    await null;
    if (w.offline) throw new Error('offline');
  };
  const io: SpeicherIO = {
    laden: async () => (await netz(), w.datei && { id: w.datei.id, md5: 'md5:' + w.datei.text, text: w.datei.text }),
    stand: async () => (await netz(), w.datei && 'md5:' + w.datei.text),
    anlegen: async (_s, text) => (await netz(), w.schreibvorgaenge++, (w.datei = { id: 'd1', text }), { id: 'd1', md5: 'md5:' + text }),
    ersetzen: async (id, text) => {
      await netz();
      await w.bremse;
      w.schreibvorgaenge++;
      w.datei = { id, text };
      return { id, md5: 'md5:' + text };
    },
    merkmale: async () => (await netz(), void w.merkmale++),
    entwuerfe: {
      getItem: (k) => w.lokal.get(k) ?? null,
      setItem: (k, v) => void w.lokal.set(k, v),
      removeItem: (k) => void w.lokal.delete(k),
    },
  };
  return { w, io, neu: () => new SongSpeicher({ id: w.id, name: 'Test' }, io) };
}
const mitText = (text: string) => schreiben('Test', { ...leererSong(), text });
const text = (s: SongSpeicher, t: string) => s.aendern({ ...s.daten, text: t });

test('Öffnen schreibt nichts, erste Änderung legt an, zweite ersetzt', async () => {
  const { w, neu } = welt();
  const s = neu();
  await s.laden();
  await s.sichern();
  assert.equal(w.schreibvorgaenge, 0);
  text(s, 'eins');
  assert.equal(w.lokal.size, 1);
  await s.sichern();
  text(s, 'zwei');
  await s.sichern();
  assert.equal(s.zustand, 'gespeichert');
  assert.equal(lesen(w.datei!.text).text, 'zwei');
  assert.deepEqual([w.schreibvorgaenge, w.merkmale, w.lokal.size], [2, 1, 0]);
  await s.schliessen();
});

test('Änderung während des Speicherns geht nicht verloren', async () => {
  const { w, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  let weiter!: () => void;
  w.bremse = new Promise((r) => (weiter = r));
  text(s, 'eins');
  const p = s.sichern();
  await new Promise((r) => setTimeout(r, 5));
  text(s, 'zwei');
  weiter();
  await p;
  assert.equal(lesen(w.datei!.text).text, 'zwei');
  assert.equal(s.zustand, 'gespeichert');
  assert.equal(w.lokal.size, 0);
  await s.schliessen();
});

test('fremde Änderung wird nicht überschrieben', async () => {
  for (const wahl of ['meine', 'andere'] as const) {
    const { w, neu } = welt(mitText('alt'));
    const s = neu();
    await s.laden();
    w.datei!.text = mitText('vom Handy');
    text(s, 'vom PC');
    await s.sichern();
    assert.equal(s.zustand, 'konflikt');
    assert.equal(lesen(w.datei!.text).text, 'vom Handy');
    await s.konfliktLoesen(wahl);
    const soll = wahl === 'meine' ? 'vom PC' : 'vom Handy';
    assert.equal(lesen(w.datei!.text).text, soll);
    assert.equal(s.daten.text, soll);
    assert.equal(s.zustand, 'gespeichert');
    assert.equal(w.lokal.size, 0);
    await s.schliessen();
  }
});

test('auf zwei Geräten gleichzeitig neu angelegt: Konflikt statt zweiter Datei', async () => {
  const { w, neu } = welt();
  const s = neu();
  await s.laden();
  w.datei = { id: 'd1', text: mitText('vom Handy') };
  text(s, 'vom PC');
  await s.sichern();
  assert.equal(s.zustand, 'konflikt');
  await s.schliessen();
});

test('offline: Entwurf bleibt und kommt beim nächsten Öffnen nach Drive', async () => {
  const { w, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  w.offline = true;
  text(s, 'unterwegs');
  await s.schliessen();
  assert.equal(s.zustand, 'fehler');
  assert.equal(w.lokal.size, 1);
  w.offline = false;
  const s2 = neu();
  await s2.laden();
  assert.equal(s2.daten.text, 'unterwegs');
  await s2.sichern();
  assert.equal(lesen(w.datei!.text).text, 'unterwegs');
  assert.equal(w.lokal.size, 0);
  await s2.schliessen();
});

test('alter Entwurf und fremde Änderung: beim Öffnen wird gefragt', async () => {
  const { w, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  w.offline = true;
  text(s, 'unterwegs');
  await s.schliessen();
  w.offline = false;
  w.datei!.text = mitText('vom Tablet');
  const s2 = neu();
  await s2.laden();
  assert.equal(s2.zustand, 'konflikt');
  assert.equal(lesen(w.datei!.text).text, 'vom Tablet');
  await s2.schliessen();
  assert.equal(w.lokal.size, 1);
});

test('schließen und sofort wieder öffnen: kein Konflikt mit sich selbst', async () => {
  const { w, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  text(s, 'eins');
  void s.schliessen();
  const s2 = neu();
  await s2.laden();
  text(s2, 'zwei');
  await s2.sichern();
  assert.equal(s2.zustand, 'gespeichert');
  assert.equal(lesen(w.datei!.text).text, 'zwei');
  await s2.schliessen();
});

test('Entwürfe nachreichen, ohne den Song zu öffnen', async () => {
  const { w, io, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  w.offline = true;
  text(s, 'unterwegs');
  await s.schliessen();
  w.offline = false;
  let gemeldet = '';
  await entwuerfeNachreichen(io, [ENTWURF + w.id, 'theme'], (id) => (gemeldet = id));
  assert.equal(lesen(w.datei!.text).text, 'unterwegs');
  assert.equal(gemeldet, w.id);
  assert.equal(w.lokal.size, 0);
});

test('Datei im Papierkorb wird neu angelegt', async () => {
  const { w, neu } = welt(mitText('alt'));
  const s = neu();
  await s.laden();
  w.datei = null;
  text(s, 'neu');
  await s.sichern();
  assert.equal(lesen(w.datei!.text).text, 'neu');
  await s.schliessen();
});
