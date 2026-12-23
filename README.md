# HALYARD

An original 3D line-swinging, open-city action game for desktop and mobile browsers. Play it by opening `index.html`; everything (code, Three.js, fonts, textures, sound) is inside that one file.

## Develop

```
npm install
npm run build   # bundles src/ into index.html
npm test        # headless smoke test (needs Playwright with Chromium)
```

Textures, models, music and sound effects are generated in code. Bundled third-party work: Three.js (MIT) and Saira Condensed (SIL Open Font License).
