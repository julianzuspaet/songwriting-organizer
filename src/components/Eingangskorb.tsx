import {
  ArrowLeft,
  Check,
  FileText,
  Image as BildIcon,
  Lightbulb,
  Mic,
  Plus,
  SkipForward,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  EINSCHAETZUNG_TEXT,
  EingangDatei,
  Entscheidung,
  Quelle,
  ablegen,
  songAnlegen,
  zuruecknehmen,
} from '../eingang';
import { AnmeldungNoetig, alsBlob, alsText } from '../google/drive';
import { Song, datumDeutsch, normal } from '../songs';
import { suchen } from '../suche';
import type { Textindex } from '../textindex';
import { Laden } from './Laden';
import { DriveLink, Markiert, groesse, meldung } from './SongAnsicht';
import { Ladehinweis, Textstelle } from './SongListe';

type Filter = 'alle' | Quelle;
const FILTER_TEXT: Record<Filter, string> = {
  alle: 'Alle',
  app: 'Aufnahmen',
  memo: 'Sprachmemos',
  notiz: 'Notizen',
  alt: 'Altbestand',
};

interface Props {
  songs: Song[] | null;
  index: Textindex;
  dateien: EingangDatei[] | null;
  setDateien: (f: (alt: EingangDatei[] | null) => EingangDatei[] | null) => void;
  onNeuerSong: (s: Song) => void;
  onFehler: (e: unknown) => void;
}

interface Hinweis {
  text: string;
  id?: string; // Rückgängig für diese Datei möglich
  fehler?: boolean;
}

function entscheidungText(d: EingangDatei): string {
  if (d.entscheidung === 'song') return `→ ${d.ziel ?? 'Song'}`;
  if (d.entscheidung === 'idee') return '→ Ideen';
  if (d.entscheidung === 'aus') return 'aussortiert';
  return '';
}

function vorsortiert(d: EingangDatei): boolean {
  return !!d.kat?.x && !d.kopieId && !d.appProperties?.eingang;
}

export function Eingangskorb({ songs, index, dateien, setDateien, onNeuerSong, onFehler }: Props) {
  const [filter, setFilter] = useState<Filter>('alle');
  const [erledigt, setErledigt] = useState(false);
  const [suche, setSuche] = useState('');
  const [gewaehltId, setGewaehltId] = useState<string | null>(null);
  const [hinweis, setHinweis] = useState<Hinweis | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  const zaehler = useMemo(() => {
    const z: Record<Filter, number> = { alle: 0, app: 0, memo: 0, notiz: 0, alt: 0 };
    for (const d of dateien ?? [])
      if (!!d.entscheidung === erledigt) {
        z.alle++;
        z[d.quelle]++;
      }
    return z;
  }, [dateien, erledigt]);

  const frage = useDeferredValue(suche);
  const stand = index.stand();
  const imText = useMemo(
    () => new Map(suchen(index.eingang.values(), frage).map((f) => [f.dokument.id, f])),
    // „stand“ ändert sich, wenn neue Texte im Index sind
    [index, stand, frage],
  );

  const sichtbar = useMemo(() => {
    const s = normal(suche.trim());
    return (dateien ?? []).filter(
      (d) =>
        !!d.entscheidung === erledigt &&
        (filter === 'alle' || d.quelle === filter) &&
        (!s || normal(`${d.titel} ${d.kat?.p ?? ''} ${d.ziel ?? ''}`).includes(s) || imText.has(d.id)),
    );
  }, [dateien, erledigt, filter, suche, imText]);

  // Am PC ist immer eine Karte offen; auf dem Handy erst nach Antippen (CSS blendet die Liste aus)
  const gewaehlt = sichtbar.find((d) => d.id === gewaehltId) ?? sichtbar[0] ?? null;

  const weiter = useCallback(
    (nachId: string) => {
      const i = sichtbar.findIndex((d) => d.id === nachId);
      const naechste = sichtbar[i + 1] ?? sichtbar[i - 1] ?? null;
      setGewaehltId(naechste && naechste.id !== nachId ? naechste.id : null);
    },
    [sichtbar],
  );

  useEffect(() => {
    if (!hinweis || hinweis.fehler) return;
    const t = setTimeout(() => setHinweis(null), 6000);
    return () => clearTimeout(t);
  }, [hinweis]);

  const entscheiden = useCallback(
    async (d: EingangDatei, art: Entscheidung, song?: Song, neuerSong?: string) => {
      setLaeuft(true);
      try {
        let ziel = song;
        if (neuerSong) {
          ziel = await songAnlegen(neuerSong);
          onNeuerSong(ziel);
        }
        const erg = await ablegen(d, art, ziel);
        setDateien((alt) => alt && alt.map((x) => (x.id === d.id ? { ...x, ...erg, appProperties: { eingang: art } } : x)));
        setHinweis({
          text:
            art === 'song' ? `In „${erg.ziel}“ abgelegt.` : art === 'idee' ? 'Bei den Ideen abgelegt.' : 'Aussortiert.',
          id: d.id,
        });
        weiter(d.id);
      } catch (e) {
        if (e instanceof AnmeldungNoetig) onFehler(e);
        setHinweis({ text: e instanceof Error ? e.message : String(e), fehler: true });
      } finally {
        setLaeuft(false);
      }
    },
    [onNeuerSong, onFehler, setDateien, weiter],
  );

  const rueckgaengig = useCallback(
    async (id: string) => {
      const d = dateien?.find((x) => x.id === id);
      if (!d) return;
      setLaeuft(true);
      try {
        await zuruecknehmen(d);
        setDateien(
          (alt) =>
            alt &&
            alt.map((x) =>
              x.id === id
                ? { ...x, entscheidung: undefined, ziel: undefined, kopieId: undefined, appProperties: {} }
                : x,
            ),
        );
        setHinweis({ text: 'Rückgängig gemacht.' });
        setErledigt(false);
        setGewaehltId(id);
      } catch (e) {
        if (e instanceof AnmeldungNoetig) onFehler(e);
        setHinweis({ text: e instanceof Error ? e.message : String(e), fehler: true });
      } finally {
        setLaeuft(false);
      }
    },
    [dateien, onFehler, setDateien],
  );

  // Tastenkürzel am PC (nicht beim Tippen)
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement;
      if (!gewaehlt || laeuft || erledigt || e.ctrlKey || e.metaKey || e.altKey) return;
      if (ziel.tagName === 'INPUT' || ziel.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'i') void entscheiden(gewaehlt, 'idee');
      else if (k === 'a') void entscheiden(gewaehlt, 'aus');
      else if (k === 's' || e.key === 'ArrowRight') weiter(gewaehlt.id);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [gewaehlt, laeuft, erledigt, entscheiden, weiter]);

  if (!dateien) {
    return (
      <div className="leer">
        <Laden text="Eingangskorb wird aus Drive geholt …" />
      </div>
    );
  }

  return (
    <div className={`haupt${gewaehltId && gewaehlt ? ' song-offen' : ''}`}>
      <aside className="liste">
        <div className="oben">
          <div className="chips">
            <button className={!erledigt ? 'aktiv' : ''} onClick={() => setErledigt(false)}>
              Offen
            </button>
            <button className={erledigt ? 'aktiv' : ''} onClick={() => setErledigt(true)}>
              Erledigt
            </button>
          </div>
          <div className="chips">
            {(Object.keys(FILTER_TEXT) as Filter[]).filter((f) => f !== 'app' || zaehler.app > 0 || filter === f).map((f) => (
              <button key={f} className={filter === f ? 'aktiv' : ''} onClick={() => setFilter(f)}>
                {FILTER_TEXT[f]} <span className="zahl">{zaehler[f]}</span>
              </button>
            ))}
          </div>
          <input type="search" placeholder="Titel oder Textzeile suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        </div>
        <ul>
          {sichtbar.slice(0, 400).map((d) => (
            <li key={d.id}>
              <button
                className={`eingang-zeile${gewaehlt?.id === d.id ? ' gewaehlt' : ''}`}
                onClick={() => setGewaehltId(d.id)}
              >
                <ArtIcon d={d} />
                <span className="text">
                  <span className="name">{d.titel}</span>
                  <span className="meta zahl">
                    {[datumDeutsch(d.datum), d.kat?.l, erledigt ? entscheidungText(d) : null].filter(Boolean).join(' · ')}
                  </span>
                  {imText.has(d.id) && <Textstelle f={imText.get(d.id)!} />}
                </span>
                <span className={`punkt ${d.einschaetzung}`} title={EINSCHAETZUNG_TEXT[d.einschaetzung]} />
              </button>
            </li>
          ))}
          {sichtbar.length > 400 && (
            <li className="hint" style={{ padding: 10 }}>
              … und {sichtbar.length - 400} weitere. Arbeite dich oben durch oder grenz die Liste mit Suche/Filter ein.
            </li>
          )}
          {sichtbar.length === 0 && (
            <li className="hint" style={{ padding: 10 }}>
              {erledigt ? 'Noch nichts erledigt.' : 'Hier ist alles sortiert. Stark!'}
            </li>
          )}
        </ul>
        <div className="fuss hint zahl">
          <Ladehinweis index={index} bereich="eingang" />{' '}
          {suche.trim() ? `${sichtbar.length} gefunden` : erledigt ? `${zaehler.alle} erledigt` : `${zaehler.alle} offen`}
        </div>
      </aside>

      <main className="flaeche">
        {gewaehlt ? (
          <Karte
            key={gewaehlt.id}
            d={gewaehlt}
            frage={imText.has(gewaehlt.id) ? frage : ''}
            songs={songs ?? []}
            laeuft={laeuft}
            onEntscheiden={entscheiden}
            onSpaeter={() => weiter(gewaehlt.id)}
            onRueckgaengig={rueckgaengig}
            onZurueck={() => setGewaehltId(null)}
            onFehler={onFehler}
          />
        ) : (
          <div className="leer">
            <strong>{erledigt ? 'Noch nichts erledigt.' : 'Eingangskorb leer.'}</strong>
            <span className="hint">
              {erledigt ? 'Sortierte Dateien erscheinen hier.' : 'Alles einsortiert – Zeit zum Schreiben.'}
            </span>
          </div>
        )}
      </main>

      {hinweis && (
        <div className={`toast${hinweis.fehler ? ' fehler' : ''}`} role="status">
          <span>{hinweis.text}</span>
          {hinweis.id && (
            <button onClick={() => void rueckgaengig(hinweis.id!)} disabled={laeuft}>
              <Undo2 size={14} /> Rückgängig
            </button>
          )}
          <button className="icon" onClick={() => setHinweis(null)} title="Schließen">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function ArtIcon({ d }: { d: EingangDatei }) {
  const Icon = d.art === 'audio' || d.art === 'video' ? Mic : d.art === 'bild' ? BildIcon : FileText;
  return <Icon size={15} color="var(--text-3)" style={{ flexShrink: 0 }} />;
}

interface KarteProps {
  d: EingangDatei;
  frage: string;
  songs: Song[];
  laeuft: boolean;
  onEntscheiden: (d: EingangDatei, art: Entscheidung, song?: Song, neuerSong?: string) => Promise<void>;
  onSpaeter: () => void;
  onRueckgaengig: (id: string) => Promise<void>;
  onZurueck: () => void;
  onFehler: (e: unknown) => void;
}

function Karte({ d, frage, songs, laeuft, onEntscheiden, onSpaeter, onRueckgaengig, onZurueck, onFehler }: KarteProps) {
  const [eingabe, setEingabe] = useState('');

  const vorschlag = useMemo(() => {
    if (!d.kat?.v) return null;
    const v = normal(d.kat.v);
    return songs.find((s) => normal(s.name) === v) ?? null;
  }, [d, songs]);

  const treffer = useMemo(() => {
    const s = normal(eingabe.trim());
    if (!s) return [];
    const anfang = songs.filter((x) => normal(x.name).startsWith(s));
    const drin = songs.filter((x) => !normal(x.name).startsWith(s) && normal(x.name).includes(s));
    return [...anfang, ...drin].slice(0, 6);
  }, [eingabe, songs]);
  const exakt = treffer.some((s) => normal(s.name) === normal(eingabe.trim()));

  return (
    <div className="spalte">
      <div className="songkopf">
        <button className="icon zurueck" onClick={onZurueck} title="Zur Liste">
          <ArrowLeft size={18} />
        </button>
        <h1>{d.titel}</h1>
        <DriveLink datei={d} />
      </div>
      <div className="karten-meta">
        <span className={`punkt ${d.einschaetzung}`} />
        <span>{EINSCHAETZUNG_TEXT[d.einschaetzung]}</span>
        {d.kat?.g && <span className="hint">({d.kat.g})</span>}
        <span className="hint zahl">
          {[datumDeutsch(d.datum), d.kat?.l, groesse(d.size), d.pfad.split('/').slice(0, -1).join(' / ')]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>

      <Inhalt d={d} frage={frage} onFehler={onFehler} />

      {d.entscheidung ? (
        <div className="card entscheidung">
          <div className="status">
            <Check size={16} /> {vorsortiert(d) ? `Vom Skript einsortiert ${entscheidungText(d)}` : entscheidungText(d)}
          </div>
          {!vorsortiert(d) && (
            <button onClick={() => void onRueckgaengig(d.id)} disabled={laeuft}>
              <Undo2 size={15} /> Rückgängig machen
            </button>
          )}
        </div>
      ) : (
        <div className="card entscheidung">
          <h2 className="sec-title">Wohin damit?</h2>
          {vorschlag && (
            <button className="primary gross" onClick={() => void onEntscheiden(d, 'song', vorschlag)} disabled={laeuft}>
              Zu „{vorschlag.name}“
            </button>
          )}
          <input
            type="text"
            placeholder="Zu einem Song … (Namen tippen)"
            value={eingabe}
            onChange={(e) => setEingabe(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && treffer[0]) void onEntscheiden(d, 'song', treffer[0]);
            }}
          />
          {(treffer.length > 0 || eingabe.trim()) && (
            <div className="treffer">
              {treffer.map((s) => (
                <button key={s.id} onClick={() => void onEntscheiden(d, 'song', s)} disabled={laeuft}>
                  {s.name}
                </button>
              ))}
              {eingabe.trim() && !exakt && (
                <button onClick={() => void onEntscheiden(d, 'song', undefined, eingabe.trim())} disabled={laeuft}>
                  <Plus size={14} /> Neuer Song „{eingabe.trim()}“
                </button>
              )}
            </div>
          )}
          <div className="aktionen">
            <button onClick={() => void onEntscheiden(d, 'idee')} disabled={laeuft} title="Taste I">
              <Lightbulb size={15} /> Als Idee ablegen
            </button>
            <button onClick={() => void onEntscheiden(d, 'aus')} disabled={laeuft} title="Taste A">
              <Trash2 size={15} /> Aussortieren
            </button>
            <button onClick={onSpaeter} disabled={laeuft} title="Taste S oder →">
              <SkipForward size={15} /> Später
            </button>
          </div>
          <p className="hint tasten">
            Tasten: <kbd>I</kbd> Idee · <kbd>A</kbd> Aussortieren · <kbd>S</kbd> Später. Abgelegt wird immer eine
            Kopie, das Original bleibt im Import-Ordner.
          </p>
        </div>
      )}
    </div>
  );
}

function Inhalt({ d, frage, onFehler }: { d: EingangDatei; frage: string; onFehler: (e: unknown) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let aktiv = true;
    let u: string | null = null;
    if (d.art === 'text') {
      alsText(d)
        .then((t) => aktiv && setText(t.normalize('NFC').trim().replace(/\n\s*\n(\s*\n)+/g, '\n\n')))
        .catch((e) => aktiv && setProblem(meldung(e, onFehler)));
    } else if (d.art === 'audio' || d.art === 'video' || d.art === 'bild') {
      alsBlob(d)
        .then((b) => {
          u = URL.createObjectURL(b);
          if (aktiv) setUrl(u);
        })
        .catch((e) => aktiv && setProblem(meldung(e, onFehler)));
    }
    return () => {
      aktiv = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [d, onFehler]);

  if (problem) return <div className="msg">Konnte nicht geladen werden: {problem}</div>;
  if (d.art === 'text') {
    if (text === null) return <Laden text="Lade Text …" />;
    return (
      <div className="card textkarte">
        {text.trim() ? (
          <Markiert text={text} frage={frage} />
        ) : (
          <p className="hint">(nur Leerzeilen – die Notiz hatte vermutlich nur eine Aufnahme oder ein Bild)</p>
        )}
      </div>
    );
  }
  if (d.art === 'sonstiges') return <div className="card hint">Vorschau nicht möglich – öffne die Datei in Drive.</div>;
  if (!url) return <Laden text={d.art === 'bild' ? 'Lade Bild …' : 'Lade Aufnahme …'} />;
  if (d.art === 'bild') return <img src={url} alt={d.titel} className="vorschau-bild" />;
  if (d.art === 'video') return <video src={url} controls className="vorschau-bild" />;
  return <audio src={url} controls className="vorschau-audio" />;
}
