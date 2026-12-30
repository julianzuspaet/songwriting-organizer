// Aufnahmen nach Drive bringen: in Songs/<Song>/audio oder in den Eingangskorb.
import type { Aufnahme, Hochlader } from './aufnahmen';
import { APP_RECORDINGS_FOLDER, IMPORT_FOLDER } from './config';
import { unterordner } from './eingang';
import { DriveDatei, blobHochladen, idVergeben } from './google/drive';

async function zielordner(a: Aufnahme): Promise<string> {
  return a.song
    ? unterordner(a.song.id, 'audio')
    : unterordner(await unterordner('root', IMPORT_FOLDER), APP_RECORDINGS_FOLDER);
}

export const driveHochlader: Hochlader<DriveDatei> = {
  neueId: idVergeben,
  async hochladen(a, name, blob) {
    const datei = await blobHochladen(blob, {
      id: a.driveId,
      name,
      parents: [await zielordner(a)],
      mimeType: blob.type,
      createdTime: new Date(a.beginn).toISOString(),
      appProperties: { dauer: String(Math.round(a.dauer)) },
    });
    return { groesse: Number(datei.size), ergebnis: datei };
  },
};
