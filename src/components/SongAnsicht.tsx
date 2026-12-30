import { ArrowLeft, ExternalLink, FileText, Loader2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AnmeldungNoetig, alsBlob, alsText } from '../google/drive';
import { Song, SongDatei, SongInhalt, datumDeutsch, songInhaltLaden } from '../songs';
import { Laden } from './Laden';

interface Props {
  song: Song;
  onZurueck: () => void;
  onFehler: (e: unknown) => void;
}

export function SongAnsicht({ song, onZurueck, onFehler }: Props) {
  const [daten, setDaten] = useState<SongInhalt | null>(null);

  useEffect(() => {
    let aktiv = true;
    songInhaltLaden(song)
      .then((d) => aktiv && setDaten(d))
      .catch(onFehler);
    return () => {
      aktiv = false;
    };
  }, [song, onFehler]);

  const texte = daten?.dateien.filter((d) => d.art === 'text') ?? [];
  const audios = daten?.dateien.filter((d) => d.art === 'audio' || d.art === 'video') ?? [];
  const bilder = daten?.dateien.filter((d) => d.art === 'bild') ?? [];
  const sonstige = daten?.dateien.filter((d) => d.art === 'sonstiges') ?? [];

  return (
    <div className="spalte">
      <div className="songkopf">
        <button className="icon zurueck" onClick={onZurueck} title="Zur Liste">
          <ArrowLeft size={18} />
        </button>
        <h1>{song.name}</h1>
      </div>

      {!daten ? (
        <Laden text="Lade Texte und Aufnahmen …" />
      ) : daten.dateien.length === 0 ? (
        <div className="card hint">In diesem Song-Ordner liegt noch nichts.</div>
      ) : (
        <>
          {audios.length > 0 && (
            <section>
              <h2 className="sec-title">Aufnahmen ({audios.length})</h2>
              <div className="card">
                {audios.map((d) => (
                  <AudioZeile key={d.id} datei={d} onFehler={onFehler} />
                ))}
              </div>
            </section>
          )}

          {texte.length > 0 && (
            <section>
              <h2 className="sec-title">Texte ({texte.length})</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {texte.map((d) => (
                  <TextKarte key={d.id} datei={d} onFehler={onFehler} />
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
    </div>
  );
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
          {[datumDeutsch(datei.datum), groesse(datei.size)].filter(Boolean).join(' · ')}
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

function TextKarte({ datei, onFehler }: { datei: SongDatei; onFehler: (e: unknown) => void }) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let aktiv = true;
    alsText(datei)
      .then((t) => aktiv && setText(t))
      .catch((e) => {
        const m = meldung(e, onFehler);
        if (aktiv) setText(`(Konnte nicht geladen werden: ${m})`);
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
        <DriveLink datei={datei} />
      </div>
      {text === null ? <Laden text="Lade Text …" /> : text.trim() ? <pre>{text.trim()}</pre> : <p className="hint">(leer)</p>}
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
