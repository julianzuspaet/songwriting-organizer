// song.md: eine normale, lesbare Textdatei pro Song. Reine Umwandlung, kein Drive, keine Oberfläche.
//
//   ---
//   titel: Sterne
//   status: in Arbeit
//   tags: punk, langsam
//   ---
//
//   ## Teile
//
//   ### Strophe
//   Am E G D
//
//   ## Griffe
//
//   - Am7: x 0 2 0 1 0      (Bund je Saite von tief nach hoch, x = gedämpft)
//
//   ## Ablauf
//
//   1. Strophe – 2x, leise
//
//   ## Text
//
//   (alles ab hier ist der Songtext, unverändert)

import { griffLesen, griffText } from './akkord.ts';
import type { Bund } from './akkord.ts';

export const STATUS = ['Idee', 'in Arbeit', 'Demo', 'fertig'] as const;
export type Status = (typeof STATUS)[number];

export interface Teil {
  id: string;
  name: string;
  akkorde: string; // frei, auch mehrzeilig
}

export interface Griff {
  id: string;
  name: string;
  bund: Bund[];
}

export interface AblaufSchritt {
  id: string;
  teilId: string;
  notiz: string;
}

export interface SongDaten {
  status?: Status;
  tags: string[];
  teile: Teil[];
  griffe: Griff[];
  ablauf: AblaufSchritt[];
  text: string;
  /** Von Hand ergänzte Angaben und Abschnitte, die die App nicht kennt, bleiben erhalten. */
  weitereAngaben: string[];
  weitereAbschnitte: { titel: string; inhalt: string }[];
}

let zaehler = 0;
export const neueId = () => `t${Date.now().toString(36)}${(zaehler++).toString(36)}`;

export function leererSong(): SongDaten {
  return { tags: [], teile: [], griffe: [], ablauf: [], text: '', weitereAngaben: [], weitereAbschnitte: [] };
}

export function statusVon(s?: string): Status | undefined {
  return STATUS.find((x) => x.toLowerCase() === s?.trim().toLowerCase());
}

const NOTIZ = ' – ';
const einzeilig = (s: string) => s.replace(/\s+/g, ' ').trim();

export function freierName(wunsch: string, vergeben: Iterable<string>): string {
  const klein = new Set([...vergeben].map((n) => n.toLowerCase()));
  if (!klein.has(wunsch.toLowerCase())) return wunsch;
  let n = 2;
  while (klein.has(`${wunsch} ${n}`.toLowerCase())) n++;
  return `${wunsch} ${n}`;
}

// ------------------------------------------------------------------ Schreiben

export function schreiben(titel: string, d: SongDaten): string {
  const z: string[] = ['---', `titel: ${einzeilig(titel)}`];
  if (d.status) z.push(`status: ${d.status}`);
  if (d.tags.length) z.push(`tags: ${d.tags.join(', ')}`);
  z.push(...d.weitereAngaben, '---', '');

  // Der Ablauf verweist über den Namen auf die Teile, deshalb müssen Namen eindeutig sein.
  const namen = new Map<string, string>();
  for (const t of d.teile) namen.set(t.id, freierName(einzeilig(t.name) || 'Teil', namen.values()));

  if (d.teile.length) {
    z.push('## Teile', '');
    for (const t of d.teile) {
      z.push(`### ${namen.get(t.id)}`);
      // Zeilen mit # am Anfang einrücken, sonst wären sie eine Überschrift
      const akkorde = t.akkorde.replace(/\r\n?/g, '\n').trimEnd();
      if (akkorde) z.push(...akkorde.split('\n').map((l) => (l.startsWith('#') ? ` ${l}` : l)));
      z.push('');
    }
  }
  if (d.griffe.length) {
    z.push('## Griffe', '');
    for (const g of d.griffe) z.push(`- ${einzeilig(g.name) || 'Griff'}: ${griffText(g.bund)}`);
    z.push('');
  }
  const schritte = d.ablauf.filter((s) => namen.has(s.teilId));
  if (schritte.length) {
    z.push('## Ablauf', '');
    schritte.forEach((s, i) => {
      const notiz = einzeilig(s.notiz);
      z.push(`${i + 1}. ${namen.get(s.teilId)}${notiz ? NOTIZ + notiz : ''}`);
    });
    z.push('');
  }
  for (const a of d.weitereAbschnitte) z.push(`## ${a.titel}`, ...a.inhalt.split('\n'), '');
  z.push('## Text', '', d.text.replace(/\r\n?/g, '\n'));
  return z.join('\n') + '\n';
}

// ------------------------------------------------------------------ Lesen

export function lesen(roh: string): SongDaten {
  const d = leererSong();
  let rest = roh.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');

  const kopf = /^---\n([\s\S]*?)(?:^|\n)---(?:\n|$)/.exec(rest);
  if (kopf) {
    rest = rest.slice(kopf[0].length);
    for (const zeile of kopf[1].split('\n')) {
      const m = /^(\w+)\s*:\s*(.*)$/.exec(zeile);
      const feld = m?.[1].toLowerCase();
      if (feld === 'titel') continue; // maßgeblich ist der Ordnername
      if (feld === 'status' && statusVon(m![2])) d.status = statusVon(m![2]);
      else if (feld === 'tags') d.tags = tagsLesen(m![2]);
      else if (zeile.trim()) d.weitereAngaben.push(zeile);
    }
  }

  // Alles ab „## Text“ ist Songtext und wird nicht weiter zerlegt.
  const text = /(?:^|\n)## Text[ \t]*(?:\n|$)/i.exec(rest);
  let vorne = rest;
  if (text) {
    d.text = rest.slice(text.index + text[0].length).replace(/^\n/, '').replace(/\n$/, '');
    vorne = rest.slice(0, text.index);
  }

  const stuecke = vorne.split(/(?:^|\n)## /);
  const davor = stuecke.shift()!.trim();
  if (davor) d.text = d.text ? `${davor}\n\n${d.text}` : davor; // Datei ohne Abschnitte: alles ist Text
  let ablauf = '';
  for (const s of stuecke) {
    const [titel, ...zeilen] = s.split('\n');
    const inhalt = zeilen.join('\n');
    const art = titel.trim().toLowerCase();
    if (art === 'teile') d.teile.push(...teileLesen(inhalt));
    else if (art === 'griffe') {
      const unklar: string[] = [];
      for (const zeile of zeilen) {
        const m = /^\s*[-*]\s*(.+?)\s*:\s*([x\d\s-]+)$/i.exec(zeile);
        const bund = m && griffLesen(m[2]);
        if (bund) d.griffe.push({ id: neueId(), name: m[1], bund });
        else if (zeile.trim()) unklar.push(zeile);
      }
      if (unklar.length) d.weitereAbschnitte.push({ titel: titel.trim(), inhalt: unklar.join('\n') });
    } else if (art === 'ablauf') ablauf += `${inhalt}\n`;
    else d.weitereAbschnitte.push({ titel: titel.trim(), inhalt: inhalt.trimEnd() });
  }
  for (const zeile of ablauf.split('\n')) {
    const eintrag = zeile.replace(/^\s*(?:\d+\.|[-*])\s+/, '').trim();
    if (eintrag) d.ablauf.push(schrittLesen(eintrag, d.teile));
  }
  return d;
}

export function tagsLesen(s: string): string[] {
  const tags = s.replace(/^\[|\]$/g, '').split(',').map((t) => einzeilig(t).replace(/^#/, ''));
  return tags.filter((t, i) => t && tags.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
}

function teileLesen(s: string): Teil[] {
  const [davor, ...teile] = `\n${s}`.split(/\n### /);
  const liste = teile.map((t) => {
    const [name, ...akkorde] = t.split('\n');
    return {
      id: neueId(),
      name: name.trim(),
      akkorde: akkorde.map((l) => l.replace(/^ #/, '#')).join('\n').replace(/^\n+/, '').trimEnd(),
    };
  });
  if (davor.trim()) liste.unshift({ id: neueId(), name: 'Teil', akkorde: davor.trim() });
  return liste;
}

/** Unbekannte Namen (von Hand eingetragen) legen einen leeren Teil an, damit nichts verloren geht. */
function schrittLesen(eintrag: string, teile: Teil[]): AblaufSchritt {
  const klein = eintrag.toLowerCase();
  let teil = teile.find((t) => t.name.toLowerCase() === klein);
  let notiz = '';
  if (!teil) {
    teil = teile
      .filter((t) => klein.startsWith((t.name + NOTIZ).toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (teil) notiz = eintrag.slice(teil.name.length + NOTIZ.length);
  }
  if (!teil) {
    const i = eintrag.indexOf(NOTIZ);
    const name = i > 0 ? eintrag.slice(0, i) : eintrag;
    notiz = i > 0 ? eintrag.slice(i + NOTIZ.length) : '';
    teil = { id: neueId(), name, akkorde: '' };
    teile.push(teil);
  }
  return { id: neueId(), teilId: teil.id, notiz: notiz.trim() };
}

// ------------------------------------------------------------------ Alte Texte übernehmen

const TEIL_WORT =
  '(?:main ?riff|intro|strophe|vers|verse|pre[ -]?chorus|pre[ -]?refrain|refrain|chorus|hook|bridge|c-teil|solo|zwischenspiel|interlude|riff|outro|ende)';
const UEBERSCHRIFT = new RegExp(`^\\(?\\s*(?:\\d+\\.\\s*)?${TEIL_WORT}(?:\\s*\\d+)?(?:\\s*\\([^)]*\\))?\\s*\\)?\\s*:?\\s*\\)?$`, 'i');
const MIT_AKKORDEN = new RegExp(`^((?:\\d+\\.\\s*)?${TEIL_WORT}(?:\\s*\\d+)?)\\s*[:=]?\\s+(.+)$`, 'i');
const AKKORD =
  /^[A-H](?:#|b|is|es)?(?:maj|min|dim|aug|sus|add|m|°|\+|-)?\d{0,2}(?:(?:sus|add|maj|b|#)\d{0,2})*(?:\/[A-H](?:#|b)?)?$/;

export function istAkkordzeile(zeile: string): boolean {
  const teile = zeile.replace(/[|,()]/g, ' ').replace(/(\S)\+(?=\S)/g, '$1 ').split(/\s+/).filter(Boolean);
  const akkorde = teile.filter((t) => !/^(?:\d+x|x\d+|[-–/]|%)$/i.test(t));
  return akkorde.length > 0 && akkorde.every((t) => AKKORD.test(t));
}

/** Alle Akkorde aus den Teilen, jeder einmal, in der Reihenfolge ihres Auftretens. Einzeltöne in Klammern zählen nicht. */
export function akkordNamen(teile: Teil[]): string[] {
  const namen = teile
    .flatMap((t) => t.akkorde.split('\n'))
    .filter(istAkkordzeile)
    .flatMap((z) => z.replace(/\([^)]*\)/g, ' ').split(/[\s|,]+/))
    .filter((t) => AKKORD.test(t));
  return [...new Set(namen)];
}

function teilName(zeile: string): string {
  const s = zeile.trim().replace(/:\s*\)?$/, '').trim();
  return s.startsWith('(') && s.endsWith(')') && s.indexOf(')') === s.length - 1 ? s.slice(1, -1).trim() : s;
}

/**
 * Holt Akkordteile aus einem alten Text. Herausgenommen wird ein Block nur, wenn unter der
 * Überschrift ausschließlich Akkorde stehen. Alles andere bleibt unverändert im Text.
 */
export function altenTextZerlegen(roh: string): { teile: { name: string; akkorde: string }[]; text: string } {
  const zeilen = roh.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
  const teile: { name: string; akkorde: string }[] = [];
  const bleibt: string[] = [];
  let i = 0;
  while (i < zeilen.length) {
    const zeile = zeilen[i].trim();
    if (UEBERSCHRIFT.test(zeile)) {
      // Block: bis zur nächsten Überschrift, Trennlinie oder dem ersten Nicht-Akkord
      let j = i + 1;
      const akkorde: string[] = [];
      while (j < zeilen.length && (!zeilen[j].trim() || istAkkordzeile(zeilen[j]))) {
        if (zeilen[j].trim()) akkorde.push(zeilen[j].trim());
        j++;
      }
      const naechste = zeilen[j]?.trim() ?? '';
      // Folgt direkt (ohne Leerzeile) Liedtext, stehen die Akkorde über den Zeilen: stehen lassen
      const sauber = j >= zeilen.length || !zeilen[j - 1].trim() || UEBERSCHRIFT.test(naechste) ||
        /^-{3,}$/.test(naechste) || MIT_AKKORDEN.test(naechste);
      if (akkorde.length && sauber) {
        teile.push({ name: teilName(zeile), akkorde: akkorde.join('\n') });
        i = j;
        continue;
      }
    } else {
      const m = MIT_AKKORDEN.exec(zeile);
      if (m && istAkkordzeile(m[2])) {
        teile.push({ name: m[1], akkorde: m[2] });
        i++;
        continue;
      }
    }
    bleibt.push(zeilen[i]);
    i++;
  }
  let text = bleibt.join('\n').replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim();
  // Trennlinien weg, die jetzt nichts mehr trennen
  if (teile.length) text = text.replace(/^(?:-{3,}\s*)+/, '').replace(/(?:\s*\n-{3,})+$/, '').trim();
  return { teile, text };
}

/** Übernimmt einen alten Text in den Song: Text wird angehängt, neue Akkordteile kommen dazu. */
export function uebernehmen(d: SongDaten, roh: string): { daten: SongDaten; neueTeile: number } {
  const alt = altenTextZerlegen(roh);
  const teile = [...d.teile];
  const gleich = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
  for (const t of alt.teile)
    if (!teile.some((x) => gleich(x.akkorde, t.akkorde) && x.name.toLowerCase().startsWith(t.name.toLowerCase())))
      teile.push({ id: neueId(), name: freierName(t.name, teile.map((x) => x.name)), akkorde: t.akkorde });
  const text = !alt.text || d.text.includes(alt.text) ? d.text : d.text.trim() ? `${d.text.trimEnd()}\n\n${alt.text}` : alt.text;
  return { daten: { ...d, teile, text }, neueTeile: teile.length - d.teile.length };
}
