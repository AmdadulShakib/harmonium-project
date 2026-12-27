/*
 * "Inside the box": a side view of one key and everything behind it. All motion
 * comes from the sound core's own state, so the drawing shows what is really
 * making the sound. The key and the bellows flap can be worked here too.
 */
const Mechanism = (() => {
  'use strict';
  const svg = document.getElementById('mech'), $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const HOLES = [404, 474, 544], REED = [58, 48, 38];
  const HINGE = [914, 404], LONG = 262;      // the feeder flap turns about its lower edge
  const flapAngle = y => 0.62 - y * 0.5;     // radians from upright, open to shut
  const wood = 'fill="#b8743d" stroke="#5a2c12" stroke-width="2"', dark = 'fill="#8a4f28" stroke="#4a220d" stroke-width="2"';
  let seen = false, api = null, key = 60, frameNo = 0;

  const spring = (x, y0, y1, w, n) => { let d = `M${x} ${y0}`; for (let i = 1; i < n * 2; i++) d += `L${x + (i % 2 ? w : -w)} ${y0 + (y1 - y0) * i / (n * 2)}`; return d + `L${x} ${y1}`; };

  function build() {
    const jaliBars = Array.from({ length: 11 }, (_, i) => `<rect x="${300 + i * 54}" y="96" width="34" height="14" rx="2" ${wood}/>`).join('');
    svg.innerHTML = `
      <defs>
        <linearGradient id="mBrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdeebd"/><stop offset=".5" stop-color="#d39f45"/><stop offset="1" stop-color="#7d5419"/></linearGradient>
        <linearGradient id="mIvory" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#d8c9a6"/></linearGradient>
        <pattern id="mCloth" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#a81a2b"/><path d="${Instrument.flower(11, 11, 6, 1.5, 7, 2.4)}" fill="#eebf5b"/></pattern>
      </defs>
      <rect x="66" y="222" width="832" height="190" fill="#160805"/>
      <path id="mWind" fill="#9fdcd4"/>
      <g id="mChambers"></g>
      <g id="mFeeder"></g>
      <rect x="60" y="222" width="16" height="190" ${wood}/><rect x="60" y="404" width="856" height="16" ${wood}/>
      <rect x="898" y="96" width="16" height="222" ${wood}/><rect x="898" y="362" width="16" height="58" ${wood}/>
      <g id="mCheck"><rect x="886" y="314" width="6" height="52" rx="2" fill="#e8c79a" stroke="#5a2c12"/></g>
      <g id="mSprings" fill="none" stroke="#d8dcd6" stroke-width="3"><path id="mS1"/><path id="mS2"/></g>
      <path id="mFolds" fill="none" stroke="#c9203a" stroke-width="5" stroke-linejoin="round"/>
      <rect id="mBoard" x="330" width="500" height="13" ${dark}/>
      <g id="mBoardTop">
        <path d="M330 214H${HOLES[0] - 14}V230H330Z M${HOLES[0] + 14} 214H${HOLES[1] - 14}V230H${HOLES[0] + 14}Z M${HOLES[1] + 14} 214H${HOLES[2] - 14}V230H${HOLES[1] + 14}Z M${HOLES[2] + 14} 214H898V230H${HOLES[2] + 14}Z" ${wood}/>
      </g>
      ${jaliBars}
      <g id="mReeds"></g>
      <path id="mCoil" fill="none" stroke="#d8dcd6" stroke-width="2.5"/>
      <path d="M292 214L306 186L320 214Z" ${dark}/>
      <g id="mKey" class="grab">
        <rect x="34" y="150" width="580" height="60" fill="#0000"/>
        <rect x="40" y="168" width="566" height="18" rx="2" ${wood}/>
        <rect x="36" y="156" width="196" height="15" rx="3" fill="url(#mIvory)" stroke="#8b7855"/>
        <rect x="380" y="186" width="188" height="13" ${dark}/><rect x="380" y="199" width="188" height="6" rx="2" fill="#d3202f"/>
      </g>
      <circle cx="306" cy="178" r="5" fill="url(#mBrass)" stroke="#5a390f"/>
      <g id="mStops"></g>
      <g id="mAir" fill="#c9f2ec"></g>
      <g id="mLabels">
        <text x="44" y="138" id="mKeyName">Key</text>
        <text x="600" y="78">Air leaves through the fretwork lid</text>
        <text x="632" y="172">Pallet, held shut by a spring</text><path d="M626 168L584 192" stroke="#f8f0de" stroke-width="1.5"/>
        <text x="640" y="262">Brass reeds</text><path d="M634 257L588 245" stroke="#f8f0de" stroke-width="1.5"/>
        <text x="96" y="262">Stops</text>
        <text x="640" y="346" id="mResName">Reservoir</text>
        <text x="96" y="394" class="soft">Springs push up</text><path d="M222 389L404 389" stroke="#d9bf9b" stroke-width="1.5" stroke-dasharray="3 4"/>
        <text x="1012" y="452" id="mFlapName">Bellows</text>
        <text x="782" y="446" class="soft">One-way valve</text><path d="M838 430L886 368" stroke="#d9bf9b" stroke-width="1.5"/>
      </g>`;
    $('mChambers').innerHTML = HOLES.map((x, i) => `<rect id="mC${i}" x="${x - 33}" y="230" width="66" height="58" fill="#9fdcd4" fill-opacity="0"/><path d="M${x - 35} 230V290M${x + 35} 230V290" stroke="#5a2c12" stroke-width="5"/>`).join('');
    $('mReeds').innerHTML = HOLES.map((x, i) => `<path d="M${x - 30} 232h12v7h-12z" fill="url(#mBrass)" stroke="#5a390f"/><path id="mR${i}" fill="none" stroke="#f3cc78" stroke-width="4" stroke-linecap="round"/><path id="mRb${i}" fill="#f3cc78" fill-opacity=".28"/>`).join('');
    $('mStops').innerHTML = HOLES.map((x, i) => `<path id="mRod${i}" stroke="url(#mBrass)" stroke-width="5"/><path id="mRodL${i}" stroke="#dba94e" stroke-width="4" fill="none"/><circle id="mKnob${i}" r="10" fill="url(#mIvory)" stroke="#6d5a3a"/><g id="mV${i}"><rect x="${x - 32}" y="287" width="64" height="6" rx="2" fill="#e8c79a" stroke="#5a2c12"/></g>`).join('');
  }

  // ---- air: a few hundred dots carried along three routes ----
  const dots = [];
  function emit(kind, n, more) { for (let i = 0; i < n; i++) if (dots.length < 170) dots.push(Object.assign({ kind, t: 0, j: (Math.random() - 0.5), q: Math.random() }, more)); }
  const along = (pts, t) => { const f = clamp(t, 0, 0.9999) * (pts.length - 1), i = f | 0, u = f - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u]; };
  let owe = [0, 0, 0];
  function air(s, dt, tilt, boardY, ang) {
    const inn = Math.max(0, -s.vel), out = Math.max(0, s.vel), open = keyOpen(s);
    owe[0] += inn * dt * 26; owe[1] += out * dt * 30; owe[2] += open * clamp(s.P, 0, 1.4) * dt * 34;
    for (let i = 0; i < 3; i++) { const n = owe[i] | 0; owe[i] -= n; if (n && i < 2) emit(i, n); else if (n) for (let k = 0; k < n; k++) { const on = [0, 1, 2].filter(b => s.wind[b] > 0.05); if (on.length) emit(2, 1, { b: on[Math.random() * on.length | 0] }); } }
    const mid = ang * 0.5, fx = HINGE[0] + Math.sin(ang) * LONG * 0.62, fy = HINGE[1] - Math.cos(ang) * LONG * 0.62, ix = HINGE[0] + Math.sin(mid) * 92 + 6, iy = HINGE[1] - Math.cos(mid) * 92;
    let h = '';
    for (let i = dots.length - 1; i >= 0; i--) {
      const d = dots[i]; let pts;
      if (d.kind === 0) { d.t += dt * 1.5; pts = [[fx + 90, fy - 30 + d.j * 60], [fx + 10, fy + d.j * 24], [ix + 14, iy - 40 + d.j * 60]]; }
      else if (d.kind === 1) { d.t += dt * (0.9 + out); pts = [[ix + 20, iy - 50 + d.j * 70], [914, 340 + d.j * 26], [860, 340 + d.j * 30], [600 + d.j * 420, 318 + d.q * 24]]; }
      else { d.t += dt * (0.55 + 0.4 * s.P); const x = HOLES[d.b]; pts = [[x + d.j * 260, 326 + d.q * 14], [x + d.j * 40, 298], [x + d.j * 34, 262], [x + d.j * 16, 226], [x + d.j * 60 + 20, 208 - tilt * 60], [x + d.j * 160 + 60, 140], [x + d.j * 220 + 60, 62], [x + d.j * 260 + 70, 24]]; }
      if (d.t >= 1) { dots.splice(i, 1); continue; }
      const [x, y] = along(pts, d.t), a = Math.min(1, d.t * 6, (1 - d.t) * 4);
      h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.7" opacity="${(a * 0.85).toFixed(2)}"/>`;
    }
    $('mAir').innerHTML = h;
  }

  const keyOpen = s => { let o = 0; for (let i = 0; i < s.keys.length; i += 3) if (s.keys[i] === key) o = s.keys[i + 2]; return o; };
  let tilt = 0, amps = [0, 0, 0], last = 0;
  function frame(s, t, shift) {
    if (!seen) return;
    const dt = clamp((t - last) / 1000, 0.001, 0.05); last = t; frameNo++;
    if (!s) s = { P: 1, V: 1, y: 0, vel: 0, wind: [0.6, 0.8, 0.5], keys: [], reeds: [] };
    // show the key pressed last, or stay on the one that was shown
    let pressed = false; for (let i = 0; i < s.keys.length; i += 3) if (s.keys[i] === key && s.keys[i + 1]) pressed = true;
    if (!pressed) for (let i = 0; i < s.keys.length; i += 3) if (s.keys[i + 1]) { key = s.keys[i]; pressed = true; break; }
    const o = keyOpen(s);
    tilt += (o - tilt) * Math.min(1, dt * 30);
    $('mKey').setAttribute('transform', `rotate(${(-3.1 * tilt).toFixed(2)} 306 178)`);
    const rear = 168 - Math.sin(0.0541 * tilt) * 286;
    $('mCoil').setAttribute('d', spring(592, 112, rear, 8, 4));
    // reservoir board rides on its springs
    const by = 336 + s.V * 42, z = [[330, 296], [318, 296 + (by - 296) * 0.25], [338, 296 + (by - 296) * 0.5], [318, 296 + (by - 296) * 0.75], [330, by]];
    $('mBoard').setAttribute('y', by); $('mS1').setAttribute('d', spring(430, by + 13, 404, 11, 3)); $('mS2').setAttribute('d', spring(730, by + 13, 404, 11, 3));
    $('mFolds').setAttribute('d', `M${z.map(p => p.join(' ')).join('L')}M${z.map(p => (1160 - p[0]) + ' ' + p[1]).join('L')}`);
    $('mWind').setAttribute('d', `M330 292H898V366H830V${by}H330Z`); $('mWind').setAttribute('fill-opacity', (0.05 + 0.32 * clamp(s.P, 0, 1.3)).toFixed(3));
    // feeder bellows: a cloth fan between the back wall and the flap
    const ang = flapAngle(s.y), pt = (a, r) => `${(HINGE[0] + Math.sin(a) * r).toFixed(1)} ${(HINGE[1] - Math.cos(a) * r).toFixed(1)}`;
    let edge = ''; const N = 8; for (let i = 0; i <= N; i++) edge += `L${pt(ang * i / N, i % 2 ? LONG - 34 + 18 * (1 - ang / 0.62) : LONG - 6)}`;
    let ribs = ''; for (let i = 1; i < N; i++) ribs += `M${HINGE.join(' ')}L${pt(ang * i / N, i % 2 ? LONG - 34 : LONG - 6)}`;
    $('mFeeder').innerHTML = `<path d="M${HINGE.join(' ')}${edge}Z" fill="url(#mCloth)" stroke="#5c0f19" stroke-width="2"/><path d="${ribs}" stroke="#5c0f19" stroke-width="2" stroke-opacity=".8"/>
      <g class="grab" id="mFlap" transform="rotate(${(ang * 57.2958).toFixed(2)} ${HINGE.join(' ')})"><rect x="${HINGE[0] - 2}" y="${HINGE[1] - LONG}" width="16" height="${LONG}" rx="3" ${wood}/><rect x="${HINGE[0] - 3}" y="${HINGE[1] - LONG * 0.74}" width="18" height="58" fill="#160805"/>
      <g transform="rotate(${(-clamp(-s.vel * 14, 0, 34)).toFixed(1)} ${HINGE[0] - 4} ${HINGE[1] - LONG * 0.74})"><rect x="${HINGE[0] - 8}" y="${HINGE[1] - LONG * 0.74 - 2}" width="6" height="64" rx="2" fill="#e8c79a" stroke="#5a2c12"/></g>
      <rect x="${HINGE[0] + 14}" y="${HINGE[1] - LONG + 14}" width="26" height="12" rx="6" fill="url(#mBrass)" stroke="#5a390f"/></g>`;
    $('mCheck').setAttribute('transform', `rotate(${clamp(s.vel * 13, 0, 36).toFixed(1)} 889 316)`);
    // stops, chambers, reeds (the swing is slowed down so it can be seen)
    const P = Engine.params, st = [P.bass, P.male, P.female], want = [0, 0, 0];
    for (let i = 0; i < s.reeds.length; i += 3) if (s.reeds[i] < 3 && s.reeds[i + 1] === key + shift + [-12, 0, 12][s.reeds[i]]) want[s.reeds[i]] = s.reeds[i + 2];
    for (let i = 0; i < 3; i++) {
      const x = HOLES[i], v = st[i], ry = 304 + i * 13, kx = 44 - v * 26;
      $('mC' + i).setAttribute('fill-opacity', (clamp(s.wind[i], 0, 1.3) * 0.4).toFixed(3));
      $('mV' + i).setAttribute('transform', `rotate(${(v * 40).toFixed(1)} ${x - 32} 290)`);
      $('mRod' + i).setAttribute('d', `M${kx} ${ry}L${x - 50 - v * 20} ${ry + 0.01}`); $('mRodL' + i).setAttribute('d', `M${x - 50 - v * 20} ${ry}L${x - 14} ${290 + v * 14}`);
      $('mKnob' + i).setAttribute('cx', kx); $('mKnob' + i).setAttribute('cy', ry);
      amps[i] += (want[i] - amps[i]) * Math.min(1, dt * 18);
      const a = amps[i], swing = a * 13 * Math.sin(t * 0.001 * 6.283 * (5 + i * 2.6)), L = REED[i], x0 = x - 22;
      const tip = q => `M${x0} 236Q${x0 + L * 0.55} ${236 + q * 0.25} ${x0 + L} ${239 + q}`;
      $('mR' + i).setAttribute('d', tip(swing));
      $('mRb' + i).setAttribute('d', a > 0.03 ? `M${x0} 236Q${x0 + L * 0.55} ${236 - a * 3} ${x0 + L} ${239 - a * 13}L${x0 + L} ${239 + a * 13}Q${x0 + L * 0.55} ${236 + a * 3} ${x0} 236Z` : 'M0 0');
    }
    air(s, dt, tilt, by, ang);
    if (frameNo % 6 === 0) {
      const d = Music.mod(key - Music.saKey(P.sa), 12);
      $('mKeyName').textContent = `Key: ${Music.SWARA[d].en}, sounds ${Music.WEST[Music.mod(key + shift, 12)]}`;
      $('mResName').textContent = `Reservoir, ${Math.round(s.V * 100)}% full`;
      $('mFlapName').textContent = s.vel > 0.05 ? 'Bellows, pushing' : s.vel < -0.05 ? 'Bellows, drawing in' : 'Bellows';
    }
  }

  function init(a) {
    api = a; build();
    new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe(svg);
    let id = null, what = '', y0 = 0;
    const at = e => { const r = svg.getBoundingClientRect(), k = 1200 / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
    const pull = e => { const [x, y] = at(e), ang = Math.atan2(x - HINGE[0], HINGE[1] - y); api.pump(clamp((0.62 - (ang - y0)) / 0.5, 0, 1)); };
    svg.addEventListener('pointerdown', e => {
      const key1 = e.target.closest('#mKey'), flap = e.target.closest('#mFlap');
      if (!key1 && !flap) return;
      e.preventDefault(); id = e.pointerId; svg.setPointerCapture(id);
      if (key1) { what = 'key'; api.down(key, 'mech'); }
      else { what = 'flap'; const [x, y] = at(e), s = Engine.state; y0 = Math.atan2(x - HINGE[0], HINGE[1] - y) - flapAngle(s ? s.y : 0); pull(e); }
    });
    svg.addEventListener('pointermove', e => { if (e.pointerId === id && what === 'flap') pull(e); });
    const end = e => { if (e.pointerId !== id) return; if (what === 'key') api.up(key, 'mech'); id = null; what = ''; };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  }
  return { init, frame };
})();
