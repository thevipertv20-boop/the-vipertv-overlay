# THE VIPERTV – Animiertes TikTok-LIVE-Overlay · Version 2.0

Hochformat 9:16 (1080 × 1920). HTML, CSS und JavaScript mit WebGL-Shader. Keine Frameworks, keine Pakete.

## Projektstruktur

```
├── index.html          Aufbau und Ebenen
├── style.css           Bühne, Augen, LIVE-Punkt, CSS-Fallback
├── script.js           Start: Skalierung, Qualitätsstufe, WebGL oder Fallback
├── js/
│   ├── masks.js        Erzeugt die Masken aus dem Originalbild (einmalig)
│   ├── shaders.js      GLSL-Shader: alle Licht-, Flammen- und Raucheffekte
│   ├── renderer.js     WebGL-Renderer, Qualitätsstufen, FPS-Begrenzung
│   └── fallback.js     CSS-Effekte aus v1.0 für Systeme ohne WebGL
├── assets/
│   └── overlay.png     Originalbild (byte-identische, unveränderte Kopie)
├── server.js           Lokaler Testserver (Node.js, optional)
├── package.json        "npm start" für den lokalen Test
├── .nojekyll           GitHub Pages liefert alle Dateien unverändert aus
├── .gitignore          Lokale Sicherungen, Testaufnahmen usw. werden nicht veröffentlicht
└── .gitattributes      Einheitliche Zeilenenden, Bilder binär
```

Alle Pfade sind relativ. Das Overlay läuft deshalb auf jedem statischen Hosting, auch in einem Unterordner wie bei GitHub Pages.

## Online (GitHub Pages) – für TikTok LIVE Studio

TikTok LIVE Studio akzeptiert keine `localhost`-Adressen. Deshalb wird das Overlay kostenlos über GitHub Pages veröffentlicht:

**`https://BENUTZERNAME.github.io/the-vipertv-overlay/?quality=high`**

`BENUTZERNAME` ist dein GitHub-Benutzername und `the-vipertv-overlay` der Name des Repositorys.

### In TikTok LIVE Studio einbinden

1. Wähle **Quelle hinzufügen → Link / Browserquelle**.
2. Gib die GitHub-Pages-URL oben ein.
3. Stelle Breite **1080** und Höhe **1920** ein.
4. Lege deine Spielaufnahme **über** das Overlay und ziehe sie auf die schwarze Spielfläche. Alternativ nutzt du `&cutout=1` (siehe unten).

Ein lokaler Server ist dafür nicht nötig.

### Updates veröffentlichen

Lade deine Änderungen mit `git add -A`, `git commit -m "…"` und `git push` hoch. GitHub Pages aktualisiert die Seite nach etwa 1 Minute. Wegen des GitHub-Caches kann es bis zu 10 Minuten dauern. Danach aktualisierst du die Quelle in LIVE Studio.

## Lokal testen (optional)

1. Öffne den Ordner im Terminal. Im Explorer dazu `cmd` in die Adressleiste eingeben und Enter drücken.
2. Führe `npm start` aus (oder `node server.js`).
3. Öffne **http://localhost:8080** im Browser.

Mit **Strg + C** beendest du den Server.

Öffne die Datei `index.html` nicht per Doppelklick. Der Browser blockiert dann das Auslesen des Bildes.

## Qualitätsstufen

Die Qualitätsstufe stellst du nur über die URL ein. Im Stream ist davon nichts zu sehen.

| URL | Auflösung der Lichtebene | FPS | Rauch | Partikelebenen |
|---|---|---|---|---|
| `?quality=low` | 50 % | 30 | 3 Oktaven, einfache Verwirbelung | 1 |
| `?quality=high` (Standard) | 75 % | 60 | 4 Oktaven, doppelte Verwirbelung | 2 |
| `?quality=ultra` | 100 % | 60 | 5 Oktaven, doppelte Verwirbelung, volumetrische Schattierung | 3 |

**Empfehlung für TikTok LIVE Studio: `high`.** Der Stream wird ohnehin komprimiert. Bei `high` ist kaum ein Unterschied zu `ultra` zu sehen, und es bleibt mehr GPU-Reserve für das Spiel. Nutze `low` bei schwacher Hardware oder bei sehr GPU-lastigen Spielen.

## Weitere URL-Optionen

Du kannst Optionen mit `&` kombinieren, zum Beispiel `?quality=high&cutout=1`.

| Option | Wirkung |
|---|---|
| `cutout=1` | Stanzt die Spielfläche transparent aus |
| `bg=black` | Schwarzer statt transparenter Hintergrund |
| `debug=1` | Zeigt die Masken farbig an |
| `debug=2` | Zeigt nur die Blitze an |
| `debug=3` | Zeigt die Flammen-Masken an: grün = Verformungszone, rot = Hitze, blau = Funkenbahnen |
| `stats=1` | Gibt die FPS in der Browser-Konsole aus |
| `webgl=0` | Erzwingt den CSS-Fallback |

## Animationen in Version 2.0

| Effekt | Technik | Tempo |
|---|---|---|
| **Echte Flammen- und Rauchbewegung** (unten links blau, unten rechts violett, oben rund um die Kobra) | Die vorhandenen Flammen werden aus den Originalpixeln verformt neu gezeichnet. Eine Flowmap mit zwei überblendeten Phasen lässt den Inhalt endlos nach oben fließen, der Flammenfuß speist nach (Phase 1,2 s, Aufstieg 26–54 px pro Phase). Domain-Warping-Turbulenz lässt die Flammen schlängeln (Verformung bis ca. 64 px). Großräumige Curl-Noise-Wirbel bewegen den Rauch. Rauch löst sich beim Aufsteigen auf (Erosion). | kontinuierlich |
| Aufsteigende Funken | Funken tänzeln aus den Flammenkernen nach oben (Low: 1 Ebene, High: 2, Ultra: 3) | schnell |
| Volumetrischer blauer und violetter Rauch (Lichtschicht) | Domain-Warping-fBm-Noise. Der Rauch steigt auf und verwirbelt. In Ultra mit Selbstschattierung. | sehr langsam |
| Elektrische Energie entlang des Neonrahmens | drei Energiepulse in unterschiedlichem Tempo und nahtloses Knistern | je Stelle alle 12–32 s ein Puls |
| Kleine Blitze an den Rahmenkanten | gezackte Bögen, die dem Rahmen folgen. Sie zünden selten und blenden weich ein und aus. | zufällig, alle 3,5–10 s je Abschnitt |
| Energieringe um beide Kobras | je zwei Kometen und fließende Energie. Die Ringe drehen sich gegenläufig. | 10 s / 13 s |
| Kronen | dezentes Schimmern und feines Knistern | langsam |
| Kobra-Augen | intensives Leuchten, langsames Pulsieren, nie ganz aus | 4,8 s / 5,6 s |
| Bodenreflexionen | Wasser-Schimmer durch Verzerrung des Bildes und wandernde Lichtbänder. Unter den Flammen bewegt sich die Spiegelung stärker und flackert synchron zum Feuer. | 11–17 s, Flackern laufend |
| RGB-Beleuchtung des Gaming-PCs | rotierender Farbverlauf pro Lüfter | ca. 22 s pro Farbzyklus |
| Energiepartikel | aufsteigende, funkelnde Lichtpunkte außerhalb von Spielfläche, Logos und Equipment | langsam |
| Neonumrandung des LIVE-Symbols | Fließende blaue und violette Energie (gegenläufig). Ein heller Lichtimpuls mit Schweif wandert um die Umrandung. Dazu kommen dezente elektrische Bögen und ein sanftes Pulsieren. Die exakte Stadionform wird als Distanzfeld berechnet. | Impuls 5,5 s pro Runde, Pulsieren 4,2 s |
| LIVE-Punkt | langsames, sanftes Atmen. Der Schein bleibt in der Lücke zwischen TikTok-Logo und „L“. | 3,4 s |

Die Zeit läuft im Shader durchgehend weiter. Deshalb gibt es keine sichtbaren Neustarts.

## Schutz des Originaldesigns

- Das Originalbild wird nur gelesen und nie verändert. Die Lichtebene legt sich per `screen` darüber und fügt ausschließlich Licht hinzu.
- In der Spielfläche entsteht kein Licht. Dafür sorgt eine Maske mit einem zusätzlichen Schutzrand von 4 px.
- Schriftzug, LIVE-Badge, Monitore, Controller, Mikrofon und Kopfhörer bleiben frei von Rauch und Partikeln.
- Flammen und Rauch: Beide Kobras sind durch präzise Formmasken geschützt (Haube, Krone, Ringlinie). Die Flammen rundherum bewegen sich. Würde eine Verformung ein Pixel von außerhalb der Flammenzone holen, verwendet der Shader stattdessen das unbewegte Originalpixel. Eine statische CSS-Maske (`.fire-erase`) dunkelt nur die Flammen- und Rauchbereiche ab. Der Shader zeichnet diese Bereiche bewegt aus den Originalpixeln neu. In Gaming-Rahmen, Kobras, Kronen, Schriftzug, LIVE-Symbol, Equipment, Spielfläche und Boden ist die Verformungszone nachweislich 0. Geht der WebGL-Kontext verloren, erscheint sofort wieder das unveränderte Original.
- Am LIVE-Symbol wird nur die Neonlinie animiert. Alles, was mehr als 11 px innerhalb der Linie liegt, bleibt unberührt. TikTok-Logo, Punkt und Schriftzug LIVE liegen mindestens 14 px innerhalb der Linie.
- Größe und Position sind identisch mit v1.0. Das wurde per Pixelvergleich geprüft.

## Getestete Werte

Getestet mit Edge (Chromium), RTX 4080 und 1080 × 1920:

| Stufe | FPS | CPU-Last (alle Browser-Prozesse, in % eines Kerns) |
|---|---|---|
| low | 30 | ca. 9–12 % |
| high | 60 | ca. 15 % |
| ultra | 60 | ca. 10–18 % |

Die GPU-Mehrlast war auf der RTX 4080 gering. Sie ließ sich gegen die schwankende Grundlast anderer Programme nicht genau beziffern.

Weitere Tests:

- Pixelvergleich zweier Zeitpunkte: 0 veränderte Pixel in der Spielfläche, auf dem Schriftzug, auf Monitoren, Controller, Mikrofon und Kopfhörern.
- Keine Konsolenfehler.
- Die Transparenz bei `cutout=1` und der CSS-Fallback funktionieren.
