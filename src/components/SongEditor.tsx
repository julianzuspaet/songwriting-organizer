import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { STATUS, freierName, neueId } from '../songdatei';
import type { AblaufSchritt, SongDaten, Teil } from '../songdatei';
import { MAX_TAGS, MAX_TAG_LAENGE } from '../songs';

const TEIL_NAMEN = ['Intro', 'Strophe', 'Pre-Chorus', 'Refrain', 'Bridge', 'Solo', 'Outro'];

export interface EditorProps {
  daten: SongDaten;
  onAendern: (d: SongDaten) => void;
}

/** Textfeld, das mit dem Inhalt wächst (reines CSS, die Seite springt beim Tippen nicht). */
export function TextFeld(p: { wert: string; onWert: (s: string) => void; platzhalter: string; label: string; klasse?: string }) {
  return (
    <div className={`textfeld ${p.klasse ?? ''}`} data-wert={p.wert + ' '}>
      <textarea
        value={p.wert}
        placeholder={p.platzhalter}
        aria-label={p.label}
        spellCheck={false}
        rows={1}
        onChange={(e) => p.onWert(e.target.value)}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Status & Tags

export function Merkmale({ daten, onAendern, alleTags }: EditorProps & { alleTags: string[] }) {
  const [neu, setNeu] = useState('');
  const liste = useId();
  const hat = (t: string) => daten.tags.some((x) => x.toLowerCase() === t.toLowerCase());

  const hinzu = (eingabe: string) => {
    const tags = [...daten.tags];
    for (const roh of eingabe.split(',')) {
      const t = roh.replace(/\s+/g, ' ').trim().replace(/^#/, '').slice(0, MAX_TAG_LAENGE);
      // Schreibweise vorhandener Tags übernehmen, damit nicht „Punk“ und „punk“ nebeneinander stehen
      const bekannt = alleTags.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
      if (bekannt && tags.length < MAX_TAGS && !tags.some((x) => x.toLowerCase() === bekannt.toLowerCase())) tags.push(bekannt);
    }
    setNeu('');
    if (tags.length !== daten.tags.length) onAendern({ ...daten, tags });
  };

  return (
    <div className="card merkmale">
      <div className="chips" role="group" aria-label="Status">
        {STATUS.map((s) => (
          <button
            key={s}
            className={daten.status === s ? 'aktiv' : ''}
            aria-pressed={daten.status === s}
            onClick={() => onAendern({ ...daten, status: daten.status === s ? undefined : s })}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="tags">
        {daten.tags.map((t) => (
          <button
            key={t}
            className="tag"
            title={`Tag „${t}“ entfernen`}
            onClick={() => onAendern({ ...daten, tags: daten.tags.filter((x) => x !== t) })}
          >
            {t} <X size={12} />
          </button>
        ))}
        {daten.tags.length < MAX_TAGS && (
          <input
            type="text"
            value={neu}
            list={liste}
            maxLength={120}
            placeholder="Tag hinzufügen …"
            aria-label="Tag hinzufügen"
            enterKeyHint="done"
            onChange={(e) => (e.target.value.endsWith(',') ? hinzu(e.target.value) : setNeu(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') hinzu(neu);
              else if (e.key === 'Backspace' && !neu && daten.tags.length)
                onAendern({ ...daten, tags: daten.tags.slice(0, -1) });
            }}
            onBlur={() => neu.trim() && hinzu(neu)}
          />
        )}
        <datalist id={liste}>
          {alleTags.filter((t) => !hat(t)).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Teile mit Akkorden

export function Teile({ daten, onAendern, onLoeschen }: EditorProps & { onLoeschen: (d: SongDaten, text: string) => void }) {
  const setze = (id: string, w: Partial<Teil>) =>
    onAendern({ ...daten, teile: daten.teile.map((t) => (t.id === id ? { ...t, ...w } : t)) });

  // Namen müssen eindeutig sein, weil der Ablauf in der Datei über den Namen verweist
  const nameFertig = (t: Teil) => {
    const andere = daten.teile.filter((x) => x.id !== t.id).map((x) => x.name);
    const name = freierName(t.name.replace(/\s+/g, ' ').trim() || 'Teil', andere);
    if (name !== t.name) setze(t.id, { name });
  };

  const neu = (wunsch: string) =>
    onAendern({
      ...daten,
      teile: [...daten.teile, { id: neueId(), name: freierName(wunsch, daten.teile.map((t) => t.name)), akkorde: '' }],
    });

  const loeschen = (t: Teil) =>
    onLoeschen(
      {
        ...daten,
        teile: daten.teile.filter((x) => x.id !== t.id),
        ablauf: daten.ablauf.filter((s) => s.teilId !== t.id),
      },
      `„${t.name}“ gelöscht`,
    );

  return (
    <div className="card teile">
      {daten.teile.map((t) => (
        <div key={t.id} className="teil">
          <input
            type="text"
            className="teilname"
            value={t.name}
            aria-label="Name des Teils"
            onChange={(e) => setze(t.id, { name: e.target.value })}
            onBlur={() => nameFertig(t)}
          />
          <TextFeld
            klasse="akkorde"
            wert={t.akkorde}
            onWert={(akkorde) => setze(t.id, { akkorde })}
            platzhalter="z. B. Am E G D"
            label={`Akkorde ${t.name}`}
          />
          <button className="icon" title={`${t.name} löschen`} onClick={() => loeschen(t)}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <div className="chips">
        {TEIL_NAMEN.map((n) => (
          <button key={n} onClick={() => neu(n)}>
            <Plus size={12} /> {n}
          </button>
        ))}
        <button onClick={() => neu('Teil')}>
          <Plus size={12} /> Anderer
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Ablauf

function verschieben<T>(liste: T[], von: number, nach: number): T[] {
  const neu = [...liste];
  const [x] = neu.splice(von, 1);
  neu.splice(nach > von ? nach - 1 : nach, 0, x);
  return neu;
}

export function Ablauf({ daten, onAendern, onLoeschen }: EditorProps & { onLoeschen: (d: SongDaten, text: string) => void }) {
  const liste = useRef<HTMLOListElement>(null);
  // „nach“ ist die Lücke, in die losgelassen wird: 0 = ganz oben, Länge = ganz unten
  const [zug, setZug] = useState<{ von: number; nach: number } | null>(null);
  const zugRef = useRef(zug);
  zugRef.current = zug;

  const { ablauf } = daten;
  const teil = (s: AblaufSchritt) => daten.teile.find((t) => t.id === s.teilId);

  const start = (e: ReactPointerEvent, von: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setZug({ von, nach: von });
  };
  const ziehen = (e: ReactPointerEvent) => {
    if (!zugRef.current || !liste.current) return;
    const zeilen = [...liste.current.children];
    const i = zeilen.findIndex((z) => {
      const r = z.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    const nach = i < 0 ? zeilen.length : i;
    if (nach !== zugRef.current.nach) setZug({ ...zugRef.current, nach });
  };
  const loslassen = () => {
    const z = zugRef.current;
    setZug(null);
    if (z && z.nach !== z.von && z.nach !== z.von + 1) onAendern({ ...daten, ablauf: verschieben(ablauf, z.von, z.nach) });
  };
  const taste = (e: KeyboardEvent, i: number) => {
    const nach = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 2 : -1;
    if (nach < 0 || nach > ablauf.length) return;
    e.preventDefault();
    onAendern({ ...daten, ablauf: verschieben(ablauf, i, nach) });
  };

  const linie = (i: number) => {
    if (!zug || zug.nach === zug.von || zug.nach === zug.von + 1) return '';
    if (zug.nach === i) return ' linie-oben';
    return zug.nach === ablauf.length && i === ablauf.length - 1 ? ' linie-unten' : '';
  };

  return (
    <div className="card ablauf">
      {ablauf.length > 0 && (
        <ol ref={liste}>
          {ablauf.map((s, i) => (
            <li key={s.id} className={`${zug?.von === i ? 'gezogen' : ''}${linie(i)}`}>
              <button
                className="icon griff"
                title="Ziehen zum Verschieben (oder Pfeiltasten)"
                onPointerDown={(e) => start(e, i)}
                onPointerMove={ziehen}
                onPointerUp={loslassen}
                onPointerCancel={() => setZug(null)}
                onKeyDown={(e) => taste(e, i)}
              >
                <GripVertical size={16} />
              </button>
              <span className="nr zahl">{i + 1}</span>
              <span className="was">
                <strong>{teil(s)?.name}</strong>
                <span className="hint">{teil(s)?.akkorde.replace(/\s*\n\s*/g, ' | ')}</span>
              </span>
              <input
                type="text"
                value={s.notiz}
                placeholder="Notiz, z. B. 2x"
                aria-label={`Notiz zu ${teil(s)?.name}`}
                onChange={(e) =>
                  onAendern({ ...daten, ablauf: ablauf.map((x) => (x.id === s.id ? { ...x, notiz: e.target.value } : x)) })
                }
              />
              <button
                className="icon"
                title="Aus dem Ablauf nehmen"
                onClick={() =>
                  onLoeschen({ ...daten, ablauf: ablauf.filter((x) => x.id !== s.id) }, `„${teil(s)?.name}“ aus dem Ablauf genommen`)
                }
              >
                <X size={15} />
              </button>
            </li>
          ))}
        </ol>
      )}
      {daten.teile.length ? (
        <div className="chips">
          {daten.teile.map((t) => (
            <button
              key={t.id}
              onClick={() => onAendern({ ...daten, ablauf: [...ablauf, { id: neueId(), teilId: t.id, notiz: '' }] })}
            >
              <Plus size={12} /> {t.name}
            </button>
          ))}
        </div>
      ) : (
        <span className="hint">Leg zuerst oben Teile an, dann baust du hier den Ablauf daraus.</span>
      )}
    </div>
  );
}
