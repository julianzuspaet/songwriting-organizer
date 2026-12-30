import { ChevronRight } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { STATUS } from '../songdatei';
import type { Status } from '../songdatei';
import { Song, normal } from '../songs';
import { MINDESTLAENGE, suchen } from '../suche';
import type { Fund } from '../suche';
import type { Textindex } from '../textindex';
import { Laden } from './Laden';

interface Props {
  songs: Song[] | null;
  gewaehlt: Song | null;
  index: Textindex;
  onWaehlen: (s: Song, fund?: { dateiId: string; frage: string }) => void;
}

export function Textstelle({ f }: { f: Fund }) {
  return (
    <span className="textstelle">
      {f.vor}
      <mark>{f.treffer}</mark>
      {f.nach}
    </span>
  );
}

export function Ladehinweis({ index, bereich }: { index: Textindex; bereich: 'songs' | 'eingang' }) {
  const f = index.fortschritt[bereich];
  return f && f.von > 10 ? <span className="hint zahl">Texte für die Suche laden: {f.fertig} von {f.von}</span> : null;
}

export function SongListe({ songs, gewaehlt, index, onWaehlen }: Props) {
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

  // Im Text gefunden: je Song die beste Stelle, die song.md vor alten Fassungen
  const frage = useDeferredValue(suche);
  const stand = index.stand();
  const imText = useMemo(() => {
    const jeSong = new Map<string, Fund>();
    for (const f of suchen(index.songs.values(), frage)) {
      const id = f.dokument.songId!;
      const da = jeSong.get(id);
      if (!da || (f.rang === da.rang && f.dokument.titel === 'song.md')) jeSong.set(id, f);
    }
    return (songs ?? []).flatMap((s) => {
      const f = jeSong.get(s.id);
      return f && (!filter || s.status === filter) ? [{ s, f }] : [];
    }).sort((a, b) => a.f.rang - b.f.rang);
    // „stand“ ändert sich, wenn neue Texte im Index sind
  }, [index, stand, songs, frage, filter]);

  return (
    <aside className="liste">
      <div className="oben">
        <input type="search" placeholder="Titel, Tag oder Textzeile …" value={suche} onChange={(e) => setSuche(e.target.value)} />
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
          {imText.length > 0 && <li className="zwischen sec-title">Im Text ({imText.length})</li>}
          {imText.map(({ s, f }) => (
            <li key={`text-${s.id}`}>
              <button
                className={gewaehlt?.id === s.id ? 'gewaehlt' : ''}
                onClick={() => onWaehlen(s, { dateiId: f.dokument.id, frage })}
              >
                <span className="songzeile">
                  <span>{s.name}</span>
                  <Textstelle f={f} />
                </span>
              </button>
            </li>
          ))}
          {gefiltert.length === 0 && imText.length === 0 && (
            <li className="hint" style={{ padding: 10 }}>
              {suche.trim().length < MINDESTLAENGE ? 'Kein Song gefunden.' : 'Weder im Titel noch im Text gefunden.'}
            </li>
          )}
        </ul>
      )}
      {songs && (
        <div className="fuss hint zahl">
          <Ladehinweis index={index} bereich="songs" />{' '}
          {gefiltert.length === songs.length ? `${songs.length} Songs` : `${gefiltert.length} von ${songs.length} Songs`}
        </div>
      )}
    </aside>
  );
}
