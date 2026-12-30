// Bundles everything into one index.html that runs without a server.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { topo50, topo110, countries, clues, expedition } from './src/data.mjs';
// The reservation: the newest "Screenshot….png" in this folder is embedded, so there is still only one file to give.
const shot = readdirSync('.').filter((f) => /^Screenshot.*\.png$/i.test(f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const reservation = shot ? readFileSync(shot, 'base64') : '';
console.log('reservation:', shot || 'none');
const data = Object.entries({ topo50, topo110, countries, clues, expedition, reservation }).map(([k, v]) => `export const ${k}=JSON.parse(${JSON.stringify(JSON.stringify(v))});`).join('\n');
const out = await build({
  entryPoints: ['src/game.js'], bundle: true, minify: true, write: false, format: 'iife', charset: 'utf8',
  plugins: [{ name: 'data', setup(b) {
    b.onResolve({ filter: /^game-data$/ }, () => ({ path: 'game-data', namespace: 'd' }));
    b.onLoad({ filter: /.*/, namespace: 'd' }, () => ({ contents: data }));
  } }],
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// Fonts (both SIL Open Font License) are embedded so the page works offline.
const face = (family, file, weight, style) => `@font-face{font-family:${family};font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/${file}-${weight}-${style}.woff2`, 'base64')}) format('woff2')}`;
const read = (weight, style) => face('Newsreader', 'newsreader/files/newsreader-latin', weight, style);
const fonts = [read(400, 'normal'), read(400, 'italic'), read(600, 'normal'), face('VT323', 'vt323/files/vt323-latin', 400, 'normal')].join('\n');
writeFileSync('index.html', readFileSync('src/page.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*GAME*/', () => js));
console.log(`index.html written: ${countries.length} countries, ${clues.length} clues`);
