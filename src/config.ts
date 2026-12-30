// Die Client-ID ist kein Geheimnis: Sie steht sichtbar in jeder Web-App, die sich bei Google anmeldet.
// Zugriff bekommt trotzdem nur, wer im Google-Cloud-Projekt als Testnutzer eingetragen ist.
export const GOOGLE_CLIENT_ID =
  '796103332619-98a6p7eijmrv3kniqsabcfiij12bt154.apps.googleusercontent.com';

// Voller Drive-Zugriff, weil die App auch Dateien sehen muss, die das Scan-Skript angelegt hat.
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

// Ordner in „Meine Ablage“
export const ROOT_FOLDER = 'Songwriting';
export const SONGS_FOLDER = 'Songs';
export const SONG_FILE = 'song.md';
export const IMPORT_FOLDER = 'Songwriting-Import';
export const APP_RECORDINGS_FOLDER = 'App-Aufnahmen';
export const APP_DATA_FOLDER = 'App-Daten';
export const IDEAS_FOLDER = 'Ideen';
