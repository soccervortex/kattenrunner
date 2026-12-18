# Kattenrunner

Pixel art endless runner (320x180, Canvas, TypeScript, Vite).

- `npm run dev` start, `npm test` regels testen, `npm run build` bouwen
- `node tests/e2e.mjs` browsertest met Playwright (eerst `npm run build`)
- Alle waarden staan in `src/data.ts`. Voortgang staat in localStorage.
- Later (nog niet gebouwd): online scorebord en server-gecontroleerde beloningen.

## Spelen
- Online: https://soccervortex.github.io/kattenrunner/
- iPhone: open de link in Safari, tik op Deel en kies Zet op beginscherm (installeert als app, werkt offline).
- Android: download `kattenrunner.apk` bij [Releases](https://github.com/soccervortex/kattenrunner/releases/latest) (of als artifact bij de workflow "Android APK"). Het is een debug-APK; sta installatie van onbekende bronnen toe.
- PC: pijl links/rechts (of A/D) wisselt van baan, spatie of pijl omhoog springt, pijl omlaag bukt, P pauzeert.

## Bouwen
- Pages: workflow `pages.yml` test, bouwt en deployt bij elke push op main (vite `base: "./"`).
- Android: Capacitor (map `android/`). Lokaal: `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`. De workflow `android.yml` doet dit automatisch met de debug-keystore (niet in de repo).
- Iconen opnieuw maken: `npm run icons`.
