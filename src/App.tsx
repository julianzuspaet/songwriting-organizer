import { Inbox, LogIn, LogOut, Moon, Music, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eingangskorb } from './components/Eingangskorb';
import { SongAnsicht } from './components/SongAnsicht';
import { SongListe } from './components/SongListe';
import { Laden } from './components/Laden';
import { abmelden, aktuellesToken, anmelden, vorbereiten, weiterleitungAuswerten } from './google/auth';
import { AnmeldungNoetig } from './google/drive';
import { EingangDatei, eingangLaden } from './eingang';
import type { SongDaten } from './songdatei';
import { Song, driveSpeicher, songSortieren, songsLaden } from './songs';
import { entwuerfeNachreichen } from './songspeicher';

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

  const fehlerBehandeln = useCallback((e: unknown) => {
    if (e instanceof AnmeldungNoetig) {
      setAngemeldet(false);
      return;
    }
    setFehler(e instanceof Error ? e.message : String(e));
  }, []);

  const songGespeichert = useCallback((id: string, { status, tags }: SongDaten) => {
    setSongs((alt) => alt?.map((s) => (s.id === id ? { ...s, status, tags } : s)) ?? alt);
  }, []);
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
      .then(setEingang)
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
          <button className="primary" onClick={einloggen} disabled={anmeldungLaeuft}>
            <LogIn size={16} /> {anmeldungLaeuft ? 'Anmeldung läuft …' : 'Mit Google anmelden'}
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
            dateien={eingang}
            setDateien={setEingang}
            onNeuerSong={neuerSong}
            onFehler={fehlerBehandeln}
          />
        )
      ) : (
        <div className={`haupt${gewaehlt ? ' song-offen' : ''}`}>
          <SongListe songs={songs} gewaehlt={gewaehlt} onWaehlen={setGewaehlt} />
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
                onZurueck={() => setGewaehlt(null)}
                onFehler={fehlerBehandeln}
                onGespeichert={songGespeichert}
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
    </div>
  );
}
