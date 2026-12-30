import { geoMercator, geoPath, geoContains } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { topo50, topo110, countries, clues, expedition, reservation } from 'game-data';
import { rng, seaTile, paperTile, scene, icon } from './art.js';

const $ = (id) => document.getElementById(id);
const byCode = Object.fromEntries(countries.map((c) => [c.code, c]));
const byId = Object.fromEntries(countries.filter((c) => c.id).map((c) => [c.id, c]));
// Territories stand in for the country that runs them. Anything unlisted can't be pinned.
const OWNER = {
  USA: 'N. Mariana Is.|U.S. Virgin Is.|Guam|American Samoa|Puerto Rico',
  GBR: 'S. Geo. and the Is.|Br. Indian Ocean Ter.|Saint Helena|Pitcairn Is.|Anguilla|Falkland Is.|Cayman Is.|Bermuda|British Virgin Is.|Turks and Caicos Is.|Montserrat|Jersey|Guernsey|Isle of Man',
  FRA: 'St. Pierre and Miquelon|Wallis and Futuna Is.|St-Martin|St-Barthélemy|Fr. Polynesia|New Caledonia|Fr. S. Antarctic Lands',
  NZL: 'Niue|Cook Is.', NLD: 'Aruba|Curaçao|Sint Maarten', DNK: 'Greenland|Faeroe Is.', FIN: 'Åland',
  CHN: 'Macao|Hong Kong', AUS: 'Indian Ocean Ter.|Heard I. and McDonald Is.|Norfolk Island|Ashmore and Cartier Is.',
  SOM: 'Somaliland', CYP: 'N. Cyprus', UNK: 'Kosovo',
};
const ownerOf = {};
for (const [c, s] of Object.entries(OWNER)) for (const n of s.split('|')) ownerOf[n] = byCode[c];
// The flat map is a square Mercator sheet, SIZE units a side, that repeats left and right.
const SIZE = 1000, INKED = '#2b2118';
const proj = geoMercator().scale(SIZE / (2 * Math.PI)).translate([SIZE / 2, SIZE / 2]).precision(0.04);
const trace = (shape) => { const p = new Path2D(); geoPath(proj, p)(shape); return p; };
function load(t) {
  const all = t.objects.countries, ice = (o) => o.properties.name === 'Antarctica';
  const pieces = mesh(t, all, (a, b) => a === b && !ice(a)).coordinates.map((c) => ({ type: 'LineString', coordinates: c }));
  return {
    land: feature(t, all).features.filter((f) => !ice(f)).map((f) => ({ f, c: byId[f.id] || ownerOf[f.properties.name], p: trace(f), box: geoPath(proj).bounds(f) })),
    coast: trace({ type: 'GeometryCollection', geometries: pieces }),
    shores: pieces.map((l) => ({ p: trace(l), box: geoPath(proj).bounds(l) })),
    lines: trace(mesh(t, all, (a, b) => a !== b)),
  };
}
const fine = load(topo50), rough = load(topo110);
const dots = countries.filter((c) => c.area < 6000);

const NAMES = ['Common', 'Uncommon', 'Rare', 'Elusive', 'Farflung'];
const KM = [40, 55, 70, 85, 100]; // what each rarity is worth
const INK = ['#c9b48c', '#2c9d6c', '#ff5252', '#9d7bff', '#ffd166'];

// Distance: how far down the "comes to mind" order an answer sits among everything that fits the clue.
function worth(clue) {
  if (clue.km) return clue.km;
  const s = clue.ok.map((k) => byCode[k]);
  const out = {};
  for (const c of s) {
    const below = s.filter((o) => o.tier < c.tier).length, same = s.filter((o) => o.tier === c.tier).length - 1;
    const rank = s.length > 1 ? (below + same / 2) / (s.length - 1) : 1;
    out[c.code] = 0.5 * rank + 0.5 * (c.tier - 1) / 4;
  }
  // The most overlooked answer to every prompt is always Farflung.
  const max = Math.max(...Object.values(out)) || 1;
  for (const k in out) out[k] = KM[tierOf(Math.round((20 + 80 * out[k] / max) / 5) * 5)];
  return out;
}
const tierOf = (p) => (p >= 90 ? 4 : p >= 75 ? 3 : p >= 55 ? 2 : p >= 40 ? 1 : 0);
const level = (km) => KM.indexOf(km);

function deal(seed) {
  const r = rng(seed), pool = clues.map((c) => [r(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const kinds = new Set(), out = [];
  for (const c of pool) if (!kinds.has(c.kind) && out.length < 5) { kinds.add(c.kind); out.push(c); }
  return out.sort((a, b) => b.ok.length - a.ok.length);
}

// ---------- map ----------
const cv = $('map'), g = cv.getContext('2d');
const TOP = proj([0, 84])[1], FOOT = proj([0, -60])[1]; // the stretch of map worth looking at
let W = 0, H = 0, D = 1, base = 1, zoom = 1, cx = 530, cy = (TOP + FOOT) / 2;
let moving = false, settle = 0, queued = false, aim = false, flight = 0, sea = null, papers = {};
let pin = null, shown = null; // shown: code -> points, once an answer is locked
let marks = []; // the five pins, on the results screen
const still = matchMedia('(prefers-reduced-motion: reduce)');
const scale = () => base * zoom / SIZE; // screen pixels per map unit
const wrap = (v, n) => ((v % n) + n) % n;

function size() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return;
  cv.width = W * d; cv.height = H * d;
  if (d !== D || !sea) { D = d; sea = g.createPattern(seaTile(d), 'repeat'); papers = {}; }
  const home = !$('home').hidden, room = home ? Math.max(H - 400, W * 0.42) : H;
  base = Math.min(W, room * SIZE / (FOOT - TOP)); if (home) base = Math.max(base, 380);
  hold(); paint(); // straight away, so a resized map is never shown stretched or blank
}
function draw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
function stir() { moving = true; clearTimeout(settle); settle = setTimeout(() => { moving = false; draw(); }, 140); draw(); }
function hold() {
  cx = wrap(cx, SIZE); const half = H / 2 / scale(), lo = TOP + half, hi = FOOT + 20 - half;
  cy = lo > hi ? (TOP + FOOT) / 2 : Math.max(lo, Math.min(hi, cy));
}
// Screen position of a lon/lat, using whichever copy of the map is nearest `x`.
function place(at, x = W / 2) {
  const [u, v] = proj(at), k = scale(), sx = (u - cx) * k + W / 2, ws = SIZE * k;
  return [sx + Math.round((x - sx) / ws) * ws, (v - cy) * k + H / 2];
}
const ground = (x, y) => { const k = scale(); return proj.invert([wrap(cx + (x - W / 2) / k, SIZE), cy + (y - H / 2) / k]); };
const fillOf = (c) => {
  if (!c) return '#d5cfb6';
  if (shown) return c.code in shown ? INK[level(shown[c.code])] : '#e9e8dd';
  return pin === c ? '#e9a987' : '#ecdeb8';
};
const paper = (color, k) => {
  const p = papers[color] ||= g.createPattern(paperTile(color, D), 'repeat');
  p.setTransform(new DOMMatrix([1 / k / D, 0, 0, 1 / k / D, 0, 0])); return p;
};
function label(text, x, y, align) {
  g.font = '15px VT323,monospace'; g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = '#f8eedb'; g.strokeText(text, x, y); g.fillStyle = INKED; g.fillText(text, x, y);
}
const lonName = (v) => { const n = Math.round(wrap(v + 180, 360) - 180); return Math.abs(n) === 180 ? '180°' : n ? `${Math.abs(n)}°${n < 0 ? 'W' : 'E'}` : '0°'; };
const latName = (v) => { const n = Math.round(v); return n ? `${Math.abs(n)}°${n < 0 ? 'S' : 'N'}` : '0°'; };
function flag(x, y, text) {
  g.beginPath(); g.moveTo(x, y); g.lineTo(x - 9, y - 16); g.arc(x, y - 21, 10.5, Math.PI * 0.85, Math.PI * 0.15); g.closePath();
  g.fillStyle = '#c4362c'; g.fill(); g.strokeStyle = INKED; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke();
  if (text) { g.font = '19px VT323,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff6e2'; g.fillText(text, x, y - 21); }
  else { g.beginPath(); g.arc(x, y - 21, 3.6, 0, 7); g.fillStyle = '#fff6e2'; g.fill(); }
}
function paint() {
  queued = false; if (!W || !sea) return;
  const k = scale(), ws = SIZE * k, tx = W / 2 - cx * k, ty = H / 2 - cy * k, set = moving && zoom < 3 ? rough : fine;
  const flat = () => g.setTransform(D, 0, 0, D, 0, 0);
  sea.setTransform(new DOMMatrix([1 / D, 0, 0, 1 / D, tx, ty]));
  flat(); g.fillStyle = sea; g.fillRect(0, 0, W, H);

  // graticule
  const step = zoom > 9 ? 5 : zoom > 3 ? 10 : 30, lons = [], lats = [];
  for (let u = Math.ceil((cx - W / 2 / k) / SIZE * 360 / step) * step; u <= (cx + W / 2 / k) / SIZE * 360; u += step) lons.push([u - 180, tx + u / 360 * ws]);
  for (let v = -80; v <= 80; v += step === 30 ? 10 : step) if (v % step === 0) { const y = place([0, v])[1]; if (y > 0 && y < H) lats.push([v, y]); }
  g.strokeStyle = '#4d6b7566'; g.lineWidth = 1; g.setLineDash([1, 3]); g.beginPath();
  for (const [, x] of lons) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, H); }
  for (const [, y] of lats) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(W, Math.round(y) + 0.5); }
  g.stroke(); g.setLineDash([]);

  const copies = []; for (let n = Math.floor(-tx / ws - 0.03); n <= Math.floor((W - tx) / ws + 0.03); n++) copies.push(tx + n * ws);
  const each = (fn) => { for (const x of copies) { g.setTransform(D * k, 0, 0, D * k, D * x, D * ty); fn(([a, b]) => b[0] * k + x > -20 && a[0] * k + x < W + 20 && b[1] * k + ty > -20 && a[1] * k + ty < H + 20); } };
  const shore = (color, w) => each((seen) => {
    g.strokeStyle = color; g.lineWidth = w / k; g.lineJoin = g.lineCap = 'round';
    if (zoom < 3) g.stroke(set.coast); else for (const s of set.shores) if (seen(s.box)) g.stroke(s.p);
  });
  shore('#b8d0d4', 15); shore('#cbdedd', 7);
  each((seen) => {
    for (const l of set.land) if (seen(l.box)) { g.fillStyle = g.strokeStyle = paper(fillOf(l.c), k); g.lineWidth = 0.6 / k; g.fill(l.p); g.stroke(l.p); }
    g.strokeStyle = '#4a3a28'; g.lineWidth = 0.9 / k; g.lineCap = 'butt'; g.setLineDash([5 / k, 2 / k, 1 / k, 2 / k]); g.stroke(set.lines); g.setLineDash([]);
  });
  shore(INKED, 1.3); flat();

  const spots = (at, fn) => { const [x, y] = place(at); if (y > -40 && y < H + 40) for (let n = Math.ceil((-20 - x) / ws); x + n * ws < W + 20; n++) fn(x + n * ws, y); };
  for (const c of dots) {
    if (Math.sqrt(c.area) / 40030 * ws > 14) continue;
    spots(c.at, (x, y) => { g.beginPath(); g.arc(x, y, pin === c ? 5.5 : 3.6, 0, 7); g.fillStyle = fillOf(c); g.fill(); g.strokeStyle = INKED; g.lineWidth = 1.3; g.stroke(); });
  }
  for (const [v, y] of lats) if (y > 12 && y < H - 30) label(latName(v), 6, y, 'left');
  const every = ws * step / 360 < 46 ? step * 2 : step;
  for (const [v, x] of lons) if (x > 44 && x < W - 20 && v % every === 0) label(lonName(v), x, H - 11, 'center');
  if (pin) {
    const [x, y] = place(pin.spot);
    if (!shown && x > 0 && x < W && y > 0 && y < H) {
      g.strokeStyle = INKED; g.lineWidth = 1; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(0, y); g.lineTo(x, y); g.lineTo(x, H); g.stroke(); g.setLineDash([]);
    }
    spots(pin.spot, (a, b) => flag(a, b));
  }
  marks.forEach((m, i) => spots(m.spot, (x, y) => flag(x, y, String(i + 1))));
  if (aim) { g.strokeStyle = '#bf332b'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - 12, H / 2); g.lineTo(W / 2 + 12, H / 2); g.moveTo(W / 2, H / 2 - 12); g.lineTo(W / 2, H / 2 + 12); g.stroke(); }
}
function setZoom(z, x = W / 2, y = H / 2) { // keeps the point under x,y where it is
  const a = scale(); zoom = Math.max(1, Math.min(40, z)); const b = scale();
  cx += (x - W / 2) * (1 / a - 1 / b); cy += (y - H / 2) * (1 / a - 1 / b); hold(); stir();
}
function pan(dx, dy) { const k = scale(); cx -= dx / k; cy -= dy / k; hold(); stir(); }
function flyTo(at, z) {
  const [u, v] = proj(at), x0 = cx, y0 = cy, z0 = zoom, dx = wrap(u - cx + SIZE / 2, SIZE) - SIZE / 2, t0 = performance.now(), ms = still.matches ? 1 : 700, id = ++flight;
  const step = (t) => {
    if (id !== flight) return;
    const n = Math.max(0, Math.min(1, (t - t0) / ms)), e = n * n * (3 - 2 * n);
    zoom = z0 * (z / z0) ** e; cx = x0 + dx * e; cy = y0 + (v - y0) * e; hold(); stir(); if (n < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function pick(x, y) {
  if (shown || !run || run.at >= run.set.length) return;
  let hit = null, best = 13;
  for (const c of dots) { const p = place(c.at, x), d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; hit = c; } }
  let spot = hit && hit.at;
  if (!hit) {
    const at = ground(x, y), l = fine.land.find((o) => geoContains(o.f, at));
    if (!l) return say('That’s open water. Tap a country.');
    if (!l.c) return say('No single owner there. Try another spot.');
    hit = l.c; spot = at;
  }
  pin = hit; pin.spot = spot;
  say(hit.name, 'Pin'); $('go').disabled = false; draw();
}

const touch = new Map(); let travelled = 0, gap = 0, mid = [0, 0];
cv.addEventListener('pointerdown', (e) => { flight++; aim = false; cv.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.offsetX, e.offsetY]); if (touch.size === 1) travelled = 0; gap = 0; });
cv.addEventListener('pointermove', (e) => {
  const was = touch.get(e.pointerId); if (!was) return;
  const now = [e.offsetX, e.offsetY], dx = now[0] - was[0], dy = now[1] - was[1];
  touch.set(e.pointerId, now); travelled += Math.hypot(dx, dy);
  if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; travelled = 99; if (gap) { pan(mx - mid[0], my - mid[1]); setZoom(zoom * d / gap, mx, my); } gap = d; mid = [mx, my]; }
  else if (travelled > 5) pan(dx, dy);
});
const lift = (e) => { if (touch.delete(e.pointerId) && e.type === 'pointerup' && !touch.size && travelled <= 5) pick(e.offsetX, e.offsetY); gap = 0; };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', (e) => { e.preventDefault(); flight++; setZoom(zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), e.offsetX, e.offsetY); }, { passive: false });
cv.addEventListener('keydown', (e) => {
  const m = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
  if (m) pan(...m); else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.4); else if (e.key === '-') setZoom(zoom / 1.4);
  else if (e.key === 'Enter' || e.key === ' ') pick(W / 2, H / 2); else return;
  e.preventDefault(); flight++; aim = true; draw();
});
cv.addEventListener('blur', () => { aim = false; draw(); });
$('in').onclick = () => { flight++; setZoom(zoom * 1.6); }; $('out').onclick = () => { flight++; setZoom(zoom / 1.6); };

// ---------- play ----------
let run = null;
const say = (t, tag) => { $('say').replaceChildren(...(tag ? [el('small', '', tag), ' '] : []), t); };
const sail = () => { scene($('strip'), run ? total() / (100 * run.set.length) : 0); $('score').textContent = run ? total() : 0; };
const show = (id) => { for (const s of ['home', 'play', 'end']) $(s).hidden = s !== id; document.body.className = id; $('side').scrollTop = 0; flight++; zoom = 1; size(); };
const total = () => run.got.reduce((a, b) => a + b.points, 0);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

function start(title, set) {
  run = { title, set, at: 0, got: [] };
  marks = []; show('play'); ask();
}
function ask() {
  pin = shown = null; const c = run.set[run.at];
  $('count').textContent = `Prompt ${run.at + 1} of ${run.set.length}`; sail();
  $('clue').textContent = c.text; $('result').hidden = true; $('side').scrollTop = 0;
  $('go').textContent = 'Drop Pin'; $('go').disabled = true; say('Tap a country on the map');
  if (zoom > 2.5) flyTo(ground(W / 2, H / 2), 1); draw();
}
function lock() {

  const clue = run.set[run.at], pts = worth(clue), points = pts[pin.code] || 0;
  const top = clue.ok.slice().sort((a, b) => pts[b] - pts[a]);
  run.got.push({ clue, c: pin, spot: pin.spot, points, top: byCode[top[0]] }); shown = pts;
  sail(); say('');
  const others = top.filter((k) => k !== pin.code).slice(0, 3).map((k) => `${byCode[k].name} (${pts[k]} km)`);
  const head = el('div', 'head'); head.append(stamp(points), el('b', '', `${points} km`));
  const fits = clue.ok.length > 1 ? `${clue.ok.length} countries fit, coloured on the map by rarity.` : 'Only one country fits. It’s the gold one on the map.', miss = 'Doesn’t fit the prompt.';
  $('result').replaceChildren(head, el('h3', '', pin.name), ...(clue.item
    ? [el('p', '', clue.why[pin.code] || clue.near[pin.code] || miss), ...(clue.tag && !points ? [] : [packed(clue)]), el('p', '', fits)]
    : [el('p', '', `${points ? '' : miss + ' '}${fits} Others that go furthest: ${others.join(', ')}.`)]), ...(clue.ok.length > 1 ? [key()] : []));
  $('result').hidden = false; $('side').scrollTop = $('result').offsetTop - 2; // on phones, bring the result into view
  $('go').textContent = run.at < run.set.length - 1 ? 'Next Prompt' : 'On to Camp'; flyTo(pin.spot, 1);
}
// A link that opens the embedded screenshot in a new tab. Only ever added after the right final answer.
let ticket = '';
function ticketLink() {
  ticket ||= URL.createObjectURL(new Blob([Uint8Array.from(atob(reservation), (c) => c.charCodeAt(0))], { type: 'image/png' }));
  const a = el('a', 'ticket', 'See the reservation'); a.href = ticket; a.target = '_blank'; return a;
}
function packed(clue) {
  const box = el('div', 'packed'), t = el('div'); t.append(el('span', 'tag', clue.tag || 'Packed for the expedition'), el('b', '', clue.item), el('p', '', clue.note));
  if (clue.tag && reservation) t.append(ticketLink());
  box.append(icon(clue.icon), t); return box;
}
function stamp(points) {
  const s = el('span', 'stamp', points ? NAMES[level(points)] : 'Miss'); s.classList.add(`t${level(points)}`); return s;
}
function key() {
  const k = el('ul', 'key');
  NAMES.forEach((n, i) => { const li = el('li', '', n), s = el('i'); s.style.background = INK[i]; li.prepend(s); k.append(li); });
  return k;
}
$('go').onclick = () => {
  if (!shown) return pin && lock();
  if (++run.at < run.set.length) return ask();
  pin = shown = null; marks = run.got; show('end');
  $('sum').textContent = `${total()} km`; $('which').textContent = run.title;
  $('rows').replaceChildren(...run.got.map((r) => {
    const li = el('li'), t = el('div'); t.append(el('b', '', r.c.name), el('span', '', r.clue.text), el('span', `t${level(r.points)}`, r.points ? NAMES[level(r.points)] : 'Miss'));
    if (r.clue.tag && !r.points) t.append(el('span', '', 'Your destination: still a mystery'));
    else if (r.clue.item) t.append(el('span', '', r.clue.tag ? `${r.clue.tag}: ${r.clue.item}` : `Packed: ${r.clue.item.toLowerCase()}`));
    else if (r.points < 100) t.append(el('span', 'best', `A gem: ${r.top.name}, 100 km`));
    const p = el('strong', '', r.points); p.style.borderColor = r.points ? INK[level(r.points)] : '#8fa4bf'; li.append(p, t); return li;
  }));
  $('riddle').hidden = !run.set[0].item;
  $('riddle').textContent = 'The towel, the cat food and the tulips are packed. ' + (run.got.at(-1).points ? 'You’re going to Istanbul!' : 'But where are you going? Play the Daily Expedition again to find out.');
  if (run.set[0].item && run.got.at(-1).points && reservation) $('riddle').append(' ', ticketLink());
  size(); $('again').focus({ preventScroll: true });
};
const daily = () => start('Daily Expedition', expedition), fresh = () => start('Random Expedition', deal((Math.random() * 2 ** 31) | 0));
$('daily').onclick = daily; $('random').onclick = $('again').onclick = fresh; $('back').onclick = () => { run = null; marks = []; show('home'); };
$('date').textContent = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
document.documentElement.style.setProperty('--paper', `url(${paperTile('#f8eedb', 1).toDataURL()})`);
scene($('banner'), 0.55, true);
new ResizeObserver(size).observe(cv);
document.fonts.load('15px VT323').then(draw);
