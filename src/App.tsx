import { Inbox, LogIn, LogOut, Mic, Moon, Music, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Aufnahmen } from './aufnahmen';
import { driveHochlader } from './aufnahmenDrive';
import { AufnahmeLeiste } from './components/AufnahmeLeiste';
import { Eingangskorb } from './components/Eingangskorb';
import { SongAnsicht } from './components/SongAnsicht';
import { SongListe } from './components/SongListe';
import { Laden } from './components/Laden';
import { abmelden, aktuellesToken, anmelden, vorbereiten, weiterleitungAuswerten } from './google/auth';
import { geraetespeicher } from './geraetespeicher';
import { AnmeldungNoetig, DriveDatei } from './google/drive';
import { EingangDatei, aufnahmeEinreihen, eingangLaden } from './eingang';
import { Rekorder, aufnehmen, mikrofonFehler } from './rekorder';
import { schreiben } from './songdatei';
import type { SongDaten } from './songdatei';
import { Song, SongDatei, alsSongDatei, driveSpeicher, songSortieren, songsLaden } from './songs';
import { entwuerfeNachreichen } from './songspeicher';
import { Textindex } from './textindex';

const basis = import.meta.env.BASE_URL;
// Rückkehr von der Google-Anmeldung (iPhone) auswerten, bevor irgendetwas anderes passiert
const weiterleitungsFehler = weiterleitungAuswerten();

function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || 'dark');
  const umschalten = () => {
    const neu = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = neu;
    localStorage.setItem('theme', neu);
    setTheme(neu);
  };
  return [theme, umschalten];
}

/** Solange aufgenommen wird, hält dieses Fenster eine Sperre – andere Fenster lassen die Aufnahme dann in Ruhe. */
const sperrName = (id: string) => `aufnahme:${id}`;
const laeuftInAnderemFenster = async (id: string) =>
  !!(await navigator.locks?.request(sperrName(id), { ifAvailable: true }, async (s) => !s));

function useAufnahmen(angemeldet: boolean, onFertig: (songId: string | undefined, d: DriveDatei) => void, onFehler: (e: unknown) => void) {
  const [rekorder, setRekorder] = useState<Rekorder | null>(null);
  const [startet, setStartet] = useState(false);
  const [meldung, setMeldung] = useState<{ text: string; fehler?: boolean } | null>(null);
  const ruf = useRef({ onFertig, onFehler });
  ruf.current = { onFertig, onFehler };
  const [aufnahmen] = useState(
    () =>
      new Aufnahmen<DriveDatei>(
        geraetespeicher,
        driveHochlader,
        (a, d) => {
          setMeldung({ text: a.song ? `In „${a.song.name}“ gespeichert.` : 'Im Eingangskorb gespeichert.' });
          ruf.current.onFertig(a.song?.id, d);
        },
        (e) => ruf.current.onFehler(e),
      ),
  );
  useSyncExternalStore(aufnahmen.abonnieren, aufnahmen.stand);

  // Reste vom letzten Mal holen und hochladen, sobald es geht
  useEffect(() => {
    const los = () => void aufnahmen.wiederherstellen(laeuftInAnderemFenster).then(() => {
      if (angemeldet) void aufnahmen.hochladen();
    });
    los();
    window.addEventListener('online', los);
    return () => window.removeEventListener('online', los);
  }, [aufnahmen, angemeldet]);

  useEffect(() => {
    if (!meldung) return;
    const t = setTimeout(() => setMeldung(null), meldung.fehler ? 12_000 : 5000);
    return () => clearTimeout(t);
  }, [meldung]);

  useEffect(() => {
    if (!rekorder) return;
    const warnen = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warnen);
    return () => window.removeEventListener('beforeunload', warnen);
  }, [rekorder]);

  const starten = async (song?: Song) => {
    setStartet(true);
    setMeldung(null);
    let freigeben = () => {};
    try {
      setRekorder(
        await aufnehmen({
          start: (id, typ) => {
            void navigator.locks?.request(sperrName(id), () => new Promise<void>((ok) => (freigeben = ok)));
            void aufnahmen.beginnen({
              id, typ, beginn: Date.now(), dauer: 0, name: '', status: 'laeuft',
              song: song && { id: song.id, name: song.name },
            });
          },
          stueck: (id, blob, sekunden) => aufnahmen.stueck(id, blob, sekunden),
          ende: (id, sekunden) => {
            setRekorder(null);
            aufnahmen
              .beenden(id, sekunden)
              .catch((e) => setMeldung({ text: mikrofonFehler(e), fehler: true }))
              .finally(() => freigeben());
          },
        }),
      );
    } catch (e) {
      setMeldung({ text: mikrofonFehler(e), fehler: true });
    } finally {
      setStartet(false);
    }
  };

  return { aufnahmen, rekorder, meldung, starten, belegt: startet || !!rekorder };
}

export default function App() {
  const [theme, themeUmschalten] = useTheme();
  const [angemeldet, setAngemeldet] = useState(!!aktuellesToken());
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [gewaehlt, setGewaehlt] = useState<Song | null>(null);
  const [fehler, setFehler] = useState<string | null>(weiterleitungsFehler);
  const [anmeldungLaeuft, setAnmeldungLaeuft] = useState(false);
  const [bereich, setBereich] = useState<'songs' | 'eingang'>(
    () => (sessionStorage.getItem('bereich') as 'songs' | 'eingang') || 'songs',
  );
  const [eingang, setEingang] = useState<EingangDatei[] | null>(null);
  const [eingangGeladen, setEingangGeladen] = useState(false);
  const neueIdeen = useRef<DriveDatei[]>([]);

  const fehlerBehandeln = useCallback((e: unknown) => {
    if (e instanceof AnmeldungNoetig) {
      setAngemeldet(false);
      return;
    }
    setFehler(e instanceof Error ? e.message : String(e));
  }, []);

  // Fehler beim Laden der Suchtexte stören nicht: Die Suche findet dann nur weniger
  const [index] = useState(() => new Textindex((e) => e instanceof AnmeldungNoetig && setAngemeldet(false)));
  useSyncExternalStore(index.abonnieren, index.stand);
  const [fund, setFund] = useState<{ dateiId: string; frage: string } | null>(null);

  const songGespeichert = useCallback((id: string, daten: SongDaten) => {
    const { status, tags } = daten;
    index.songGespeichert(id, schreiben('', daten));
    setSongs((alt) => alt?.map((s) => (s.id === id ? { ...s, status, tags } : s)) ?? alt);
  }, [index]);
  // Bei jedem Wechsel zu den Songs abgleichen: Aus dem Eingangskorb können Texte dazugekommen sein
  const songsDa = !!songs;
  const songsRef = useRef(songs);
  songsRef.current = songs;
  useEffect(() => {
    if (angemeldet && bereich === 'songs' && songsDa) void index.songsLaden(songsRef.current!);
  }, [angemeldet, bereich, songsDa, index]);
  const eingangDa = !!eingang;
  const eingangRef = useRef(eingang);
  eingangRef.current = eingang;
  useEffect(() => {
    if (angemeldet && eingangDa) void index.eingangLaden(eingangRef.current!);
  }, [angemeldet, eingangDa, index]);

  const [frisch, setFrisch] = useState<{ songId: string; datei: SongDatei }[]>([]);
  const aufnahmeFertig = (songId: string | undefined, d: DriveDatei) => {
    if (songId) setFrisch((alt) => [{ songId, datei: alsSongDatei(d) }, ...alt]);
    else {
      neueIdeen.current.push(d);
      setEingang((alt) => alt && aufnahmeEinreihen(alt, d));
    }
  };
  const nurAnmeldung = (e: unknown) => {
    if (e instanceof AnmeldungNoetig) setAngemeldet(false);
  };
  const { aufnahmen, rekorder, meldung, starten, belegt } = useAufnahmen(angemeldet, aufnahmeFertig, nurAnmeldung);
  const aufnahmeZiel = (angemeldet && bereich === 'songs' && gewaehlt) || undefined;

  const alleTags = useMemo(
    () => [...new Set(songs?.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, 'de')),
    [songs],
  );

  useEffect(() => {
    vorbereiten().catch((e) => setFehler(e.message));
  }, []);

  useEffect(() => {
    if (!angemeldet) return;
    setFehler(null);
    songsLaden()
      .then((s) => {
        setSongs(s);
        return entwuerfeNachreichen(driveSpeicher, Object.keys(localStorage), songGespeichert);
      })
      .catch(fehlerBehandeln);
  }, [angemeldet, fehlerBehandeln, songGespeichert]);

  useEffect(() => {
    sessionStorage.setItem('bereich', bereich);
    if (!angemeldet || bereich !== 'eingang' || eingangGeladen) return;
    setEingangGeladen(true);
    eingangLaden()
      // Während des Ladens fertig gewordene Aufnahmen fehlen in der Antwort, deshalb dazunehmen
      .then((l) => setEingang(neueIdeen.current.reduce(aufnahmeEinreihen, l)))
      .catch((e) => {
        setEingangGeladen(false);
        fehlerBehandeln(e);
      });
  }, [angemeldet, bereich, eingangGeladen, fehlerBehandeln]);

  const neuerSong = useCallback((s: Song) => {
    setSongs((alt) => (alt && !alt.some((x) => x.id === s.id) ? [...alt, s].sort(songSortieren) : alt));
  }, []);

  const offen = eingang?.filter((d) => !d.entscheidung).length;

  const einloggen = async () => {
    setAnmeldungLaeuft(true);
    setFehler(null);
    try {
      await anmelden();
      setAngemeldet(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    } finally {
      setAnmeldungLaeuft(false);
    }
  };

  const ausloggen = () => {
    abmelden();
    index.leeren();
    setFund(null);
    setAngemeldet(false);
    setSongs(null);
    setGewaehlt(null);
    setEingang(null);
    setEingangGeladen(false);
  };

  return (
    <div className="app">
      <header className="kopf">
        <img
          className="logo"
          src={`${basis}${theme === 'dark' ? 'logo-weiss.png' : 'logo-schwarz.png'}`}
          alt="!ZuSpät"
        />
        <span className="titel">Songwriting</span>
        {angemeldet && (
          <nav className="tabs">
            <button className={bereich === 'songs' ? 'aktiv' : ''} onClick={() => setBereich('songs')}>
              <Music size={15} /> Songs
            </button>
            <button className={bereich === 'eingang' ? 'aktiv' : ''} onClick={() => setBereich('eingang')}>
              <Inbox size={15} /> Eingangskorb
              {offen !== undefined && offen > 0 && <span className="badge zahl">{offen}</span>}
            </button>
          </nav>
        )}
        <span className="platz" />
        <button
          className="icon aufnehmen"
          onClick={() => void starten(aufnahmeZiel)}
          disabled={belegt}
          title={aufnahmeZiel ? `Für „${aufnahmeZiel.name}“ aufnehmen` : 'Idee aufnehmen'}
        >
          <Mic size={18} />
        </button>
        <button className="icon" onClick={themeUmschalten} title={theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}>
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        {angemeldet && (
          <button className="icon" onClick={ausloggen} title="Abmelden">
            <LogOut size={17} />
          </button>
        )}
      </header>

      {!angemeldet ? (
        <div className="leer">
          <img className="logo-gross" src={`${basis}${theme === 'dark' ? 'logo-weiss.png' : 'logo-schwarz.png'}`} alt="!ZuSpät" />
          <strong>Alle Songideen an einem Ort.</strong>
          <span className="hint">Melde dich mit deinem Google-Konto an, dann holt die App deine Songs aus Drive.</span>
          <button className="primary" onClick={einloggen} disabled={anmeldungLaeuft || belegt}>
            <LogIn size={16} /> {anmeldungLaeuft ? 'Anmeldung läuft …' : 'Mit Google anmelden'}
          </button>
          <button onClick={() => void starten()} disabled={belegt}>
            <Mic size={15} /> Erst mal aufnehmen
          </button>
          {fehler && <div className="msg">{fehler}</div>}
        </div>
      ) : bereich === 'eingang' ? (
        fehler ? (
          <div className="spalte" style={{ padding: 20 }}>
            <div className="msg">{fehler}</div>
          </div>
        ) : (
          <Eingangskorb
            songs={songs}
            index={index}
            dateien={eingang}
            setDateien={setEingang}
            onNeuerSong={neuerSong}
            onFehler={fehlerBehandeln}
          />
        )
      ) : (
        <div className={`haupt${gewaehlt ? ' song-offen' : ''}`}>
          <SongListe
            songs={songs}
            gewaehlt={gewaehlt}
            index={index}
            onWaehlen={(s, f) => {
              setGewaehlt((alt) => (alt?.id === s.id ? alt : s));
              setFund(f ?? null);
            }}
          />
          <main className="flaeche">
            {fehler ? (
              <div className="spalte">
                <div className="msg">{fehler}</div>
              </div>
            ) : gewaehlt ? (
              <SongAnsicht
                key={gewaehlt.id}
                song={gewaehlt}
                alleTags={alleTags}
                fund={fund}
                onZurueck={() => setGewaehlt(null)}
                onFehler={fehlerBehandeln}
                onGespeichert={songGespeichert}
                frisch={frisch.filter((f) => f.songId === gewaehlt.id).map((f) => f.datei)}
                onAufnehmen={belegt ? undefined : () => void starten(gewaehlt)}
              />
            ) : songs ? (
              <div className="leer">
                <strong>{songs.length} Songs warten auf dich.</strong>
                <span className="hint">Such dir links einen aus. Keiner ist zu spät dran.</span>
              </div>
            ) : (
              <div className="leer">
                <Laden text="Songs werden aus Drive geholt …" />
              </div>
            )}
          </main>
        </div>
      )}
      <AufnahmeLeiste aufnahmen={aufnahmen} rekorder={rekorder} songs={songs} meldung={meldung} />
    </div>
  );
}
