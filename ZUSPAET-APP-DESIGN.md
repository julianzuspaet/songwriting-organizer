# !ZuSpät – Design-Vorgaben für alle Band-Apps

> **An Claude:** Diese Datei beschreibt das einheitliche Aussehen aller Web-Apps der Band !ZuSpät
> (Vorbild: „Karussell-Studio“). Wenn sie in einem Projekt liegt, gilt sie für jede Oberfläche, die du dort
> baust oder änderst. Bei einem **neuen Projekt** setzt du sie von Anfang an um. Bei einem **bestehenden
> Projekt** passt du das Aussehen schrittweise an (siehe „Bestehende Projekte anpassen“) – ohne Funktionen
> zu verändern. Bei Unklarheiten fragst du nach, statt zu raten.

---

## 1. Grundidee

- **Werkzeug-Look, ruhig und neutral.** Flächen sind grau (dunkel als Standard, hell umschaltbar), damit
  Fotos, Videos und Farben richtig beurteilt werden können. Die Oberfläche tritt hinter den Inhalt zurück.
- **Eine Akzentfarbe: das Logo-Rot.** Rot markiert nur das Wichtigste – Hauptaktion, Auswahl, aktive
  Reiter, „ungespeichert“-Punkt. Nie große rote Flächen, nie zweite Akzentfarbe.
- **Kompakt.** Viel Funktion auf wenig Platz: 13 px Grundschrift, schmale Abstände, aufklappbare
  Abschnitte statt langer Seiten.
- **Deutsch, du-Form, kurz.** Siehe Abschnitt 8.

## 2. Farben (Design-Tokens)

Immer über CSS-Variablen arbeiten, nie Farben direkt in Komponenten schreiben. Das Farbschema hängt
an `data-theme` auf `<html>` (`dark` = Standard, `light`), umschaltbar in den Einstellungen und im
`localStorage` gespeichert.

```css
:root {
  --rot: #8b1410;            /* Logo-Rot (Marke) */
  --papier: #f1f1f1;         /* Hintergrund von Folien/Vorschauen */
  --radius: 7px;
  --font: system-ui, 'Segoe UI', -apple-system, sans-serif;
  font-family: var(--font);
  font-size: 14px;
}
:root, :root[data-theme='dark'] {
  color-scheme: dark;
  --bg: #121212;  --surface: #1a1a1a;  --surface-2: #232323;  --surface-3: #2d2d2d;  --hover: #333;
  --border: #303030;  --border-strong: #454545;
  --text: #ececec;  --text-2: #a6a6a6;  --text-3: #767676;
  --accent: #a81a14;  --accent-hover: #c1231c;  --accent-text: #ff8a80;
  --on-bg: #ececec;  --on-text: #141414;          /* aktiver Schalter: hell auf dunkel */
  --stage: #0d0d0d;                                /* Arbeitsfläche hinter Vorschauen */
  --shadow: 0 8px 30px rgba(0,0,0,.5);
  --msg-bg: #3a1513;  --msg-border: #6e2420;       /* Hinweis-/Fehlerbox */
}
:root[data-theme='light'] {
  color-scheme: light;
  --bg: #e9e7e2;  --surface: #f6f5f2;  --surface-2: #ffffff;  --surface-3: #efede8;  --hover: #e7e5df;
  --border: #dddad3;  --border-strong: #c4c1b9;
  --text: #1c1c1c;  --text-2: #5f5d58;  --text-3: #8d8a84;
  --accent: #8b1410;  --accent-hover: #a51a15;  --accent-text: #8b1410;
  --on-bg: #1c1c1c;  --on-text: #ffffff;
  --stage: #dcdad4;
  --shadow: 0 8px 30px rgba(0,0,0,.18);
  --msg-bg: #fff1f0;  --msg-border: #e3b4b0;
}
```

| Rolle | Variable | Verwendung |
|---|---|---|
| Seite | `--bg` | Hintergrund hinter allem |
| Leisten | `--surface` | Kopfzeile, Seitenleisten, Dialoge |
| Karten/Felder | `--surface-2` | Abschnitte, Karten, Eingabefelder, Menüs |
| Knöpfe | `--surface-3` | normale Knöpfe, Platzhalter |
| Text | `--text` / `--text-2` / `--text-3` | Haupttext / Beschriftungen / Hinweise |
| Akzent | `--accent`, `--accent-hover` | Hauptknopf, Auswahlrahmen, aktiver Reiter, Punkte |
| Roter Text | `--accent-text` | Warnungen, Fehlerhinweise (auf Dunkel aufgehellt) |
| Aktiv | `--on-bg` / `--on-text` | gewählter Chip/Segment: invertiert, **nicht** rot |

Markenfarben aus dem Band-Design (für Inhalte wie Grafiken, nicht für Bedienelemente): Logo-Rot `#8B1410`,
Schwarz `#111111`, Papierweiß `#F6F4EE`, Rot auf Schwarz aufgehellt `#E5483B`.

## 3. Schrift

- **Oberfläche:** Systemschrift (`--font`), 14 px Basis, Bedienelemente 13 px, Hinweise 12 px, kleine
  Etiketten 11 px. Zahlen in Reglern mit `font-variant-numeric: tabular-nums`.
- **Überschriften in der App:** fett (600/700), klein gehalten (13–18 px). Abschnittstitel in Leisten:
  12 px, GROSSBUCHSTABEN, `letter-spacing: .07em`, Farbe `--text-3`.
- **Marken-Schriften nur für Inhalte/Außenwirkung:** Archivo (Plakate, Website-Überschriften) und Caveat
  (Handschrift auf Zetteln). Nicht für Knöpfe und Formulare.
- **Das Logo nie mit einer Schrift nachbauen** – immer die Logo-Datei verwenden.

## 4. Formen, Abstände, Schatten

- Ecken: Knöpfe/Felder `--radius` (7 px), Karten/Abschnitte 9 px, Dialoge 12 px, Chips rund (999 px).
- Abstände: 4–6 px zwischen eng verwandten Elementen, 9–10 px zwischen Gruppen, 12 px Innenabstand
  in Leisten, 18–20 px in Dialogen.
- Rahmen: 1 px `--border`; beim Überfahren `--border-strong`.
- Schatten nur für schwebende Dinge (Menüs, Dialoge, Leisten-Hinweise): `--shadow`.
- Übergänge kurz: `transition: background .12s, border-color .12s, color .12s`.

## 5. Bausteine

Diese Klassen/Muster in jeder App gleich verwenden (Namen dürfen sich an das Framework anpassen,
Aussehen nicht):

- **Knopf** (`button`): `--surface-3`, 1 px Rahmen, min. 30 px hoch, 13 px, Symbol + Text mit 6 px Abstand.
- **Hauptknopf** (`.primary`): rot (`--accent`), weiße Schrift, fett. **Pro Ansicht höchstens einer**
  (z. B. „Exportieren“, „Speichern“).
- **Symbolknopf** (`.icon`): 32 × 32, transparent, Symbol in `--text-2`; Gefahr-Aktion beim Überfahren rot.
- **Segment-Schalter** (`.seg`): Gruppe in einer Kapsel, aktive Option invertiert (`--on-bg`), nicht rot.
- **Chips** (`.chips`): runde Auswahlknöpfe für Filter/Vorlagen, aktiv invertiert.
- **Regler** (`.slider`): Beschriftung links, Wert rechts (tabellarische Ziffern), Doppelklick setzt zurück.
  `accent-color: var(--accent)`.
- **Aufklappbarer Abschnitt** (`.sec`): Karte mit Titelzeile, Pfeil dreht sich beim Öffnen, rechts optional
  Zurücksetzen-Symbol; ein kleiner roter Punkt (`.dot`) zeigt „hier ist etwas eingestellt“.
- **Karte** (`.card`/`.box`): `--surface-2`, 9 px Ecken, 10–12 px Innenabstand.
- **Menü** (`.menu`): schwebend, `--surface-2`, Einträge mit Symbol, Text und grauem Tastenkürzel rechts,
  Trennlinien.
- **Dialog** (`.modal`): abgedunkelter Hintergrund, Box `--surface`, Kopf mit Titel (18 px) und Schließen-X.
  **Keine Browser-`prompt()`/`confirm()`** – immer eigene Dialoge.
- **Hinweisbox** (`.msg`): `--msg-bg`/`--msg-border`, 12 px.
- **Rückgängig-Hinweis (Toast):** unten mittig, kurz, mit „Rückgängig“-Knopf nach folgenreichen Aktionen.
- **Beschäftigt-Anzeige:** bei allem über ~1 s eine sichtbare Anzeige mit Fortschritt („3 von 10“ bzw. %).

## 6. Aufbau einer App-Seite

Werkzeug-Apps folgen diesem Raster (Breiten anpassbar):

```
┌──────────────────────────── Kopfzeile 52 px ────────────────────────────┐
│ Logo-Badge + App-Name │ Projektname ▾ │ Rückgängig/Wiederholen │ … │ Hauptknopf │ ⚙ │
├──────────────┬──────────────────────────────────────┬──────────────────┤
│ Liste links  │  Arbeitsfläche (--stage)             │ Leiste rechts    │
│ ~190 px      │  Vorschau mittig, Schatten           │ ~340 px, Reiter  │
│ (--surface)  │                                      │ mit Symbolen     │
└──────────────┴──────────────────────────────────────┴──────────────────┘
```

- Kopfzeile: links Badge (28 px, rund) + App-Name fett; rechts Hauptknopf und Einstellungen.
- Rechte Leiste: Reiter mit Symbol über dem Text, aktiver Reiter mit rotem Unterstrich (2 px).
- Leere Zustände: mittig, kurzer fetter Satz + ein Satz Erklärung + ein Knopf.
- Einfache Apps (Formular, Liste) nutzen nur Kopfzeile + eine mittige Spalte (max. ~720 px) mit Karten.

## 7. Symbole, Logo, Bilder

- **Symbole:** `lucide-react` (bzw. Lucide), Größe 15–18 px, Strichstärke Standard. Keine gemischten
  Symbol-Sets, keine Emojis in Bedienelementen.
- **Logo:** nur die Original-Dateien (Original, schwarz freigestellt, weiß freigestellt, rundes Badge).
  **Nie verzerren, umfärben, beschneiden oder nachbauen.** Auf dunklem Grund die weiße Variante bzw. das Badge.
- **Bilder in der Oberfläche:** echte Bandfotos; keine KI-generierten Bilder für Cover, Artwork oder Bandfotos.
- **Inhalte vs. Oberfläche:** Was die App erzeugt (Posts, Grafiken), folgt dem Band-Design
  („Entschuldigungszettel“, Archivo, Caveat, Badge unten rechts); die Bedienoberfläche bleibt neutral.

## 8. Sprache in der Oberfläche

- Alles auf **Deutsch**, **du-Form**, kurz und klar. Fachbegriffe nur, wenn die Band sie selbst benutzt.
- Knöpfe als Tätigkeit: „Exportieren“, „Hinzufügen“, „Auf alle anwenden“ – nicht „OK“, nicht „Submit“.
- Hinweise erklären in einem Satz, was passiert („Wirkt nach Filter und Reglern.“).
- Fehlermeldungen sagen, was zu tun ist („Video-Format wird nicht unterstützt – bitte als MP4 exportieren.“).
- Bandname immer **!ZuSpät** (in Dateinamen/URLs `zuspaet`). Ein bisschen Witz ist erlaubt (leere Zustände,
  Ladehinweise), aber nie auf Kosten der Klarheit.

## 9. Verhalten und Qualität

- **Tastatur:** Strg+Z / Strg+Y, Strg+S, Entf, Pfeiltasten wo sinnvoll; sichtbarer Fokusrahmen
  (`outline: 2px solid var(--accent-hover)`).
- **Speichern:** automatisches Zwischenspeichern (IndexedDB) und Wiederherstellen-Hinweis beim Start.
- **Daten bleiben lokal**, außer der Nutzer klickt bewusst (Upload, KI-Anfrage). API-Schlüssel nur im
  `localStorage`, nie im Projekt, Export oder Repo.
- **Kontrast:** Text mindestens `--text-2` auf Flächen; Rot als Text nur über `--accent-text`.
- **Hell und dunkel** immer beide prüfen.
- Vorschauen von Inhalten (z. B. Handy-Ansicht) dürfen bewusst anders aussehen (hell wie Instagram).

## 10. Bestehende Projekte anpassen

So gehst du vor, wenn ein Projekt schon ein eigenes Design hat:

1. Bestehende Farben, Schriften und Abstände suchen und auf die Tokens aus Abschnitt 2 abbilden
   (eine zentrale CSS-Datei bzw. Theme-Datei; im Framework z. B. als Tailwind-Theme oder CSS-Variablen).
2. Farbschema-Umschalter (`data-theme`, dunkel als Standard) einbauen, falls er fehlt.
3. Bausteine (Abschnitt 5) angleichen: zuerst Knöpfe, Felder, Karten, Dialoge – dann Seitenaufbau.
4. `prompt()`/`confirm()`/`alert()` durch eigene Dialoge ersetzen.
5. Symbole auf Lucide umstellen, Logo-Dateien prüfen.
6. Texte auf Deutsch/du-Form prüfen.
7. **Keine Funktion, Datenstruktur oder Speicherung dabei verändern.** Nach jedem Schritt zeigen und
   testen lassen; erst auf Zuruf committen.

### Ausnahme: Online-Apps für mehrere Nutzer

Für Apps, die die Band gemeinsam online nutzt (z. B. der Booking Manager mit Supabase und Vercel),
gelten diese Abweichungen:

- **Daten liegen online** in der gemeinsamen Datenbank statt nur lokal – sonst könnten nicht alle damit arbeiten.
  Automatisches Zwischenspeichern in IndexedDB entfällt, weil jede Änderung sofort gespeichert wird.
- **Schlüssel liegen nur auf dem Server** (Umgebungsvariablen), nie im Browser – auch nicht im `localStorage`.
- **Listen und Tabellen dürfen die volle Breite nutzen**; Formulare, Einstellungen und Dialoge bleiben kompakt.
- **Standard-Farbschema darf hell sein**, wenn die App vor allem zum Lesen und Bearbeiten von Listen dient;
  Dunkel bleibt per Schalter verfügbar.
- **Gedämpfte Signalfarben für Zustände** (z. B. Bewerbungsstatus), passend zu den warmen Grautönen:
  Moos (erledigt/Zusage), Ocker (wartet/Nachfassen/Achtung), Taubenblau (Hinweis/KI), Ziegel (Absage/Fehler).
  Als blasse Fläche mit dünnem Rahmen und Schrift im Farbton – nie voll ausgefüllt, keine grellen Standardfarben.

## 11. Checkliste

- [ ] Nur Tokens, keine fest eingetragenen Farben
- [ ] Dunkel (Standard) und hell funktionieren
- [ ] Höchstens ein roter Hauptknopf pro Ansicht; Auswahl/aktive Chips invertiert statt rot
- [ ] Systemschrift in der Oberfläche; Archivo/Caveat nur für Inhalte
- [ ] Lucide-Symbole, Logo unverändert aus Originaldatei
- [ ] Eigene Dialoge statt Browser-Dialogen; Fortschrittsanzeige bei langen Vorgängen
- [ ] Deutsch, du-Form, „!ZuSpät“ korrekt geschrieben
- [ ] Daten lokal, Schlüssel nur im localStorage
