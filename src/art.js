// All artwork is drawn here in code, on small canvases that get scaled up for a pixel look.
export function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };

export function seaTile(d) {
  const [c, g] = sheet(256 * d, 256 * d), r = rng(21);
  g.scale(d, d); g.fillStyle = '#a9c2c9'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const x = Math.floor(r() * 242) + 2, y = Math.floor(r() * 248) + 3;
    g.fillStyle = r() < 0.5 ? '#8aa8b2' : '#98b4bd';
    g.fillRect(x, y, 3, 1); g.fillRect(x + 3, y - 1, 3, 1); g.fillRect(x + 6, y, 3, 1);
  }
  return c;
}
export function paperTile(color, d) {
  const [c, g] = sheet(96 * d, 96 * d), r = rng(5);
  g.scale(d, d); g.fillStyle = color; g.fillRect(0, 0, 96, 96); g.fillStyle = '#6b4a1e24';
  for (let i = 0; i < 90; i++) g.fillRect(Math.floor(r() * 96), Math.floor(r() * 96), r() < 0.3 ? 2 : 1, 1);
  return c;
}

// Small pictures of what gets packed. One letter per pixel.
const SHADES = { k: '#2b2118', w: '#fff6e2', r: '#bf332b', b: '#437f8d', g: '#3e7b4c', y: '#e0a83c', p: '#e8788a', s: '#c9b48c', d: '#8a5a34' };
const ICONS = {
  city: ['................', '.......y........', '..k....k....k...', '..k....k....k...', '.kwk..kbk..kwk..', '..w..kbbbk..w...', '..w.kbbbbbk.w...', '.kwkbbbbbbbkwk..', '..wkkkkkkkkkw...', '..wbwwwwwwwbw...', '..wwwkwkwkwww...', '..wwwkwkwkwww...', '.kkkkkkkkkkkkk..', 'ggggggggggggggg.', 'bbwwbbbbbwwbbbb.', 'bbbbbwwbbbbbbbb.'],
  towel: ['................', '.kkkkkkkkkkkkkk.', '.kwwwwwwwwwwwwk.', '.kbbbbbbbbbbbbk.', '.kwwwwwwwwwwwwk.', '.krrrrrrrrrrrrk.', '.kwwwwwwwwwwwwk.', '.kwwwwwwwwwwwwk.', '.kwwwwwwwwwwwwk.', '.krrrrrrrrrrrrk.', '.kwwwwwwwwwwwwk.', '.kbbbbbbbbbbbbk.', '.kwwwwwwwwwwwwk.', '.kkkkkkkkkkkkkk.', '..s.s.s.s.s.s...', '..s.s.s.s.s.s...'],
  cats: ['..k......k......', '.kyk....kyk.....', '.kyykkkkyyk.....', '.kyyyyyyyyk.....', '.kykyyyykyk.....', '.kyyyppyyyk..kk.', '.kywwkkwwyk.kyyk', '..kyyyyyyk...kyk', '..kyyyyyyykkkyyk', '..kyyyyyyyyyyyk.', '..kywwyyyyyyyk..', '..kywwyyyyyyyk..', '..kyykyykyykyk..', '..kkkkkkkkkkkk..', '.........d.d.d..', '........rrrrrrr.'],
  tulip: ['................', '....k..kk..k....', '...krkkrrkkrk...', '...krrkrrkrrk...', '...krrrrrrrrk...', '...krprrrrrrk...', '...krprrrrrrk...', '....krrrrrrk....', '.....kkkkkk.....', '..k....gg....k..', '.kgk...gg...kgk.', '.kggk..gg..kggk.', '..kggk.gg.kggk..', '...kggkggkggk...', '....kggggggk....', '.....kkkkkk.....'],
};
export function icon(name) {
  const [c, g] = sheet(16, 16);
  ICONS[name].forEach((row, y) => [...row].forEach((k, x) => { if (SHADES[k]) { g.fillStyle = SHADES[k]; g.fillRect(x, y, 1, 1); } }));
  c.className = 'icon'; c.setAttribute('aria-hidden', 'true'); return c;
}

// A boat leaving harbour for the far islands. `go` runs 0..1 along the crossing.
export function scene(cv, go, big) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height, r = rng(11), sea = Math.round(h * 0.6);
  const px = (c, x, y, a = 1, b = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), a, b); };
  const sky = ['#6f9fae', '#8db4b6', '#b3c9b8', '#dcd6b0', '#f3d49a', '#f2bd80'];
  for (let y = 0; y < sea; y++) for (let x = 0; x < w; x++) {
    const v = y / sea * sky.length - 0.5 + (((x & 1) * 2 + (y & 1) * 3) % 4) / 4 * 0.9;
    px(sky[Math.max(0, Math.min(sky.length - 1, Math.floor(v)))], x, y);
  }
  const sx = w * 0.8, R = big ? 9 : 5;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= R * R && sea - 4 + y < sea) px('#fff0bd', sx + x, sea - 4 + y);
  for (const [cx, cy, n] of [[0.16, 0.16, 20], [0.9, 0.12, 24], [0.62, 0.3, 14]]) { px('#f8eedb', w * cx, h * cy, n, 2); px('#f8eedb', w * cx + 4, h * cy - 2, n / 2, 2); }
  // far islands
  for (const [cx, half, top, col] of [[0.7, 0.13, 0.17, '#a87f83'], [0.93, 0.12, 0.25, '#8a6673'], [0.42, 0.08, 0.09, '#b99792']])
    for (let x = -half * w; x < half * w; x++) { const t = 1 - Math.abs(x) / (half * w), hh = Math.round((t * 0.8 + 0.2 * Math.abs(Math.sin(x * 0.35)) * t) * top * h); px(col, w * cx + x, sea - hh, 1, hh); }
  for (let y = sea; y < h; y++) for (let x = 0; x < w; x++) px((y - sea) / (h - sea) + r() * 0.3 > 0.65 ? '#2f6478' : '#437f8d', x, y);
  for (let i = 0; i < w * h / 90; i++) px(r() < 0.4 ? '#f3d49a' : '#79a9ab', r() * w, sea + 1 + r() * (h - sea), 2 + r() * 5, 1);
  // home shore with a lighthouse
  const sw = w * 0.17, u = big ? 2 : 1;
  for (let x = 0; x < sw; x++) { const hh = Math.round((1 - x / sw) ** 0.6 * h * 0.2); px('#3e6b4c', x, sea - hh, 1, hh + 2); px('#d9b877', x, sea + 2, 1, Math.max(1, Math.round((1 - x / sw) * h * 0.14))); }
  const lx = Math.round(w * 0.06), ly = Math.round(sea - h * (big ? 0.16 : 0.1)), n = big ? 5 : 3;
  for (let i = 0; i < n; i++) px(i % 2 ? '#f8eedb' : '#bf332b', lx, ly - (i + 1) * 2 * u, 3 * u, 2 * u);
  px('#2b2118', lx - 1, ly - (2 * n + 1) * u, 3 * u + 2, u); px('#ffe487', lx, ly - (2 * n + 3) * u, 3 * u, 2 * u); px('#2b2118', lx, ly - (2 * n + 4) * u, 3 * u, u);
  // boat
  const bx = Math.round(w * (0.2 + 0.42 * go)), by = Math.round(sea + (h - sea) * 0.45);
  for (let i = 0; i < 6 * u; i++) { const n = Math.ceil((i + 1) * 0.7); px('#f8eedb', bx + 1, by - 8 * u + i, n, 1); px('#bf332b', bx - Math.ceil(n * 0.7), by - 7 * u + i, Math.ceil(n * 0.7), 1); }
  px('#2b2118', bx, by - 9 * u, 1, 9 * u); px('#5b3018', bx - 5 * u, by - u, 11 * u, u); px('#3a1d0e', bx - 4 * u, by, 9 * u, u); px('#dcebe6', bx - 7 * u, by + u, 14 * u, 1);
}
