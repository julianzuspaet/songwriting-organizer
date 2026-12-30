import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Song } from '../songs';
import { Laden } from './Laden';

function normal(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
}

interface Props {
  songs: Song[] | null;
  gewaehlt: Song | null;
  onWaehlen: (s: Song) => void;
}

export function SongListe({ songs, gewaehlt, onWaehlen }: Props) {
  const [suche, setSuche] = useState('');
  const gefiltert = useMemo(() => {
    if (!songs) return [];
    const s = normal(suche.trim());
    return s ? songs.filter((x) => normal(x.name).includes(s)) : songs;
  }, [songs, suche]);

  return (
    <aside className="liste">
      <div className="oben">
        <input type="search" placeholder="Song suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
      </div>
      {!songs ? (
        <div style={{ padding: 10 }}>
          <Laden text="Lade Songs …" />
        </div>
      ) : (
        <ul>
          {gefiltert.map((s) => (
            <li key={s.id}>
              <button className={gewaehlt?.id === s.id ? 'gewaehlt' : ''} onClick={() => onWaehlen(s)}>
                <span>{s.name}</span>
                <ChevronRight size={15} color="var(--text-3)" />
              </button>
            </li>
          ))}
          {gefiltert.length === 0 && <li className="hint" style={{ padding: 10 }}>Kein Song gefunden.</li>}
        </ul>
      )}
      {songs && (
        <div className="fuss hint zahl">
          {gefiltert.length === songs.length ? `${songs.length} Songs` : `${gefiltert.length} von ${songs.length} Songs`}
        </div>
      )}
    </aside>
  );
}
