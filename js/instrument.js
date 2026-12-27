/*
 * Draws the harmonium and moves its parts: bellows, lid, reeds, keys, stops,
 * gauge. It only draws and reports touches; the sound lives in core.js.
 */
const Instrument = (() => {
  'use strict';
  const $ = id => document.getElementById(id), css = document.documentElement.style;
  const black = k => [1, 3, 6, 8, 10].includes(k % 12);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FIRST = 48, LAST = 89;

  // ---- materials, painted once ----------------------------------------------------
  function smoothNoise(seed) {
    const p = new Uint8Array(512), v = new Float32Array(256);
    let s = seed;
    const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r(); }
    for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i];
    const at = (x, y) => v[p[(x & 255) + p[y & 255]]];
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b);
      const t = at(xi, yi), q = at(xi, yi + 1);
      return (t + (at(xi + 1, yi) - t) * u) * (1 - w) + (q + (at(xi + 1, yi + 1) - q) * u) * w;
    };
  }
  function wood(w, h, seed, dark, mid, light, rings, sway) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data, n = smoothNoise(seed);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const u = x / h, v = y / h;
      const bend = (n(u * 0.55, v * 1.6) * 1.5 + n(u * 1.6 + 40, v * 4) * 0.3) * sway;
      const ring = v * rings + bend * 2, r = ring - Math.floor(ring);
      const fibre = n(u * 5, v * 90) * 0.6 + n(u * 14 + 9, v * 190) * 0.4;
      const pore = n(u * 11 + 70, v * 150);
      let t = 0.7 - r * r * r * 0.42 + (fibre - 0.5) * 0.42 + (n(u * 0.8 + 7, v * 1.2) - 0.5) * 0.3 - (pore > 0.8 ? (pore - 0.8) * 1.3 : 0);
      t = clamp(t, 0, 1);
      const a = t < 0.5 ? dark : mid, b = t < 0.5 ? mid : light, k = t < 0.5 ? t * 2 : t * 2 - 1;
      for (let j = 0; j < 3; j++) d[i + j] = a[j] + (b[j] - a[j]) * k;
      d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  const paint = (name, c) => c.toBlob(b => css.setProperty(name, `url(${URL.createObjectURL(b)})`));

  // the border of the rug: each letter is one stitch
  const STITCH = { t: '#0c3a40', w: '#f3e8d2', r: '#b81c2b', k: '#1d1012', m: '#e2a23a' };
  const RUG = `tttttttttttttttttttttttt
wwwwwwwwwwwwwwwwwwwwwwww
rrrrrrrrrrrrrrrrrrrrrrrr
rrrrrrrrrrrwwrrrrrrrrrrr
wrrrrrrrrrwkkwrrrrrrrrrw
kwrrrrrrrwkkkkwrrrrrrrwk
kkwrrrrrwkkmmkkwrrrrrwkk
mkkwrrrwkkmwwmkkwrrrwkkm
wmkkwrwkkmwrrwmkkwrwkkmw
mkkwrrrwkkmwwmkkwrrrwkkm
kkwrrrrrwkkmmkkwrrrrrwkk
kwrrrrrrrwkkkkwrrrrrrrwk
wrrrrrrrrrwkkwrrrrrrrrrw
rrrrrrrrrrrwwrrrrrrrrrrr
rrrrrrrrrrrrrrrrrrrrrrrr
wwwwwwwwwwwwwwwwwwwwwwww
kkkkkkkkkkkkkkkkkkkkkkkk
mkmkmkmkmkmkmkmkmkmkmkmk
kkkkkkkkkkkkkkkkkkkkkkkk`.split('\n');
  function weave() {
    const z = 8, c = document.createElement('canvas'); c.width = RUG[0].length * z; c.height = RUG.length * z;
    const g = c.getContext('2d');
    RUG.forEach((row, y) => [...row].forEach((s, x) => {
      g.fillStyle = STITCH[s]; g.fillRect(x * z, y * z, z, z);
      g.fillStyle = '#0000002e'; g.fillRect(x * z, y * z + z - 2, z, 2); g.fillRect(x * z + ((y & 1) ? z / 2 : 0), y * z, 1, z);
      g.fillStyle = '#ffffff1c'; g.fillRect(x * z, y * z, z, 2);
    }));
    return c;
  }
  // block-printed cloth for the bellows
  const petal = (cx, cy, r0, r1, wd, a) => {
    const c = Math.cos(a), s = Math.sin(a), q = (x, y) => `${(cx + x * c - y * s).toFixed(1)} ${(cy + x * s + y * c).toFixed(1)}`, m = (r0 + r1) / 2;
    return `M${q(0, -r0)}C${q(wd, -m + (m - r0) * 0.35)} ${q(wd, -m - (r1 - m) * 0.45)} ${q(0, -r1)}C${q(-wd, -m - (r1 - m) * 0.45)} ${q(-wd, -m + (m - r0) * 0.35)} ${q(0, -r0)}Z`;
  };
  const flower = (cx, cy, n, r0, r1, wd, a = 0) => Array.from({ length: n }, (_, i) => petal(cx, cy, r0, r1, wd, a + i * Math.PI * 2 / n)).join('');
  function cloth() {
    const W = 84, H = 56, f = (x, y) => `<path d="${flower(x, y, 8, 3, 15, 4.4)}" fill="#eebf5b"/><circle cx="${x}" cy="${y}" r="2.6" fill="#f9ecd0"/>`;
    const dots = [[42, 6], [42, 50], [21, 28], [63, 28]].map(([x, y]) => `<path d="${flower(x, y, 4, 0.5, 5, 2)}" fill="#f9ecd0"/>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${f(42, 28)}${f(0, 0)}${f(W, 0)}${f(0, H)}${f(W, H)}${dots}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  const RIDGES = 7;
  function zigzag() {
    const l = [], r = [];
    for (let i = 0; i <= RIDGES * 2; i++) { const y = (i / RIDGES * 50).toFixed(2), x = i % 2 ? 0 : 0.9; l.push(`${x}% ${y}%`); r.unshift(`${100 - x}% ${y}%`); }
    return l.concat(r).join(',');
  }
  function materials() {
    css.setProperty('--zig', zigzag()); css.setProperty('--cloth', cloth());
    paint('--weave', weave());
    paint('--wood', wood(1300, 330, 77, [70, 29, 11], [136, 68, 30], [188, 113, 58], 5, 0.9));
    paint('--rose', wood(1100, 130, 19, [30, 11, 6], [66, 28, 16], [104, 50, 29], 5, 0.42));
  }

  // ---- fretwork lid ------------------------------------------------------------------
  function drawJali() {
    const el = $('jali'), W = el.clientWidth, H = el.clientHeight;
    if (W < 60 || H < 30) return;
    const m = Math.max(12, H * 0.14), ih = H - m * 2, t = Math.max(38, Math.min(ih, 84)), rows = Math.max(1, Math.round(ih / t)), s = ih / rows;
    const cols = Math.max(2, Math.round((W - m * 2) / s)), sx = (W - m * 2) / cols, k = s / 72;
    let d = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) d += flower(m + sx * (c + 0.5), m + s * (r + 0.5), 8, 7 * k, 30 * k, 7.4 * k);
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const x = m + sx * c, y = m + s * r, q = r === 0 || r === rows ? 0.74 : 1;
      if (c > 0 && c < cols) d += flower(x, r === 0 ? y + 8 * k : r === rows ? y - 8 * k : y, 4, 2.5 * k, 14 * k * q, 4.6 * k * q);
      if (c < cols && r > 0 && r < rows) d += flower(x + sx / 2, y, 4, 0, 0, 0);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) if (c > 0 && c < cols) d += flower(m + sx * c, m + s * (r + 0.5), 4, 2 * k, 11 * k, 3.8 * k, Math.PI / 4);
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el.innerHTML = `<defs><linearGradient id="hole" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0303"/><stop offset=".55" stop-color="#3d0a12"/><stop offset="1" stop-color="#7d1522"/></linearGradient></defs>
      <rect x="${m * 0.42}" y="${m * 0.42}" width="${W - m * 0.84}" height="${H - m * 0.84}" rx="5" fill="none" stroke="#2b1207" stroke-opacity=".7" stroke-width="2"/>
      <rect x="${m * 0.42 + 1}" y="${m * 0.42 + 1.4}" width="${W - m * 0.84}" height="${H - m * 0.84}" rx="5" fill="none" stroke="#ffdca6" stroke-opacity=".45"/>
      <path d="${d}" transform="translate(.8 1.2)" fill="none" stroke="#ffd9a0" stroke-opacity=".7" stroke-width="1.4"/><path d="${d}" fill="url(#hole)" stroke="#1d0a04" stroke-width=".8"/>`;
  }

  // ---- gauge ---------------------------------------------------------------------------
  const polar = (r, a) => `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`;
  const arc = (r, a, b) => `M${polar(r, a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${polar(r, b)}`;
  const A0 = -2.35, A1 = 2.35;
  function drawGauge() {
    let ticks = '';
    for (let i = 0; i <= 14; i++) { const a = A0 + (A1 - A0) * i / 14; ticks += `M${polar(i % 2 ? 36 : 33, a)}L${polar(39.5, a)}`; }
    $('dial').innerHTML = `<defs><radialGradient id="rim" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff0c0"/><stop offset=".5" stop-color="#d09c43"/><stop offset="1" stop-color="#6d4713"/></radialGradient>
      <radialGradient id="face" cx=".45" cy=".35" r=".75"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#e7d9b8"/></radialGradient></defs>
      <circle cx="50" cy="50" r="49" fill="url(#rim)"/><circle cx="50" cy="50" r="42.5" fill="url(#face)" stroke="#5d3a10"/>
      <path d="${arc(29, A0 + (A1 - A0) * 0.52, A0 + (A1 - A0) * 0.86)}" fill="none" stroke="#1a7a72" stroke-width="5" stroke-opacity=".75"/><path d="${ticks}" stroke="#2a120d" stroke-width="1.6"/>`;
  }
  let gP = -1, gV = -1;
  function gauge(P, V) {
    if (Math.abs(P - gP) > 0.004) { gP = P; $('needle').style.transform = `rotate(${(A0 + (A1 - A0) * clamp(P / 1.4, 0, 1)) * 57.2958}deg)`; }
    if (Math.abs(V - gV) > 0.004) {
      gV = V; $('store').setAttribute('d', arc(45.7, A0, A0 + (A1 - A0) * clamp(V, 0.003, 1)));
      const t = V > 0.97 ? 'Air full' : V < 0.03 ? 'No air' : `Air ${Math.round(V * 100)}%`, el = $('airText');
      if (el.textContent !== t) el.textContent = t;
    }
  }

  // ---- bellows ---------------------------------------------------------------------------
  let fh = 0, by = -1;
  function bellows(y) {
    if (Math.abs(y - by) < 0.0008) return;
    by = y;
    const f = 1 - y * 0.76;                  // folds never close completely
    $('folds').style.transform = `scaleY(${f.toFixed(4)})`;
    $('flap').style.transform = `translateY(${((1 - f) * fh).toFixed(2)}px)`;
    $('handle').setAttribute('aria-valuenow', Math.round(y * 100));
  }
  function bellowsTouch(api) {
    const el = $('bellows'); let id = null, y0 = 0, v0 = 0;
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.auto')) return;
      id = e.pointerId; el.setPointerCapture(id); y0 = e.clientY; v0 = Math.max(0, by); api.pump(v0); e.preventDefault();
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) api.pump(clamp(v0 + (e.clientY - y0) / (fh * 0.76), 0, 1)); });
    const end = e => { if (e.pointerId === id) id = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    $('handle').addEventListener('keydown', e => {
      const d = { ArrowDown: 0.25, ArrowUp: -0.25, PageDown: 1, PageUp: -1 }[e.key];
      if (d) { api.pump(clamp(Math.max(0, by) + d, 0, 1)); e.preventDefault(); e.stopPropagation(); }
    });
  }

  // ---- stops --------------------------------------------------------------------------------
  const STOPS = [
    [['bass', 'Bass', ''], ['male', 'Male', ''], ['female', 'Female', '']],
    [['trem', 'Tremolo', 'trem']],
    [['dSa', 'Drone Sa', 'drone'], ['dMa', 'Drone Ma', 'drone'], ['dPa', 'Drone Pa', 'drone']]
  ];
  const stopEl = {};
  function buildStops(api) {
    $('stops').innerHTML = STOPS.map(set => `<div class="set" style="--n:${set.length}">${set.map(([p, name, cls]) =>
      `<div class="stop ${cls}" data-p="${p}" role="slider" tabindex="0" aria-label="${name}${cls ? '' : ' reed'} stop" aria-valuemin="0" aria-valuemax="100"><b>${cls === 'drone' ? name.replace(' ', ' <span>') + '</span>' : name}</b><output></output><i></i></div>`).join('')}</div>`).join('');
    const last = {};
    for (const el of $('stops').querySelectorAll('.stop')) {
      const p = el.dataset.p; stopEl[p] = el; let id = null, y0 = 0, v0 = 0, moved = false;
      const flip = () => { const v = api.get(p); if (v > 0.01) { last[p] = v; api.set(p, 0); } else api.set(p, last[p] || 0.7); };
      el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); y0 = e.clientY; v0 = api.get(p); moved = false; });
      el.addEventListener('pointermove', e => {
        if (e.pointerId !== id) return;
        const d = e.clientY - y0; if (Math.abs(d) > 3) moved = true;
        if (moved) api.set(p, Math.round(clamp(v0 + d / 80, 0, 1) * 100) / 100);
      });
      el.addEventListener('pointerup', e => { if (e.pointerId === id) { id = null; if (!moved) flip(); } });
      el.addEventListener('pointercancel', () => { id = null; });
      el.addEventListener('keydown', e => {
        const v = api.get(p), n = { ArrowUp: v + 0.05, ArrowRight: v + 0.05, ArrowDown: v - 0.05, ArrowLeft: v - 0.05, Home: 0, End: 1 }[e.key];
        if (n !== undefined) api.set(p, Math.round(clamp(n, 0, 1) * 100) / 100); else if (e.key === 'Enter') flip(); else return;
        e.preventDefault(); e.stopPropagation();
      });
    }
  }
  function stop(p, v) {
    const el = stopEl[p]; if (!el) return;
    const n = Math.round(v * 100); el.style.setProperty('--v', v); el.setAttribute('aria-valuenow', n);
    el.querySelector('output').textContent = n ? n : 'Off';
  }

  // ---- keys -----------------------------------------------------------------------------------
  let lo = 48, hi = 89, keyEl = {}, centre = {}, whites = [], ww = 0, kw = 0;
  const whiteKeys = (a, n) => { const out = []; for (let k = a; k <= LAST && out.length < n; k++) if (!black(k)) out.push(k); return out; };
  function buildKeys(from, count) {
    whites = whiteKeys(from, count); lo = whites[0]; hi = whites[whites.length - 1];
    if (hi === 88 && count >= 25) hi = 89;
    const all = []; for (let k = lo; k <= hi; k++) all.push(k);
    const n = whites.length, bw = 0.6 / n * 100;
    $('keys').innerHTML = all.map(k => {
      if (!black(k)) return `<div class="wk" data-k="${k}"><span class="s"></span><span class="k"></span></div>`;
      const i = whites.indexOf(k - 1), lean = { 1: -0.06, 3: 0.06, 6: -0.08, 8: 0, 10: 0.08 }[k % 12];
      return `<div class="bk" data-k="${k}" style="left:${((i + 1 + lean) / n * 100 - bw / 2).toFixed(3)}%;width:${bw.toFixed(3)}%"><span class="s"></span><span class="k"></span></div>`;
    }).join('');
    keyEl = {}; for (const el of $('keys').children) keyEl[el.dataset.k] = el;
    shown.clear(); measure();
  }
  function measure() {
    const box = $('keys').getBoundingClientRect(); kw = box.width; ww = kw / whites.length;
    centre = {};
    for (let k = lo; k <= hi; k++) {
      if (!black(k)) centre[k] = (whites.indexOf(k) + 0.5) * ww;
      else centre[k] = (whites.indexOf(k - 1) + 1 + { 1: -0.06, 3: 0.06, 6: -0.08, 8: 0, 10: 0.08 }[k % 12]) * ww;
    }
    fh = $('folds').clientHeight; by = -1;
    drawJali(); buildChamber();
  }
  function keyAt(x, y) {
    const b = $('keys').getBoundingClientRect(), px = x - b.left, py = y - b.top;
    if (px < 0 || px > b.width || py < -30 || py > b.height + 60) return null;
    if (py < b.height * 0.59) for (let k = lo; k <= hi; k++) if (black(k) && Math.abs(px - centre[k]) < ww * 0.31) return k;
    return whites[clamp(Math.floor(px / ww), 0, whites.length - 1)];
  }
  function keysTouch(api) {
    const el = $('keys'), at = new Map();
    const to = (id, k) => { const was = at.get(id); if (was === k) return; if (was != null) api.up(was, 'p' + id); at.set(id, k); if (k != null) api.down(k, 'p' + id); };
    el.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); to(e.pointerId, keyAt(e.clientX, e.clientY)); });
    el.addEventListener('pointermove', e => { if (at.has(e.pointerId)) to(e.pointerId, keyAt(e.clientX, e.clientY)); });
    const end = e => { if (at.has(e.pointerId)) { to(e.pointerId, null); at.delete(e.pointerId); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  // names, scale marks and computer-key hints
  function label({ mode, sa, scale, typed }) {
    for (let k = lo; k <= hi; k++) {
      const el = keyEl[k]; if (!el) continue;
      const d = Music.mod(k - sa, 12), o = Math.floor((k - sa) / 12), w = Music.SWARA[d], s = el.firstChild;
      s.textContent = mode === 'west' ? Music.WEST[k % 12] : w[mode];
      s.lang = mode === 'bn' ? 'bn' : mode === 'hi' ? 'hi' : 'en';
      s.classList.toggle('komal', mode === 'hi' && !!w.komal); s.classList.toggle('tivra', mode === 'hi' && !!w.tivra);
      if (mode === 'west' || !o) delete s.dataset.o; else s.dataset.o = o;
      el.lastChild.textContent = typed[k] || '';
      el.classList.toggle('sa', d === 0); el.classList.toggle('out', !!scale && !scale.includes(d));
    }
  }
  const shown = new Set(), local = new Set();
  let hinted = null;
  function hint(k) { if (hinted === k) return; if (keyEl[hinted]) keyEl[hinted].classList.remove('hint'); hinted = k; if (keyEl[k]) keyEl[k].classList.add('hint'); }
  function showKeys(s) {
    const now = new Set(local);
    for (const list of s ? [s.keys, s.ghost || []] : []) for (let i = 0; i < list.length; i += 3) if (list[i + 1]) now.add(list[i]);
    for (const k of shown) if (!now.has(k)) { shown.delete(k); if (keyEl[k]) keyEl[k].classList.remove('down'); }
    for (const k of now) if (!shown.has(k)) { shown.add(k); if (keyEl[k]) keyEl[k].classList.add('down'); }
  }

  // ---- under the lid: three banks of brass reeds and the pallets over the wind holes -----------
  const ROW = [{ y: 0.035, h: 0.335, name: 'Bass' }, { y: 0.395, h: 0.255, name: 'Male' }, { y: 0.675, h: 0.165, name: 'Female' }];
  const PAL = { y: 0.865, h: 0.135 }, SPARE = 6, OCT = [-12, 0, 12];
  let cv, cx, dpr = 1, cW = 0, cH = 0, cw = 0, pan, front, glow, slide = 0, lidT = 0, drawn = '', latest = [null, 0, 0, 0];
  const reedLen = (b, m) => ROW[b].h * (0.99 - 0.46 * (m - 42) / 53);
  function buildChamber() {
    cv = $('reeds'); cx = cv.getContext('2d'); dpr = Math.min(2, window.devicePixelRatio || 1);
    cW = cv.clientWidth; cH = cv.clientHeight; if (!cW || !cH) return;
    cv.width = Math.round(cW * dpr); cv.height = Math.round(cH * dpr); cw = cW / (hi - lo + 1);
    const cols = hi - lo + 1 + SPARE * 2, make = w => { const c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = cv.height; const g = c.getContext('2d'); g.scale(dpr, dpr); return [c, g]; };
    let g; [pan, g] = make(cols * cw);
    g.fillStyle = '#2a120a'; g.fillRect(0, 0, cols * cw, cH);
    ROW.forEach((r, b) => {                  // one wind chamber per bank
      const q = g.createLinearGradient(0, r.y * cH, 0, (r.y + r.h) * cH); q.addColorStop(0, '#120604'); q.addColorStop(0.2, '#3d1c0f'); q.addColorStop(1, '#4e2716');
      g.fillStyle = q; g.fillRect(0, r.y * cH, cols * cw, r.h * cH);
      for (let i = 0; i < cols; i++) reed(g, (i + 0.5) * cw, r.y * cH + 1, cw, reedLen(b, lo - SPARE + i) * cH);
    });
    [front, g] = make(cW);
    g.fillStyle = '#180a05'; g.fillRect(0, PAL.y * cH, cW, PAL.h * cH);
    [glow, g] = make(60); glow.width = glow.height = 120; g = glow.getContext('2d');
    const q = g.createRadialGradient(60, 60, 0, 60, 60, 60); q.addColorStop(0, '#fff3cfff'); q.addColorStop(0.35, '#ffc65fb0'); q.addColorStop(1, '#ff9a2e00'); g.fillStyle = q; g.fillRect(0, 0, 120, 120);
    drawn = ''; if (lidT) chamber(...latest);   // never leave the new canvas empty for a frame
  }
  function reed(g, x, y, w, len) {
    const pw = Math.min(w * 0.74, 22), sw = pw * 0.46, tw = pw * 0.36;
    let q = g.createLinearGradient(x - pw / 2, 0, x + pw / 2, 0); q.addColorStop(0, '#7d5419'); q.addColorStop(0.3, '#e9c274'); q.addColorStop(0.65, '#b17f31'); q.addColorStop(1, '#5a390f');
    g.fillStyle = '#0006'; g.fillRect(x - pw / 2 + 1, y + 2, pw, len); g.fillStyle = q; g.fillRect(x - pw / 2, y, pw, len);
    g.fillStyle = '#0f0503'; g.fillRect(x - sw / 2, y + len * 0.2, sw, len * 0.75);
    tongue(g, x, y, tw, len, 0, 1);
    g.fillStyle = '#5a390f'; for (const d of [-1, 1]) { g.beginPath(); g.arc(x + d * pw * 0.17, y + len * 0.09, Math.max(0.9, pw * 0.08), 0, 7); g.fill(); }
  }
  function tongue(g, x, y, tw, len, bend, alpha) {
    const q = g.createLinearGradient(x - tw / 2, 0, x + tw / 2, 0); q.addColorStop(0, '#c08c38'); q.addColorStop(0.4, '#fff2c4'); q.addColorStop(1, '#a87426');
    g.globalAlpha = alpha; g.fillStyle = q; g.beginPath();
    g.moveTo(x - tw * 0.62, y + len * 0.16); g.lineTo(x + tw * 0.62, y + len * 0.16);
    g.quadraticCurveTo(x + tw / 2 + bend * 0.25, y + len * 0.6, x + tw * 0.44 + bend, y + len * 0.92); g.lineTo(x - tw * 0.44 + bend, y + len * 0.92);
    g.quadraticCurveTo(x - tw / 2 + bend * 0.25, y + len * 0.6, x - tw * 0.62, y + len * 0.16); g.fill(); g.globalAlpha = 1;
  }
  function chamber(s, open, shift, t) {
    lidT = open ? 1 : Math.max(0, lidT - 0.03);
    if (!lidT || !pan) return;
    slide += (shift - slide) * 0.16; if (Math.abs(shift - slide) < 0.002) slide = shift;
    // with no reed sounding, draw again only when something has moved
    const now = s && s.reeds.length ? '' : [slide, lo, s ? s.wind.map(w => Math.round(w * 12)) : 0, s ? [s.keys, s.ghost || []] : 0].join();
    if (now && now === drawn) return;
    drawn = now;
    const g = cx, x0 = -(SPARE + slide) * cw;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cW, cH);
    g.drawImage(pan, x0, 0, pan.width / dpr, cH);
    if (s) {
      g.globalCompositeOperation = 'lighter';
      ROW.forEach((r, b) => { g.fillStyle = `rgba(255,150,60,${(clamp(s.wind[b], 0, 1.3) * 0.07).toFixed(3)})`; g.fillRect(0, r.y * cH, cW, r.h * cH); });
      for (let i = 0; i < s.reeds.length; i += 3) {
        const b = s.reeds[i]; if (b > 2) continue;
        const m = s.reeds[i + 1] - OCT[b], a = clamp(s.reeds[i + 2], 0, 1.2), x = (m - slide - lo + 0.5) * cw, y = ROW[b].y * cH + 1, len = reedLen(b, m) * cH;
        g.globalAlpha = a * 0.5; g.drawImage(glow, x - cw * 1.2, y + len * 0.2, cw * 2.4, len * 0.95);
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < s.reeds.length; i += 3) {
        const b = s.reeds[i]; if (b > 2) continue;
        const m = s.reeds[i + 1] - OCT[b], a = clamp(s.reeds[i + 2], 0, 1.2), x = (m - slide - lo + 0.5) * cw, y = ROW[b].y * cH + 1, len = reedLen(b, m) * cH, tw = Math.min(cw * 0.74, 22) * 0.36;
        const amp = a * Math.min(5, cw * 0.2);
        for (const q of [-1, -0.5, 0.5, 1]) tongue(g, x, y, tw, len, q * amp * (0.8 + 0.2 * Math.sin(t * 0.03 + m)), 0.34);
      }
    }
    g.drawImage(front, 0, 0, cW, cH);
    const py = PAL.y * cH, ph = PAL.h * cH, open1 = {};
    if (s) for (const list of [s.keys, s.ghost || []]) for (let i = 0; i < list.length; i += 3) open1[list[i]] = Math.max(open1[list[i]] || 0, list[i + 2]);
    for (let k = lo; k <= hi; k++) {         // key lever, then its pallet
      const x = (k - lo + 0.5) * cw, kx = centre[k], o = open1[k] || 0, w = cw * 0.74;
      g.strokeStyle = '#a9713c'; g.lineWidth = Math.max(2, cw * 0.17); g.beginPath(); g.moveTo(x, py + ph * 0.5); g.lineTo(kx, cH); g.stroke();
      if (o > 0.02) { g.fillStyle = `rgba(255,190,90,${(0.85 * o).toFixed(2)})`; g.fillRect(x - w / 2, py + ph * 0.12, w, ph * 0.62); }
      const d = o * ph * 0.42;
      g.fillStyle = '#0007'; g.fillRect(x - w / 2 + 1, py + 2 + ph * 0.05, w, ph * 0.62);
      g.fillStyle = o > 0.02 ? '#d9a066' : '#b57b45'; g.fillRect(x - w / 2, py + ph * 0.05 - d, w, ph * 0.6); g.fillStyle = '#ffe0ad'; g.fillRect(x - w / 2, py + ph * 0.05 - d, w, 1.2);
      g.fillStyle = '#c9203a'; g.fillRect(x - w / 2, py + ph * 0.58 - d, w, 2);
    }
    g.font = '600 13px Anek, "Nirmala UI", sans-serif'; g.textBaseline = 'middle';
    ROW.forEach((r, b) => { const tx = `${r.name} reeds`, w = g.measureText(tx).width + 14; g.fillStyle = '#1a0705e0'; g.fillRect(4, r.y * cH + 3, w, 19); g.fillStyle = '#fbe6ae'; g.fillText(tx, 11, r.y * cH + 13.5); });
  }

  // where on the felt strip a (possibly fractional) key number lies
  function feltX(k) { const a = Math.floor(k), f = k - a; if (k < lo - 0.5 || k > hi + 0.5) return null; const p = centre[clamp(a, lo, hi)], q = centre[clamp(a + 1, lo, hi)]; return p + (q - p) * f; }

  function init(api) {
    drawGauge(); gauge(1, 1); buildStops(api); bellowsTouch(api); keysTouch(api);
    (window.requestIdleCallback || setTimeout)(materials);
  }
  function frame(s, open, shift, t) {
    showKeys(s);
    if (s) { bellows(s.y); gauge(s.P, s.V); } else bellows(0);
    latest = [s, open, shift, t]; chamber(s, open, shift, t);
  }
  return { init, frame, buildKeys, measure, label, stop, hint, local, feltX, black, flower, arc, get lo() { return lo; }, get hi() { return hi; }, FIRST, LAST };
})();
