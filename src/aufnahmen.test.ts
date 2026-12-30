import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Aufnahmen, dateiname, dauerText } from './aufnahmen.ts';
import type { Aufnahme, Hochlader, Lager } from './aufnahmen.ts';

function welt() {
  const w = {
    kopf: new Map<string, Aufnahme>(),
    stuecke: new Map<string, ArrayBuffer[]>(),
    drive: new Map<string, { name: string; text: string }>(),
    offline: false,
    antwortVerloren: false,
    abgeschnitten: false,
    voll: false,
    ids: 0,
    fertig: [] as string[],
  };
  const lager: Lager = {
    liste: async () => [...w.kopf.values()].map((a) => ({ ...a })),
    sichern: async (a) => {
      if (w.voll) throw new Error('voll');
      w.kopf.set(a.id, { ...a });
    },
    stueckSichern: async (id, nr, daten) => {
      if (w.voll) throw new Error('voll');
      const l = w.stuecke.get(id) ?? [];
      l[nr] = daten;
      w.stuecke.set(id, l);
    },
    stuecke: async (id) => w.stuecke.get(id) ?? [],
    loeschen: async (id) => void (w.kopf.delete(id), w.stuecke.delete(id)),
  };
  const netz = async () => {
    await null;
    if (w.offline) throw new Error('offline');
  };
  const hochlader: Hochlader<string> = {
    neueId: async () => (await netz(), `d${++w.ids}`),
    hochladen: async (a, name, blob) => {
      await netz();
      if (!w.drive.has(a.driveId)) w.drive.set(a.driveId, { name, text: await blob.text() });
      if (w.antwortVerloren) throw new Error('Verbindung weg');
      return { groesse: blob.size - (w.abgeschnitten ? 1 : 0), ergebnis: a.driveId };
    },
  };
  return { w, neu: () => new Aufnahmen<string>(lager, hochlader, (a) => w.fertig.push(a.id)) };
}

const beginn = new Date(2026, 11, 30, 9, 5).getTime();
const eine = (id = 'a'): Aufnahme => ({ id, beginn, dauer: 0, typ: 'audio/mp4;codecs=mp4a.40.2', name: '', status: 'laeuft' });
async function aufnehmen(z: Aufnahmen<string>, id = 'a') {
  await z.beginnen(eine(id));
  for (const t of ['eins ', 'zwei ', 'drei']) z.stueck(id, new Blob([t]), 3);
  await z.beenden(id, 9);
}

test('Dateinamen', () => {
  assert.equal(dateiname(eine()), '2026-12-30_Idee 09-05 Uhr.m4a');
  assert.equal(dateiname({ ...eine(), song: { id: '1', name: 'Küssen' } }), '2026-12-30_Küssen 09-05 Uhr.m4a');
  assert.equal(dateiname({ ...eine(), name: ' Refrain 1/2: neu? ', typ: 'audio/webm;codecs=opus' }), '2026-12-30_Refrain 1_2_ neu_.weba');
  assert.deepEqual([0, 59.6, 754].map(dauerText), ['0:00', '1:00', '12:34']);
});

test('aufnehmen, ablegen, danach ist das Gerät leer', async () => {
  const { w, neu } = welt();
  const z = neu();
  await aufnehmen(z);
  assert.equal(w.drive.size, 0);
  await z.ablegen('a');
  assert.deepEqual([...w.drive.values()], [{ name: '2026-12-30_Idee 09-05 Uhr.m4a', text: 'eins zwei drei' }]);
  assert.deepEqual([z.liste.length, w.kopf.size, w.stuecke.size, w.fertig], [0, 0, 0, ['a']]);
});

test('offline bleibt alles auf dem Gerät, auch nach Neustart, und lädt später hoch', async () => {
  const { w, neu } = welt();
  const z = neu();
  await aufnehmen(z);
  w.offline = true;
  await z.ablegen('a');
  assert.equal(z.probleme.a, 'offline');
  const z2 = neu();
  await z2.wiederherstellen();
  assert.equal(z2.liste[0].status, 'bereit');
  w.offline = false;
  await z2.hochladen();
  assert.equal([...w.drive.values()][0].text, 'eins zwei drei');
  assert.equal(w.kopf.size, 0);
});

test('Antwort verloren: zweiter Versuch legt keine zweite Datei an', async () => {
  const { w, neu } = welt();
  const z = neu();
  await aufnehmen(z);
  w.antwortVerloren = true;
  await z.ablegen('a');
  assert.equal(w.kopf.size, 1);
  w.antwortVerloren = false;
  await z.hochladen();
  assert.equal(w.drive.size, 1);
  assert.equal(w.kopf.size, 0);
});

test('unvollständig angekommen: bleibt auf dem Gerät', async () => {
  const { w, neu } = welt();
  const z = neu();
  await aufnehmen(z);
  w.abgeschnitten = true;
  await z.ablegen('a');
  assert.match(z.probleme.a, /nicht vollständig/);
  assert.equal(w.stuecke.get('a')?.length, 3);
});

test('App abgestürzt während der Aufnahme: wird zurückgeholt', async () => {
  const { w, neu } = welt();
  const z = neu();
  await z.beginnen(eine());
  z.stueck('a', new Blob(['eins ']), 3);
  z.stueck('a', new Blob(['zwei']), 6);
  await new Promise((r) => setTimeout(r, 10));
  const anderesFenster = neu();
  await anderesFenster.wiederherstellen(async () => true);
  assert.equal(anderesFenster.liste.length, 0);
  const z2 = neu();
  await z2.wiederherstellen();
  assert.deepEqual([z2.liste[0].status, z2.liste[0].dauer], ['offen', 6]);
  assert.equal(await (await z2.blob(z2.liste[0])).text(), 'eins zwei');
  assert.equal(w.drive.size, 0);
});

test('Gerätespeicher voll: Aufnahme geht trotzdem nach Drive', async () => {
  const { w, neu } = welt();
  w.voll = true;
  const z = neu();
  await aufnehmen(z);
  assert.notEqual(z.warnung, '');
  await z.ablegen('a');
  assert.equal([...w.drive.values()][0].text, 'eins zwei drei');
});

test('kein Ton: nichts bleibt liegen', async () => {
  const { w, neu } = welt();
  const z = neu();
  await z.beginnen(eine());
  await assert.rejects(z.beenden('a', 1), /kein Ton/);
  assert.deepEqual([z.liste.length, w.kopf.size], [0, 0]);
});

test('eine kaputte Aufnahme hält die nächste nicht auf', async () => {
  const { w, neu } = welt();
  const z = neu();
  await aufnehmen(z, 'a');
  await aufnehmen(z, 'b');
  w.offline = true;
  await z.ablegen('a');
  w.offline = false;
  await z.ablegen('b');
  assert.deepEqual(w.fertig.sort(), ['a', 'b']);
});
