import { ChevronLeft, ChevronRight, Eraser, Plus, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_BUND, SAITEN, ausschnitt, erkennen, griffText, leererGriff, midi, schieben, stufe, tonName } from '../akkord';
import type { Bund } from '../akkord';
import { anschlagen } from '../klang';
import { akkordNamen, neueId } from '../songdatei';
import type { Griff, SongDaten } from '../songdatei';
import type { EditorProps } from './SongEditor';

// Wie beim oolimo-Griffbrett liegt die hohe Saite oben
const VON_OBEN = [5, 4, 3, 2, 1, 0];
const BUENDE = Array.from({ length: MAX_BUND }, (_, i) => i + 1);
const PUNKTE = [3, 5, 7, 9, 12, 15];

export function Griffe({ daten, onAendern, onLoeschen }: EditorProps & { onLoeschen: (d: SongDaten, text: string) => void }) {
  const [offen, setOffen] = useState<Griff | null>(null);
  const vorhanden = new Set(daten.griffe.map((g) => g.name));
  const fehlend = akkordNamen(daten.teile).filter((n) => !vorhanden.has(n));

  return (
    <div className="card griffe">
      {daten.griffe.length > 0 && (
        <div className="griffliste">
          {daten.griffe.map((g) => (
            <button key={g.id} className="griffkarte" title={`${g.name} bearbeiten (${griffText(g.bund)})`} onClick={() => setOffen(g)}>
              <strong>{g.name}</strong>
              <Griffbild bund={g.bund} />
            </button>
          ))}
        </div>
      )}
      <div className="chips">
        <button onClick={() => setOffen({ id: neueId(), name: '', bund: leererGriff() })}>
          <Plus size={12} /> Neuer Griff
        </button>
        {fehlend.map((n) => (
          <button key={n} title={`Griffbild für ${n} anlegen`} onClick={() => setOffen({ id: neueId(), name: n, bund: leererGriff() })}>
            <Plus size={12} /> {n}
          </button>
        ))}
      </div>
      {offen && (
        <GriffEditor
          key={offen.id}
          start={offen}
          vorhanden={daten.griffe.some((g) => g.id === offen.id)}
          onZu={() => setOffen(null)}
          onFertig={(g) => {
            const da = daten.griffe.some((x) => x.id === g.id);
            onAendern({ ...daten, griffe: da ? daten.griffe.map((x) => (x.id === g.id ? g : x)) : [...daten.griffe, g] });
            setOffen(null);
          }}
          onLoeschen={() => {
            onLoeschen({ ...daten, griffe: daten.griffe.filter((x) => x.id !== offen.id) }, `Griff „${offen.name}“ gelöscht`);
            setOffen(null);
          }}
        />
      )}
    </div>
  );
}

/** Kleines Bild, gleiche Lage wie im Editor: hohe Saite oben, Sattel links. */
export function Griffbild({ bund }: { bund: Bund[] }) {
  const { von, anzahl } = ausschnitt(bund);
  const grundton = erkennen(bund)[0]?.grundton;
  const X = 18;
  const B = 20;
  const H = 12;
  const breite = X + anzahl * B + 4;
  const y = (reihe: number) => 8 + reihe * H;
  return (
    <svg className="griffbild" viewBox={`0 0 ${breite} 84`} width={breite} height={84} role="img" aria-label={`Griff ${griffText(bund)}`}>
      {VON_OBEN.map((s, r) => (
        <line key={s} x1={X} x2={X + anzahl * B} y1={y(r)} y2={y(r)} className="linie" strokeWidth={1 + (5 - s) * 0.16} />
      ))}
      {Array.from({ length: anzahl + 1 }, (_, i) => (
        <line key={i} x1={X + i * B} x2={X + i * B} y1={y(0)} y2={y(5)} className="linie" strokeWidth={i === 0 && von === 1 ? 3 : 1} />
      ))}
      {VON_OBEN.map((s, r) => {
        const b = bund[s];
        if (b === null)
          return (
            <text key={s} x={7} y={y(r) + 3.5} className="stumm">
              ×
            </text>
          );
        const klasse = midi(s, b) % 12 === grundton ? 'ton grundton' : 'ton';
        return b === 0 ? (
          <circle key={s} cx={7} cy={y(r)} r={3.2} className={`${klasse} leer-saite`} />
        ) : (
          <circle key={s} cx={X + (b - von + 0.5) * B} cy={y(r)} r={5} className={klasse} />
        );
      })}
      <text x={X + B / 2} y={82} className="bundzahl">
        {von}
      </text>
    </svg>
  );
}

function GriffEditor({ start, vorhanden, onZu, onFertig, onLoeschen }: {
  start: Griff;
  vorhanden: boolean;
  onZu: () => void;
  onFertig: (g: Griff) => void;
  onLoeschen: () => void;
}) {
  const [bund, setBund] = useState(start.bund);
  // Selbst getippte Namen bleiben, ein erkannter Name folgt dem Griff (F zwei Bünde höher ist G)
  const [eingabe, setEingabe] = useState(() => ({
    name: start.name,
    getippt: !erkennen(start.bund).some((e) => e.name === start.name),
  }));
  const [intervalle, setIntervalle] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const brett = useRef<HTMLDivElement>(null);

  const erkannt = useMemo(() => erkennen(bund), [bund]);
  const name = eingabe.getippt || erkannt.some((e) => e.name === eingabe.name) ? eingabe.name : ''; // leer = Vorschlag
  // Stufen beziehen sich auf den gewählten Namen, sonst auf den naheliegendsten
  const bezug = erkannt.find((e) => e.name === name) ?? erkannt[0];
  const vorschlag = erkannt[0]?.name ?? '';
  const leer = bund.every((b) => b === null);

  useEffect(() => {
    // Fokus auf das Fenster statt ins Namensfeld, sonst klappt auf dem Handy sofort die Tastatur auf
    dialog.current?.showModal();
    dialog.current?.focus();
    // Auf dem Handy passt nicht alles hin: gleich zur richtigen Lage rollen
    const gegriffen = start.bund.filter((b): b is number => !!b);
    const ziel = brett.current?.querySelector<HTMLElement>(`[data-bund="${Math.min(...gegriffen)}"]`);
    if (brett.current && ziel) brett.current.scrollLeft = ziel.offsetLeft - 90;
  }, [start]);

  const setze = (s: number, b: Bund) => setBund((alt) => alt.map((x, i) => (i === s ? b : x)));
  const beschriftung = (s: number, b: number) => (intervalle ? stufe(midi(s, b), bezug) : tonName(midi(s, b))) || tonName(midi(s, b));
  const klasse = (s: number, b: number) => (bezug && midi(s, b) % 12 === bezug.grundton ? 'ton grundton' : 'ton');
  const runter = schieben(bund, -1);
  const hoch = schieben(bund, 1);

  return (
    <dialog ref={dialog} tabIndex={-1} className="griffeditor" aria-label="Griffbild" onClose={onZu}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!leer) onFertig({ ...start, name: name.trim() || vorschlag || 'Griff', bund });
        }}
      >
        <div className="kopfzeile">
          <input
            type="text"
            value={name}
            placeholder={vorschlag || 'Akkordname'}
            aria-label="Akkordname"
            autoComplete="off"
            onChange={(e) => setEingabe({ name: e.target.value, getippt: true })}
          />
          <button type="button" onClick={() => anschlagen(bund)} disabled={leer}>
            <Volume2 size={16} /> Anhören
          </button>
        </div>

        <div className="erkannt" aria-live="polite">
          {leer ? (
            <span className="hint">Tipp die Töne an. Links stellst du leere Saiten (○) und stumme (×) ein.</span>
          ) : erkannt.length ? (
            <div className="chips">
              {erkannt.slice(0, 5).map((e, i) => (
                <button
                  key={e.name}
                  type="button"
                  className={(name ? name === e.name : i === 0) ? 'aktiv' : ''}
                  onClick={() => setEingabe({ name: e.name, getippt: false })}
                >
                  {e.name}
                </button>
              ))}
            </div>
          ) : (
            <span className="hint">
              {new Set(bund.flatMap((b, s) => (b === null ? [] : [midi(s, b) % 12]))).size < 2
                ? 'Noch ein Ton, dann erkenne ich den Akkord.'
                : 'Kein gängiger Akkord. Gib ihm oben einfach einen eigenen Namen.'}
            </span>
          )}
        </div>

        <div className="brett" ref={brett}>
          {VON_OBEN.map((s) => (
            <div key={s} className={`saite s${s}`}>
              <button
                type="button"
                className={`sattel${bund[s] === 0 ? ` ${klasse(s, 0)}` : ''}`}
                aria-label={`${SAITEN[s]}-Saite ${bund[s] === null ? 'stumm' : bund[s] === 0 ? 'leer' : 'gegriffen'}, umschalten`}
                onClick={() => setze(s, bund[s] === 0 ? null : 0)}
              >
                <span>{bund[s] === null ? '×' : bund[s] === 0 ? beschriftung(s, 0) : SAITEN[s]}</span>
              </button>
              {BUENDE.map((b) => (
                <button
                  key={b}
                  type="button"
                  data-bund={b}
                  className={`feld${bund[s] === b ? ` ${klasse(s, b)}` : ''}`}
                  aria-label={`${SAITEN[s]}-Saite, ${b}. Bund: ${tonName(midi(s, b))}`}
                  aria-pressed={bund[s] === b}
                  onClick={() => setze(s, bund[s] === b ? null : b)}
                >
                  {bund[s] === b && <span>{beschriftung(s, b)}</span>}
                </button>
              ))}
            </div>
          ))}
          <div className="saite nummern" aria-hidden="true">
            <span className="sattel" />
            {BUENDE.map((b) => (
              <span key={b} className={PUNKTE.includes(b) ? 'markiert' : ''}>
                {b}
              </span>
            ))}
          </div>
        </div>

        <div className="chips">
          <button type="button" className={intervalle ? '' : 'aktiv'} onClick={() => setIntervalle(false)}>
            Töne
          </button>
          <button type="button" className={intervalle ? 'aktiv' : ''} onClick={() => setIntervalle(true)}>
            Intervalle
          </button>
          <span className="platz" />
          <button type="button" disabled={!runter} onClick={() => runter && setBund(runter)} title="Ganzen Griff einen Bund tiefer">
            <ChevronLeft size={14} /> Bund
          </button>
          <button type="button" disabled={!hoch} onClick={() => hoch && setBund(hoch)} title="Ganzen Griff einen Bund höher">
            Bund <ChevronRight size={14} />
          </button>
          <button type="button" disabled={leer} onClick={() => setBund(leererGriff())}>
            <Eraser size={13} /> Leeren
          </button>
        </div>

        <div className="aktionen">
          {vorhanden && (
            <button type="button" onClick={onLoeschen}>
              <Trash2 size={15} /> Löschen
            </button>
          )}
          <span className="platz" />
          <button type="button" onClick={() => dialog.current?.close()}>
            Abbrechen
          </button>
          <button type="submit" className="primary" disabled={leer}>
            In den Song
          </button>
        </div>
      </form>
    </dialog>
  );
}
