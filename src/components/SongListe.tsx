import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { STATUS } from '../songdatei';
import type { Status } from '../songdatei';
import { Song, normal } from '../songs';
import { Laden } from './Laden';

interface Props {
  songs: Song[] | null;
  gewaehlt: Song | null;
  onWaehlen: (s: Song) => void;
}

export function SongListe({ songs, gewaehlt, onWaehlen }: Props) {
  const [suche, setSuche] = useState('');
  const [filter, setFilter] = useState<Status | null>(null);
  const anzahl = (s: Status) => songs?.filter((x) => x.status === s).length ?? 0;
  // Filter nur anbieten, wenn es Songs mit diesem Status gibt
  const vorhanden = STATUS.filter((s) => anzahl(s) > 0 || s === filter);
  const gefiltert = useMemo(() => {
    if (!songs) return [];
    const s = normal(suche.trim());
    return songs.filter(
      (x) => (!filter || x.status === filter) && (!s || [x.name, ...x.tags].some((t) => normal(t).includes(s))),
    );
  }, [songs, suche, filter]);

  return (
    <aside className="liste">
      <div className="oben">
        <input type="search" placeholder="Song oder Tag suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        {vorhanden.length > 0 && (
          <div className="chips">
            <button className={!filter ? 'aktiv' : ''} onClick={() => setFilter(null)}>
              Alle
            </button>
            {vorhanden.map((s) => (
              <button key={s} className={filter === s ? 'aktiv' : ''} onClick={() => setFilter(filter === s ? null : s)}>
                {s} <span className="zahl">{anzahl(s)}</span>
              </button>
            ))}
          </div>
        )}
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
                <span className="songzeile">
                  <span>{s.name}</span>
                  {(s.status || s.tags.length > 0) && (
                    <span className="hint">{[s.status, ...s.tags.map((t) => `#${t}`)].filter(Boolean).join(' · ')}</span>
                  )}
                </span>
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
