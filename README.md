# HALYARD

An original 3D line-swinging, open-city action game for desktop and mobile browsers. Play it by opening `index.html`; everything (code, Three.js, fonts, textures, sound) is inside that one file.

## Install it

On the [live page](https://claudejatin1.github.io/spiderman/), choose **Install app** or **Add to Home screen** in the browser menu. On an iPhone use Share, then *Add to Home Screen*. The game gets its own icon, opens full screen and works offline.

`manifest.webmanifest`, `icons/` and `sw.js` make this work. `sw.js` fetches new files whenever there is a connection, so it needs no change when the game is updated.

## Develop

```
npm install
npm run build   # bundles src/ into index.html
npm test        # headless smoke test (needs Playwright with Chromium)
```

Textures, models, music and sound effects are generated in code. Bundled third-party work: Three.js (MIT) and Saira Condensed (SIL Open Font License).
