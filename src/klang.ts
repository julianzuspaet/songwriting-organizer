// Griff anhören: gezupfte Saiten nach Karplus-Strong, ganz ohne Klangdateien.
import { midi } from './akkord';
import type { Bund } from './akkord';

let kontext: AudioContext | null = null;
let laufend: GainNode | null = null;
const puffer = new Map<number, AudioBuffer>();

function saite(k: AudioContext, ton: number): AudioBuffer {
  const da = puffer.get(ton);
  if (da) return da;
  const rate = k.sampleRate;
  const periode = rate / (440 * 2 ** ((ton - 69) / 12));
  const n = Math.floor(periode - 0.5); // der Mittelwertfilter verzögert um ein halbes Sample
  const rest = periode - 0.5 - n;
  const buf = k.createBuffer(1, Math.round(rate * 2.5), rate);
  const y = buf.getChannelData(0);
  let vorher = 0;
  for (let i = 0; i < y.length; i++) {
    if (i <= n) {
      // Anschlag: leicht gedämpftes Rauschen
      vorher = 0.5 * vorher + 0.5 * (Math.random() * 2 - 1);
      y[i] = vorher;
    } else {
      // Zwischen zwei Samples ablesen, sonst sind hohe Töne hörbar verstimmt
      const a = (1 - rest) * y[i - n] + rest * y[i - n - 1];
      const b = i - n - 2 >= 0 ? (1 - rest) * y[i - n - 1] + rest * y[i - n - 2] : a;
      y[i] = 0.4985 * (a + b);
    }
  }
  // Weich ausklingen, sonst knackt das Ende bei tiefen Saiten
  for (let i = 0; i < rate; i++) y[y.length - 1 - i] *= i / rate;
  puffer.set(ton, buf);
  return buf;
}

export function anschlagen(griff: Bund[]): void {
  kontext ??= new AudioContext();
  const k = kontext;
  void k.resume();
  const jetzt = k.currentTime;
  laufend?.gain.setTargetAtTime(0, jetzt, 0.02);
  const laut = k.createGain();
  laut.gain.value = 0.5;
  laut.connect(k.destination);
  laufend = laut;
  let i = 0;
  griff.forEach((b, s) => {
    if (b === null) return;
    const q = k.createBufferSource();
    q.buffer = saite(k, midi(s, b));
    q.connect(laut);
    q.start(jetzt + 0.03 + i++ * 0.035);
  });
}
