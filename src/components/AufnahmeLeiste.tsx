import { Check, CloudOff, Loader2, Pencil, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Aufnahme, Aufnahmen, dauerText, standardName } from '../aufnahmen';
import type { DriveDatei } from '../google/drive';
import type { Rekorder } from '../rekorder';
import type { Song } from '../songs';

interface Props {
  aufnahmen: Aufnahmen<DriveDatei>;
  rekorder: Rekorder | null;
  songs: Song[] | null;
  meldung: { text: string; fehler?: boolean } | null;
}

/** Unten angeheftet, damit man beim Aufnehmen weiter im Song lesen und schreiben kann. */
export function AufnahmeLeiste({ aufnahmen, rekorder, songs, meldung }: Props) {
  const laufend = rekorder && aufnahmen.liste.find((a) => a.id === rekorder.id);
  const offen = aufnahmen.liste.filter((a) => a.status === 'offen');
  const bereit = aufnahmen.liste.filter((a) => a.status === 'bereit');
  if (!laufend && !offen.length && !bereit.length && !meldung) return null;

  return (
    <div className="leiste">
      {meldung && (
        <div className={meldung.fehler ? 'msg' : 'leiste-zeile'} role="status">
          {!meldung.fehler && <Check size={15} />} {meldung.text}
        </div>
      )}
      {aufnahmen.warnung && aufnahmen.liste.length > 0 && <div className="msg">{aufnahmen.warnung}</div>}
      {laufend && <Laufend a={laufend} rekorder={rekorder} />}
      {offen.map((a) => (
        <Ablegen key={a.id} a={a} aufnahmen={aufnahmen} songs={songs} />
      ))}
      {bereit.map((a) => {
        const problem = aufnahmen.probleme[a.id];
        return (
          <div key={a.id} className="leiste-zeile">
            {problem ? <CloudOff size={15} /> : <Loader2 size={15} className="dreht" />}
            <span className="name" title={problem}>
              „{a.name || standardName(a)}“ {problem ? `wartet auf dem Gerät: ${problem}` : 'wird hochgeladen …'}
            </span>
            {problem && (
              <>
                <button onClick={() => void aufnahmen.hochladen()}>Nochmal</button>
                <button
                  className="icon"
                  title="Name oder Ziel ändern"
                  onClick={() => void aufnahmen.aendern(a.id, { status: 'offen', driveId: undefined })}
                >
                  <Pencil size={15} />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Laufend({ a, rekorder }: { a: Aufnahme; rekorder: Rekorder }) {
  const zeit = useRef<HTMLSpanElement>(null);
  const balken = useRef<HTMLSpanElement>(null);
  const [weg, setWeg] = useState(false);

  // Direkt ins DOM statt über React: 60 Mal pro Sekunde neu zeichnen wäre auf dem Handy Verschwendung
  useEffect(() => {
    let bild = 0;
    let anzeige = 0;
    const zeichnen = () => {
      const p = rekorder.pegel();
      anzeige = Math.max(p, anzeige * 0.92);
      if (zeit.current) zeit.current.textContent = dauerText(Math.floor(rekorder.sekunden()));
      if (balken.current) {
        balken.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(anzeige))})`;
        balken.current.classList.toggle('zu-laut', anzeige > 0.97);
      }
      setWeg(rekorder.unterbrochen());
      bild = requestAnimationFrame(zeichnen);
    };
    zeichnen();
    return () => cancelAnimationFrame(bild);
  }, [rekorder]);

  return (
    <div className="leiste-zeile laufend">
      <span className="aufnahmepunkt" />
      <span className="zahl zeit" ref={zeit}>
        0:00
      </span>
      <span className="mitte">
        <span className="name">{weg ? 'Mikrofon ist gerade unterbrochen' : (a.song?.name ?? 'Neue Idee')}</span>
        <span className="pegel" title="Lautstärke">
          <span ref={balken} />
        </span>
      </span>
      <button className="primary gross" onClick={rekorder.stoppen}>
        <Square size={14} fill="currentColor" /> Stopp
      </button>
    </div>
  );
}

function Ablegen({ a, aufnahmen, songs }: { a: Aufnahme; aufnahmen: Aufnahmen<DriveDatei>; songs: Song[] | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [sicher, setSicher] = useState(false);

  useEffect(() => {
    let u: string | null = null;
    let aktiv = true;
    void aufnahmen.blob(a).then((b) => {
      if (!aktiv) return;
      u = URL.createObjectURL(b);
      setUrl(u);
    });
    return () => {
      aktiv = false;
      if (u) URL.revokeObjectURL(u);
    };
    // Nur a.id: Name und Ziel ändern nichts am Ton
  }, [a.id, aufnahmen]);

  useEffect(() => {
    if (!sicher) return;
    const t = setTimeout(() => setSicher(false), 4000);
    return () => clearTimeout(t);
  }, [sicher]);

  const ziele = songs ?? [];
  return (
    <form
      className="ablegen"
      onSubmit={(e) => {
        e.preventDefault();
        void aufnahmen.ablegen(a.id);
      }}
    >
      <div className="leiste-zeile">
        <strong className="zahl">Aufnahme {dauerText(a.dauer)}</strong>
        {url && <audio src={url} controls />}
      </div>
      <div className="felder">
        <input
          type="text"
          value={a.name}
          placeholder={standardName(a)}
          aria-label="Name der Aufnahme"
          enterKeyHint="done"
          onChange={(e) => void aufnahmen.aendern(a.id, { name: e.target.value })}
        />
        <select
          value={a.song?.id ?? ''}
          aria-label="Wohin damit?"
          onChange={(e) => {
            const s = ziele.find((x) => x.id === e.target.value);
            void aufnahmen.aendern(a.id, { song: s && { id: s.id, name: s.name } });
          }}
        >
          <option value="">Eingangskorb</option>
          {a.song && !ziele.some((s) => s.id === a.song!.id) && <option value={a.song.id}>{a.song.name}</option>}
          {ziele.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button type="submit" className="primary">
          <Check size={15} /> Speichern
        </button>
        <button type="button" onClick={() => (sicher ? void aufnahmen.verwerfen(a.id) : setSicher(true))}>
          <Trash2 size={15} /> {sicher ? 'Wirklich löschen?' : 'Verwerfen'}
        </button>
      </div>
    </form>
  );
}
