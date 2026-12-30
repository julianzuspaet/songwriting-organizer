// Mikrofon aufnehmen. Kennt weder Drive noch Oberfläche.
const STUECK_MS = 3000;

// AAC zuerst: läuft auf iPhone, Windows und in Cubase. Opus nur, wenn der Browser kein AAC schreiben kann.
const TYPEN = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

export interface Rekorder {
  id: string;
  typ: string;
  sekunden: () => number;
  /** Lautstärke 0–1 (Spitze) */
  pegel: () => number;
  /** Mikrofon gerade weg, z. B. durch einen Anruf */
  unterbrochen: () => boolean;
  stoppen: () => void;
}

export function mikrofonFehler(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Das Mikrofon ist für diese App nicht freigegeben. Erlaube es in den Einstellungen des Browsers und tippe nochmal.';
  if (name === 'NotFoundError') return 'Kein Mikrofon gefunden.';
  if (name === 'NotReadableError') return 'Das Mikrofon wird gerade von einem anderen Programm benutzt.';
  return e instanceof Error ? e.message : String(e);
}

export async function aufnehmen(ruf: {
  start: (id: string, typ: string) => void;
  stueck: (id: string, blob: Blob, sekunden: number) => void;
  ende: (id: string, sekunden: number) => void;
}): Promise<Rekorder> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    throw new Error('Dieser Browser kann nicht aufnehmen.');
  // Sprachfilter aus: Rauschunterdrückung und Echofilter zerstören Gitarre und leisen Gesang
  const strom = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const spuren = strom.getAudioTracks();
  const kontext = new AudioContext();
  let sperre: WakeLockSentinel | null = null;
  let zu = false;
  const aufraeumen = () => {
    zu = true;
    strom.getTracks().forEach((s) => s.stop());
    void kontext.close().catch(() => {});
    void sperre?.release().catch(() => {});
    document.removeEventListener('visibilitychange', wach);
  };
  // Bildschirm anlassen: Bei gesperrtem Bildschirm bricht das iPhone die Aufnahme ab
  const wach = () => {
    if (document.visibilityState !== 'visible' || zu) return;
    navigator.wakeLock?.request('screen').then(
      (s) => {
        if (zu) void s.release();
        else sperre = s;
      },
      () => {},
    );
  };

  try {
    const analyse = kontext.createAnalyser();
    analyse.fftSize = 1024;
    kontext.createMediaStreamSource(strom).connect(analyse);
    void kontext.resume().catch(() => {});
    const werte = new Float32Array(analyse.fftSize);

    const typ = TYPEN.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(strom, { mimeType: typ, audioBitsPerSecond: 160_000 });
    const id = crypto.randomUUID();
    let beginn = performance.now();
    let dauer: number | null = null;
    const sekunden = () => dauer ?? (performance.now() - beginn) / 1000;
    const stoppen = () => {
      if (r.state !== 'inactive') {
        dauer = sekunden();
        r.stop();
      }
    };
    r.ondataavailable = (e) => ruf.stueck(id, e.data, sekunden());
    // Kommt auch, wenn das System die Aufnahme beendet
    r.onstop = () => {
      dauer = sekunden();
      aufraeumen();
      ruf.ende(id, dauer);
    };
    spuren.forEach((s) => (s.onended = stoppen));

    r.start(STUECK_MS);
    ruf.start(id, r.mimeType || typ || 'audio/mp4');
    beginn = performance.now();
    document.addEventListener('visibilitychange', wach);
    wach();

    return {
      id,
      typ: r.mimeType,
      sekunden,
      pegel: () => {
        analyse.getFloatTimeDomainData(werte);
        return werte.reduce((m, w) => Math.max(m, Math.abs(w)), 0);
      },
      unterbrochen: () => spuren.some((s) => s.muted),
      stoppen,
    };
  } catch (e) {
    aufraeumen();
    throw e;
  }
}
