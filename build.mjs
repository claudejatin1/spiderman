// Bundles src/ + Three.js + fonts into one self-contained index.html.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const font = (w) => readFileSync(`node_modules/@fontsource/saira-condensed/files/saira-condensed-latin-${w}-normal.woff2`).toString('base64');
const fontCss = [500, 700, 800].map((w) =>
  `@font-face{font-family:"Saira Condensed";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${font(w)}) format("woff2")}`).join('\n');

const out = await build({
  entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2020', 'safari15'], write: false, legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('src/template.html', 'utf8')
  .replace('/*CSS*/', () => fontCss + '\n' + css)
  .replace('/*JS*/', () => js);
writeFileSync('index.html', html);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB`);
