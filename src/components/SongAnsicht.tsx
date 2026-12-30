import { ArrowLeft, Check, CloudOff, ExternalLink, FileInput, FileText, Loader2, Mic, Pause, Play, Undo2 } from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { AnmeldungNoetig, alsBlob, alsText } from '../google/drive';
import { dauerText } from '../aufnahmen';
import { uebernehmen } from '../songdatei';
import type { SongDaten } from '../songdatei';
import { Song, SongDatei, SongInhalt, datumDeutsch, driveSpeicher, songInhaltLaden } from '../songs';
import { SongSpeicher } from '../songspeicher';
import { trefferstelle } from '../suche';
import { Griffe } from './Griffe';
import { Laden } from './Laden';
import { Ablauf, Merkmale, Teile, TextFeld } from './SongEditor';

interface Props {
  song: Song;
  onZurueck: () => void;
  onFehler: (e: unknown) => void;
  alleTags: string[];
  /** Aus der Suche geöffnet: diese Stelle zeigen */
  fund: { dateiId: string; frage: string } | null;
  /** Gerade in der App aufgenommen, steht vielleicht noch nicht in der geladenen Liste */
  frisch: SongDatei[];
  /** Fehlt, solange schon eine Aufnahme läuft */
  onAufnehmen?: () => void;
  onGespeichert: (id: string, d: SongDaten) => void;
}

function useSpeicher(song: Song, onFehler: Props['onFehler'], onGespeichert: Props['onGespeichert']) {
  const [speicher, setSpeicher] = useState<SongSpeicher | null>(null);
  const [, neuZeichnen] = useReducer((n: number) => n + 1, 0);
  const { id, name } = song;

  useEffect(() => {
    const s = new SongSpeicher({ id, name }, driveSpeicher, {
      geaendert: neuZeichnen,
      gespeichert: (d) => onGespeichert(id, d),
      // Alles andere (z. B. kein Netz) zeigt die Speicheranzeige, der Entwurf bleibt auf dem Gerät
      fehler: (e) => e instanceof AnmeldungNoetig && onFehler(e),
    });
    setSpeicher(s);
    void s.laden();
    const verdeckt = () => document.visibilityState === 'hidden' && void s.sichern();
    const online = () => void s.sichern();
    document.addEventListener('visibilitychange', verdeckt);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', verdeckt);
      window.removeEventListener('online', online);
      void s.schliessen();
    };
  }, [id, name, onFehler, onGespeichert]);
  return speicher;
}

const AUFNAHMEN_KURZ = 4;

export function SongAnsicht({ song, onZurueck, onFehler, alleTags, onGespeichert, frisch, onAufnehmen, fund }: Props) {
  const [daten, setDaten] = useState<SongInhalt | null>(null);
  const [alleAufnahmen, setAlleAufnahmen] = useState(false);
  const [toast, setToast] = useState<{ text: string; vorher?: SongDaten } | null>(null);
  const speicher = useSpeicher(song, onFehler, onGespeichert);
  const bereit = speicher && speicher.zustand !== 'laedt';

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const aendern = (d: SongDaten) => {
    setToast(null); // sonst würde „Rückgängig“ auch die neue Änderung zurückdrehen
    speicher?.aendern(d);
  };
  const mitRueckweg = (d: SongDaten, text: string) => {
    if (!speicher) return;
    const vorher = speicher.daten;
    speicher.aendern(d);
    setToast({ text, vorher });
  };
  const textUebernehmen = (roh: string) => {
    if (!speicher) return;
    const { daten: neu, neueTeile } = uebernehmen(speicher.daten, roh);
    const textNeu = neu.text !== speicher.daten.text;
    if (!textNeu && !neueTeile) {
      setToast({ text: 'Steht schon alles im Song.' });
      return;
    }
    const teile = neueTeile === 1 ? '1 Akkordteil' : `${neueTeile} Akkordteile`;
    mitRueckweg(neu, `Übernommen: ${[textNeu && 'Text', neueTeile && teile].filter(Boolean).join(' und ')}`);
  };

  useEffect(() => {
    let aktiv = true;
    songInhaltLaden(song)
      .then((d) => aktiv && setDaten(d))
      .catch(onFehler);
    return () => {
      aktiv = false;
    };
  }, [song.id, onFehler]);

  const texte = daten?.dateien.filter((d) => d.art === 'text') ?? [];
  const geladen = daten?.dateien.filter((d) => d.art === 'audio' || d.art === 'video') ?? [];
  const audios = [...frisch.filter((f) => !geladen.some((d) => d.id === f.id)), ...geladen];
  const bilder = daten?.dateien.filter((d) => d.art === 'bild') ?? [];
  const sonstige = daten?.dateien.filter((d) => d.art === 'sonstiges') ?? [];

  return (
    <div className="spalte">
      <div className="songkopf">
        <button className="icon zurueck" onClick={onZurueck} title="Zur Liste">
          <ArrowLeft size={18} />
        </button>
        <h1>{song.name}</h1>
        {speicher && <Speicheranzeige speicher={speicher} />}
      </div>

      {speicher?.zustand === 'konflikt' && (
        <div className="msg konflikt">
          <span>
            <strong>Dieser Song wurde inzwischen auf einem anderen Gerät geändert.</strong> Welche Fassung soll gelten?
          </span>
          <div className="chips">
            <button onClick={() => void speicher.konfliktLoesen('meine')}>Meine hier behalten</button>
            <button onClick={() => void speicher.konfliktLoesen('andere')}>Die andere laden, meine verwerfen</button>
          </div>
        </div>
      )}

      {speicher && !bereit && speicher.problem ? (
        <div className="msg konflikt">
          <span>Status, Text und Akkorde konnten nicht geladen werden: {speicher.problem}</span>
          <div className="chips">
            <button onClick={() => void speicher.laden()}>Nochmal versuchen</button>
          </div>
        </div>
      ) : bereit ? (
        <Merkmale daten={speicher.daten} onAendern={aendern} alleTags={alleTags} />
      ) : (
        <Laden text="Lade Song …" />
      )}

      <section>
        <div className="sec-kopf">
          <h2 className="sec-title">Aufnahmen{daten && audios.length > 0 && ` (${audios.length})`}</h2>
          {onAufnehmen && (
            <button onClick={onAufnehmen}>
              <Mic size={14} /> Aufnehmen
            </button>
          )}
        </div>
        {!daten ? (
          <Laden text="Lade Aufnahmen und alte Texte …" />
        ) : (
          audios.length > 0 && (
            <div className="card">
              {(alleAufnahmen ? audios : audios.slice(0, AUFNAHMEN_KURZ)).map((d) => (
                <AudioZeile key={d.id} datei={d} onFehler={onFehler} />
              ))}
              {!alleAufnahmen && audios.length > AUFNAHMEN_KURZ && (
                <button className="mehr" onClick={() => setAlleAufnahmen(true)}>
                  Alle {audios.length} zeigen
                </button>
              )}
            </div>
          )
        )}
      </section>

      {bereit && (
        <>
          <section>
            <h2 className="sec-title">Songtext</h2>
            <TextFeld
              klasse="songtext"
              wert={speicher.daten.text}
              onWert={(text) => aendern({ ...speicher.daten, text })}
              platzhalter={texte.length ? 'Losschreiben oder unten einen alten Text übernehmen …' : 'Losschreiben …'}
              label="Songtext"
            />
          </section>
          <section>
            <h2 className="sec-title">Teile und Akkorde</h2>
            <Teile daten={speicher.daten} onAendern={aendern} onLoeschen={mitRueckweg} />
          </section>
          <section>
            <h2 className="sec-title">Griffbilder</h2>
            <Griffe daten={speicher.daten} onAendern={aendern} onLoeschen={mitRueckweg} />
          </section>
          <section>
            <h2 className="sec-title">Ablauf</h2>
            <Ablauf daten={speicher.daten} onAendern={aendern} onLoeschen={mitRueckweg} />
          </section>
        </>
      )}

      {daten && (
        <>
          {texte.length > 0 && (
            <section>
              <h2 className="sec-title">Alte Texte ({texte.length})</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {texte.map((d) => (
                  <TextKarte key={d.id} datei={d} onFehler={onFehler} frage={fund?.dateiId === d.id ? fund.frage : undefined} onUebernehmen={bereit ? textUebernehmen : undefined} />
                ))}
              </div>
            </section>
          )}

          {bilder.length > 0 && (
            <section>
              <h2 className="sec-title">Bilder ({bilder.length})</h2>
              <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {bilder.map((d) => (
                  <Bild key={d.id} datei={d} onFehler={onFehler} />
                ))}
              </div>
            </section>
          )}

          {sonstige.length > 0 && (
            <section>
              <h2 className="sec-title">Sonstiges</h2>
              <div className="card">
                {sonstige.map((d) => (
                  <div key={d.id} className="aufnahme">
                    <FileText size={16} color="var(--text-3)" />
                    <span className="name">{d.name}</span>
                    <DriveLink datei={d} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.vorher && (
            <button
              onClick={() => {
                speicher?.aendern(toast.vorher!);
                setToast(null);
              }}
            >
              <Undo2 size={14} /> Rückgängig
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Speicheranzeige({ speicher }: { speicher: SongSpeicher }) {
  switch (speicher.zustand) {
    case 'gespeichert':
      return (
        <span className="hint speicher" title="In Drive gespeichert">
          <Check size={14} /> Gespeichert
        </span>
      );
    case 'offen':
    case 'speichert':
      return (
        <span className="hint speicher">
          <Loader2 size={14} className="dreht" /> Speichert …
        </span>
      );
    case 'fehler':
      return (
        <button className="speicher" title={`${speicher.problem} – Änderungen sind auf diesem Gerät gesichert.`} onClick={() => void speicher.sichern()}>
          <CloudOff size={14} /> Nur auf dem Gerät – nochmal
        </button>
      );
    default:
      return null;
  }
}

export function DriveLink({ datei }: { datei: SongDatei }) {
  if (!datei.webViewLink) return null;
  return (
    <a className="icon-link" href={datei.webViewLink} target="_blank" rel="noreferrer" title="In Drive öffnen">
      <ExternalLink size={15} />
    </a>
  );
}

/** Abgelaufene Anmeldung geht nach oben, alles andere wird an Ort und Stelle angezeigt. */
export function meldung(e: unknown, onFehler: (e: unknown) => void): string {
  if (e instanceof AnmeldungNoetig) onFehler(e);
  return e instanceof Error ? e.message : String(e);
}

export function groesse(bytes?: string): string {
  const b = Number(bytes || 0);
  if (!b) return '';
  return b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;
}

function AudioZeile({ datei, onFehler }: { datei: SongDatei; onFehler: (e: unknown) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [spielt, setSpielt] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const umschalten = async () => {
    if (url && audio.current) {
      if (audio.current.paused) void audio.current.play();
      else audio.current.pause();
      return;
    }
    setLaedt(true);
    try {
      const blob = await alsBlob(datei);
      setUrl(URL.createObjectURL(blob));
      setProblem(null);
    } catch (e) {
      setProblem(meldung(e, onFehler));
    } finally {
      setLaedt(false);
    }
  };

  return (
    <div className="aufnahme">
      <button className={`icon${spielt ? ' spielt' : ''}`} onClick={umschalten} title={spielt ? 'Pause' : 'Abspielen'} disabled={laedt}>
        {laedt ? <Loader2 size={16} className="dreht" /> : spielt ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div style={{ minWidth: 0 }}>
        <div className="name">{datei.titel}</div>
        <div className="meta zahl">
          {[datumDeutsch(datei.datum), datei.appProperties?.dauer && dauerText(Number(datei.appProperties.dauer)), groesse(datei.size)].filter(Boolean).join(' · ')}
        </div>
        {problem && <div className="meta" style={{ color: 'var(--accent-text)' }}>{problem}</div>}
      </div>
      <DriveLink datei={datei} />
      {url && (
        <audio
          ref={audio}
          src={url}
          controls
          autoPlay
          onPlay={() => setSpielt(true)}
          onPause={() => setSpielt(false)}
          onEnded={() => setSpielt(false)}
        />
      )}
    </div>
  );
}

/** Text mit hervorgehobener Suchstelle, die gleich ins Bild rollt */
export function Markiert({ text, frage }: { text: string; frage?: string }) {
  const marke = useRef<HTMLElement>(null);
  const stelle = frage ? trefferstelle(text, frage) : null;
  useEffect(() => {
    // In Klammern: Neuere Browser geben hier ein Promise zurück, das React nicht verträgt
    marke.current?.scrollIntoView({ block: 'center' });
  }, [text, frage]);
  if (!stelle) return <pre>{text}</pre>;
  return (
    <pre>
      {text.slice(0, stelle.von)}
      <mark ref={marke}>{text.slice(stelle.von, stelle.bis)}</mark>
      {text.slice(stelle.bis)}
    </pre>
  );
}

function TextKarte({ datei, onFehler, onUebernehmen, frage }: {
  datei: SongDatei;
  onFehler: (e: unknown) => void;
  onUebernehmen?: (text: string) => void;
  frage?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let aktiv = true;
    alsText(datei)
      .then((t) => aktiv && setText(t.normalize('NFC')))
      .catch((e) => {
        const m = meldung(e, onFehler);
        if (aktiv) setProblem(m);
      });
    return () => {
      aktiv = false;
    };
  }, [datei, onFehler]);

  return (
    <div className="card textkarte">
      <div className="kopfzeile">
        <FileText size={15} color="var(--text-3)" />
        <span className="name">{datei.titel}</span>
        <span className="hint zahl">{datumDeutsch(datei.datum)}</span>
        {onUebernehmen && text?.trim() && (
          <button onClick={() => onUebernehmen(text)} title="Text und Akkorde in den Song übernehmen, das Original bleibt">
            <FileInput size={14} /> Übernehmen
          </button>
        )}
        <DriveLink datei={datei} />
      </div>
      {problem ? <p className="hint">Konnte nicht geladen werden: {problem}</p> : text === null ? <Laden text="Lade Text …" /> : text.trim() ? <Markiert text={text.trim()} frage={frage} /> : <p className="hint">(leer)</p>}
    </div>
  );
}

function Bild({ datei, onFehler }: { datei: SongDatei; onFehler: (e: unknown) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    alsBlob(datei)
      .then((b) => {
        u = URL.createObjectURL(b);
        setUrl(u);
      })
      .catch((e) => meldung(e, onFehler));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [datei, onFehler]);
  return url ? (
    <a href={datei.webViewLink} target="_blank" rel="noreferrer" title={datei.titel}>
      <img src={url} alt={datei.titel} style={{ height: 120, borderRadius: 7, display: 'block' }} />
    </a>
  ) : (
    <Laden text={datei.titel} />
  );
}
