/*
 * Harmonium sound engine.
 *
 * Plain DSP with no browser APIs, so the same code runs in the AudioWorklet, in
 * the ScriptProcessor fallback, in the WAV exporter and in Node.
 *
 * The signal path follows the air through a real box:
 *   bellows -> reservoir -> stop valves -> reed chambers -> pallets -> reeds -> case -> room
 *
 * Harmonic levels, attack, release and the case response were fitted to a
 * recording of a real Indian harmonium. No recorded samples are used.
 */
function HarmoniumCore(SR, seed) {
  'use strict';

  const TAU = Math.PI * 2;
  const CB = 64, DT = CB / SR;               // control block, about 1.3 ms
  const KLO = 48, KHI = 89, KN = KHI - KLO + 1; // the 42 keys, C3 to F5
  const RLO = 30, RHI = 108, RN = RHI - RLO + 1; // every reed the banks and scale changer can reach
  const NR = RN * 3 + 3;                     // bass, male and female banks, then three drone reeds
  const BANK_OCT = [-12, 0, 12];
  const BANK_KEY = ['bass', 'male', 'female'];
  const DRONE_KEY = ['dSa', 'dMa', 'dPa'], DRONE_DEG = [0, 5, 7];
  const T = HarmoniumCore.tables || (HarmoniumCore.tables = buildTables());

  // ---- settings the page can change -----------------------------------------
  const p = {
    vol: 0.8, bass: 0.45, male: 0.8, female: 0.3, trem: 0, dSa: 0, dMa: 0, dPa: 0,
    coupler: 0, shift: 0, sa: 0, a4: 440, just: 0, sustain: 0, auto: 1, lid: 0, noise: 0.5,
    room: 2, wet: 0.18,
    tan: 0, tanVol: 0.5, tanRate: 62, tanFirst: 7,
    taal: 0, taalVol: 0.6, bpm: 80, theka: [['Dha'], ['Dhin'], ['Dhin'], ['Dha']]
  };

  // ---- random numbers (seeded, so every run is the same instrument) ----------
  let rs = (seed || 20261) >>> 0;
  function rnd() {
    rs = (rs + 0x6D2B79F5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  let ns = 22222;
  function white() { ns = (Math.imul(ns, 196314165) + 907633515) | 0; return ns / 2147483648; }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---- reed wavetables --------------------------------------------------------
  // A free reed swings through a slot in its brass plate. Air passes when the
  // tongue is above the slot, is cut off inside it, and passes again below: two
  // unequal puffs per swing, which is why the second harmonic is so strong. A
  // small swing never gets through the slot, so soft notes are rounder.
  function buildTables() {
    const N = 2048, TN = 2048, SWINGS = [0.3, 0.7, 1.15, 1.6, 2.0, 2.4];
    const MIPS = [480, 340, 240, 170, 120, 85, 60, 42, 30, 21, 14, 9, 6, 3];
    // rest height above the slot, share of air passed below it, softness of the edges
    const VOICINGS = [[0.3, 0.5, 0.1], [0.44, 0.4, 0.085], [0.17, 0.62, 0.115]];
    const co = new Float64Array(N), si = new Float64Array(N);
    for (let i = 0; i < N; i++) { co[i] = Math.cos(TAU * i / N); si[i] = Math.sin(TAU * i / N); }
    const re = new Float64Array(N), im = new Float64Array(N), a = new Float64Array(TN), b = new Float64Array(TN);
    const sets = VOICINGS.map(([rest, under, w0]) => SWINGS.map(sw => {
      const soft = x => { const z = x / w0; return z > 30 ? x : z < -30 ? 0 : w0 * Math.log1p(Math.exp(z)); };
      for (let i = 0; i < N; i++) { const x = rest + sw * si[i]; re[i] = soft(x) + under * soft(-1 - x); im[i] = 0; }
      fft(re, im, co, si);
      const hr = new Float64Array(481), hi = new Float64Array(481);
      let e = 0;
      for (let n = 1; n <= 480; n++) {       // sound pressure follows the change of flow
        const g = Math.pow(n, 1.62) / N;
        hr[n] = -im[n] * g; hi[n] = re[n] * g;
        if (n < 40) e += hr[n] * hr[n] + hi[n] * hi[n];
      }
      const k = 1 / Math.sqrt(2 * e);
      return MIPS.map(top => {
        a.fill(0); b.fill(0);
        for (let n = 1; n <= top; n++) {
          const w = k * (n > top * 0.8 ? 0.5 + 0.5 * Math.cos(Math.PI * (n - top * 0.8) / (top * 0.2 + 1)) : 1);
          a[n] = a[TN - n] = hr[n] * w; b[n] = -hi[n] * w; b[TN - n] = hi[n] * w;
        }
        fft(a, b, co, si);
        const out = new Float32Array(TN + 1);
        for (let i = 0; i < TN; i++) out[i] = a[i];
        out[TN] = out[0];
        return out;
      });
    }));
    return { TN, MIPS, sets, levels: SWINGS.length };
  }

  function fft(re, im, co, si) {             // radix 2, in place, with shared twiddles
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, st = n / len;
      for (let k = 0; k < h; k++) {
        const c = co[k * st], s = -si[k * st];
        for (let i = k; i < n; i += len) {
          const q = i + h, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
          re[q] = re[i] - x; im[q] = im[i] - y; re[i] += x; im[i] += y;
        }
      }
    }
  }

  // ---- the reeds --------------------------------------------------------------
  const ph = new Float64Array(NR), amp = new Float64Array(NR), gl = new Float64Array(NR), gr = new Float64Array(NR);
  const lpz = new Float64Array(NR), flA = new Float64Array(NR), flP = new Float64Array(NR);
  const det = new Float64Array(NR), lvl = new Float64Array(NR), voicing = new Uint8Array(NR);
  for (let r = 0; r < NR; r++) {
    ph[r] = rnd() * T.TN;
    const bank = r < RN * 3 ? (r / RN) | 0 : 3;
    det[r] = (rnd() - 0.5) * 3 + [-1.1, 0, 1.6, 2.2][bank]; // cents; no tuner leaves two reeds identical
    lvl[r] = 0.92 + rnd() * 0.16; voicing[r] = rnd() * 3;
  }
  const JUST = [0, 11.73, 3.91, 15.64, -13.69, -1.96, -9.78, 1.96, 13.69, -15.64, -3.91, -11.73];
  const saNote = () => 60 + p.sa + p.shift;
  function freqOf(m) {
    let c = 0;
    if (p.just) c = JUST[(((m - saNote()) % 12) + 12) % 12];
    return p.a4 * Math.pow(2, (m - 69) / 12 + c / 1200);
  }
  const droneNote = d => 43 + ((((saNote() - 43) % 12) + 12) % 12) + DRONE_DEG[d];

  const TH = 0.07;                           // least pressure that makes a reed speak
  const swingFor = d => d > TH ? Math.pow((d - TH) / (1 - TH), 0.65) : 0;
  let use = 0;                               // air the reeds took in the last block

  function reed(r, m, drive, gate, gain, cut, take, L, R) {
    const aT = Math.min(1.25, swingFor(drive));
    let a = amp[r];
    if (aT === 0 && a < 2e-4) { amp[r] = gl[r] = gr[r] = 0; return false; }
    const f = freqOf(m);
    if (aT > a) {                            // the swing builds up over many cycles, low reeds slowest
      if (a < aT * 0.05) a = aT * 0.05;
      a = Math.min(aT, a + a * (1 - a / aT) * clamp(drive, 0.35, 1.3) * DT / (0.005 + 1.2 / f));
    } else a += (aT - a) * Math.min(1, DT / (0.004 + 1.6 / f));
    amp[r] = a;
    flA[r] += (white() - flA[r]) * DT * 9; flP[r] += (white() - flP[r]) * DT * 7;
    // a reed starts a little flat and settles; hard pumping and a closing pallet also pull it down
    const lag = aT > 0 ? 1 - a / aT : 0;
    const cents = det[r] + flP[r] * 9 - 14 * lag * lag - 5 * Math.max(0, drive - 1) - 9 * (1 - gate);
    const inc = f * Math.pow(2, cents / 1200) / SR * T.TN;
    const lim = 0.46 * SR / f;
    let mip = 0; while (T.MIPS[mip] > lim && mip < T.MIPS.length - 1) mip++;
    const lp = clamp(a / 1.2, 0, 1) * (T.levels - 1.001), li = lp | 0, lf = lp - li;
    const set = T.sets[voicing[r]], A = set[li][mip], B = set[li + 1][mip];
    const g = Math.pow(a, 1.5) * lvl[r] * gain * Math.pow(2, (m - 60) / 48) * (1 + flA[r] * 0.5);
    const pan = clamp((m - 66) / 90, -0.26, 0.26);
    const g1l = g * (1 - pan), g1r = g * (1 + pan);
    let ql = gl[r], qr = gr[r], x = ph[r], z = lpz[r];
    const dl = (g1l - ql) / CB, dr = (g1r - qr) / CB, TN = T.TN;
    for (let i = 0; i < CB; i++) {
      x += inc; if (x >= TN) x -= TN;
      const k = x | 0, fr = x - k;
      const u = A[k] + (A[k + 1] - A[k]) * fr, v = B[k] + (B[k + 1] - B[k]) * fr;
      z += cut * (u + (v - u) * lf - z);
      ql += dl; qr += dr;
      L[i] += z * ql; R[i] += z * qr;
    }
    ph[r] = x; lpz[r] = z; gl[r] = g1l; gr[r] = g1r;
    use += take * a * Math.pow(2, (60 - m) / 36);
    return true;
  }
  const poleFor = hz => 1 - Math.exp(-TAU * hz / SR);
  const CUT = [poleFor(3400), poleFor(9000), poleFor(9500), poleFor(5000)];
  const BANK_GAIN = [1.05, 1, 0.72], BANK_AIR = [0.046, 0.031, 0.018];

  // ---- bellows, reservoir and wind --------------------------------------------
  const FEED = 0.5;                          // one full push fills this much of the reservoir
  let y = 0, yT = 0, V = 1, P = 0, boost = 0, manual = 0, push = 0, vel = 0;
  let hand = 0, hPos = 0, hDur = 1, hFrom = 0, hTo = 1, gust = 0, tremPh = 0, tremD = 0;
  const wind = [0, 0, 0], stopV = [0, 0, 0], drV = [0, 0, 0];

  function bellows() {
    let next = y;
    if (manual > 0 || !p.auto) {             // the player's hand
      if (push === 1) next = Math.min(1, y + DT * 2.3);
      else if (push === 2) { next = Math.max(0, y - DT * 3); if (next === 0) push = 0; }
      else next = y + clamp((yT - y) * Math.min(1, DT / 0.018), -9 * DT, 9 * DT);
      if (push !== 1) manual -= DT;
      hand = 0;
    } else {                                 // automatic hand: pumps only as hard as the music needs
      if (hand === 0 && V < (use > 0.002 ? 0.8 : 0.6)) {
        hand = y > 0.6 ? 2 : 1;
        startStroke();
      }
      if (hand) {
        hPos += DT / hDur;
        const e = hPos < 1 ? 0.5 - 0.5 * Math.cos(Math.PI * hPos) : 1;
        next = hFrom + (hTo - hFrom) * e;
        if (hand === 1 && V > 0.99 && hPos < 1) hPos = 1;
        if (hPos >= 1) {
          if (hand === 1) { hand = 2; startStroke(); }
          else if (V < 0.86 && use > 0.002) { hand = 1; startStroke(); }
          else hand = 0;
        }
      }
    }
    const was = vel;
    vel = (next - y) / DT; y = next;
    if (was > 0.15 && vel < -0.05) thud('flap', 0.6);
    if (was < -0.15 && vel > 0.05) thud('flap', 0.4);
    const into = Math.max(0, vel) * FEED;
    // the automatic hand never lets the box run dry; a real player can
    const out = p.auto && manual <= 0 ? use * Math.min(1, V / 0.55) : use + 0.006;
    V = clamp(V + (into - out) * DT, 0, 1);
    boost += (into * 0.24 - boost) * Math.min(1, DT / 0.045);
    gust += (white() - gust) * DT * 30;
    const spring = (0.8 + 0.2 * V) * (1 - Math.exp(-V / 0.07));
    P += ((spring + boost * Math.min(1, V * 12)) * (1 + gust * 0.05) - P) * Math.min(1, DT / 0.022);
    if (P < 1e-4) P = 0;
  }
  function startStroke() {
    hPos = 0; hFrom = y;
    if (hand === 1) { hTo = 0.86 + rnd() * 0.1; hDur = clamp(0.55 * (hTo - hFrom) * FEED / Math.max(use, 0.05), 0.3, 1.15); }
    else { hTo = rnd() * 0.05; hDur = clamp((0.34 + (y - hTo) * 0.22) * clamp(1.25 - use, 0.55, 1), 0.24, 0.6); }
  }

  // ---- keys and pallets --------------------------------------------------------
  const held = new Uint8Array(KN), pal = new Float64Array(KN), down = new Uint8Array(KN);
  function wanted(i) {
    if (held[i]) return 1;
    const j = i - p.coupler;                 // the coupler pulls the key an octave away as well
    return p.coupler && j >= 0 && j < KN && held[j] ? 1 : 0;
  }
  function moveKeys() {
    for (let i = 0; i < KN; i++) {
      const w = wanted(i);
      if (w !== down[i]) { down[i] = w; thud(w ? 'press' : 'lift', 0.7 + rnd() * 0.3, i); }
      if (w) pal[i] += (1 - pal[i]) * Math.min(1, DT / 0.005);
      else if (pal[i] > 0) {
        pal[i] *= p.sustain > 0.02 ? Math.exp(-5.2 * DT / p.sustain) : 1 - Math.min(1, DT / 0.007);
        if (pal[i] < (p.sustain > 0.02 ? 0.05 : 0.01)) pal[i] = 0;
      }
    }
  }

  // ---- short struck sounds: tabla, metronome, key and valve noise ---------------
  const HM = 72, HB = 14;
  const hx = new Float64Array(HM), hy = new Float64Array(HM), hc = new Float64Array(HM), hs = new Float64Array(HM);
  const hr = new Float64Array(HM), hl = new Float64Array(HM), hrG = new Float64Array(HM), hf = new Float64Array(HM);
  const hg = new Float64Array(HM), ht = new Float64Array(HM), hq = new Float64Array(HM), hbus = new Uint8Array(HM);
  const bx = Array.from({ length: HB }, () => ({ on: false, g: 0, d: 0, a1: 0, a2: 0, b: 0, z1: 0, z2: 0, l: 0, r: 0, bus: 0 }));
  let hi = 0, bi = 0;
  function tone(bus, f, a, t60, pan, glide, gt) {
    let k = -1;
    for (let n = 0; n < HM; n++) { const j = (hi + n) % HM; if (hr[j] === 0) { k = j; break; } }
    if (k < 0) k = hi;
    hi = (k + 1) % HM;
    hr[k] = Math.exp(-6.91 / (t60 * SR)); hx[k] = a; hy[k] = 0; hbus[k] = bus;
    hl[k] = 1 - (pan || 0); hrG[k] = 1 + (pan || 0);
    hf[k] = f; hg[k] = glide || 0; hq[k] = gt || 0.05; ht[k] = 0;
    const w = TAU * f * (1 + hg[k]) / SR; hc[k] = Math.cos(w) * hr[k]; hs[k] = Math.sin(w) * hr[k];
  }
  function burst(bus, f, q, a, t60, pan) {
    const b = bx[bi]; bi = (bi + 1) % HB;
    const w = TAU * Math.min(f, SR * 0.45) / SR, al = Math.sin(w) / (2 * q), n = 1 / (1 + al);
    b.a1 = -2 * Math.cos(w) * n; b.a2 = (1 - al) * n; b.b = al * n; b.z1 = b.z2 = 0;
    b.g = a; b.d = Math.exp(-6.91 / (t60 * SR)); b.l = 1 - (pan || 0); b.r = 1 + (pan || 0); b.bus = bus; b.on = true;
  }
  function struck(L, R, bus) {
    for (let k = 0; k < HM; k++) {
      if (hr[k] === 0 || hbus[k] !== bus) continue;
      if (hg[k]) {
        ht[k] += DT;
        const w = TAU * hf[k] * (1 + hg[k] * Math.exp(-ht[k] / hq[k])) / SR;
        hc[k] = Math.cos(w) * hr[k]; hs[k] = Math.sin(w) * hr[k];
      }
      let x = hx[k], v = hy[k]; const c = hc[k], s = hs[k], l = hl[k], r = hrG[k];
      for (let i = 0; i < CB; i++) { const nx = x * c - v * s; v = x * s + v * c; x = nx; L[i] += v * l; R[i] += v * r; }
      hx[k] = x; hy[k] = v;
      if (x * x + v * v < 1e-11) hr[k] = 0;
    }
    for (const b of bx) {
      if (!b.on || b.bus !== bus) continue;
      for (let i = 0; i < CB; i++) {
        const x = white() * b.g, o = b.b * x + b.z1;
        b.z1 = -b.a1 * o + b.z2; b.z2 = -b.b * x - b.a2 * o; b.g *= b.d;
        L[i] += o * b.l; R[i] += o * b.r;
      }
      if (b.g < 1e-6) b.on = false;
    }
  }
  // wood, felt and leather
  function thud(kind, v, key) {
    if (p.noise <= 0) return;
    const j = 0.93 + rnd() * 0.14, pan = key === undefined ? 0 : (key / KN - 0.5) * 0.5;
    if (kind === 'press') { tone(0, 168 * j, 0.034 * v, 0.07, pan); tone(0, 455 * j, 0.015 * v, 0.04, pan); burst(0, 1900, 0.8, 0.036 * v, 0.02, pan); }
    else if (kind === 'lift') { tone(0, 212 * j, 0.03 * v, 0.06, pan); tone(0, 690 * j, 0.012 * v, 0.03, pan); burst(0, 1300, 0.8, 0.04 * v, 0.026, pan); }
    else if (kind === 'flap') { tone(0, 96 * j, 0.05 * v, 0.09); burst(0, 520, 0.7, 0.05 * v, 0.05); }
    else if (kind === 'stop') { tone(0, 240 * j, 0.09, 0.09); tone(0, 910 * j, 0.03, 0.05); burst(0, 2400, 0.9, 0.07, 0.03); }
    else if (kind === 'slide') { tone(0, 1450 * j, 0.03, 0.05); tone(0, 310 * j, 0.08, 0.08); burst(0, 3200, 1.2, 0.09, 0.03); }
    else if (kind === 'lid') { tone(0, 122 * j, 0.14, 0.16); tone(0, 340 * j, 0.06, 0.1); burst(0, 1100, 0.6, 0.12, 0.09); }
  }

  // ---- tabla ---------------------------------------------------------------------
  // The loaded skin of a dayan rings in whole-number ratios (1:2:3:4:5). A rim
  // stroke mutes the lowest mode, so the pitch heard is mode two, tuned to Sa.
  function bol(name, v) {
    const s = freqOf(saNote()), f = (s > 340 ? s / 2 : s) / 2, D = 0.16, B = -0.14;
    const na = () => { tone(1, f * 2, 0.3 * v, 0.55, D); tone(1, f * 3, 0.2 * v, 0.34, D); tone(1, f * 4.02, 0.1 * v, 0.22, D); tone(1, f * 5.03, 0.07 * v, 0.14, D); burst(1, 4200, 0.9, 0.3 * v, 0.02, D); };
    const tin = () => { tone(1, f * 2, 0.3 * v, 0.85, D); tone(1, f * 3, 0.07 * v, 0.4, D); tone(1, f, 0.05 * v, 0.3, D); burst(1, 2600, 0.8, 0.1 * v, 0.014, D); };
    const tun = () => { tone(1, f * 1.02, 0.34 * v, 0.7, D); tone(1, f * 2.02, 0.12 * v, 0.4, D); burst(1, 1900, 0.8, 0.09 * v, 0.014, D); };
    const te = (c, q) => { burst(1, c, 1.1, q * v, 0.05, D); tone(1, f * 1.9, 0.06 * v, 0.05, D); tone(1, 410, 0.07 * v, 0.045, D); };
    const ge = () => { tone(1, 88, 0.62 * v, 0.62, B, -0.2, 0.05); tone(1, 176, 0.12 * v, 0.3, B, -0.16, 0.05); tone(1, 262, 0.05 * v, 0.16, B); burst(1, 420, 0.7, 0.14 * v, 0.03, B); };
    const ke = () => { burst(1, 760, 0.9, 0.42 * v, 0.055, B); tone(1, 128, 0.16 * v, 0.07, B); };
    switch (name) {
      case 'Dha': na(); ge(); break;
      case 'Dhin': case 'Dhi': tin(); ge(); break;
      case 'Na': case 'Ta': na(); break;
      case 'Tin': tin(); break;
      case 'Tu': tun(); break;
      case 'Ge': case 'Ga': ge(); break;
      case 'Ke': case 'Ki': case 'Kat': ke(); break;
      case 'Ti': te(1500, 0.3); break;
      case 'Ra': te(1150, 0.24); break;
      case 'tick': tone(1, 1860, 0.42 * v, 0.07); tone(1, 2790, 0.16 * v, 0.035); break;
      case 'tock': tone(1, 1240, 0.38 * v, 0.06); tone(1, 1900, 0.11 * v, 0.03); break;
      default: te(1300, 0.24);
    }
  }

  // ---- tanpura --------------------------------------------------------------------
  // Four strings on a curved bridge. The grazing string feeds energy down through
  // the harmonics, heard as a bright band that slowly sweeps downwards.
  const TS = 4, TP = 40;
  const tx = new Float64Array(TS * TP), ty = new Float64Array(TS * TP), tc = new Float64Array(TS * TP), ts = new Float64Array(TS * TP);
  const ta = new Float64Array(TS * TP), tAge = [99, 99, 99, 99], tNp = [0, 0, 0, 0], tPan = [-0.28, -0.08, 0.12, 0.26];
  let tNext = 0, tIdx = 0, tLast = -1, tCount = 0;
  function pluck(s) {
    const base = 45 + ((((saNote() - 45) % 12) + 12) % 12);
    const m = s === 0 ? base - 12 + p.tanFirst : s === 3 ? base - 12 : base;
    const f = freqOf(m) * Math.pow(2, (s === 1 ? 0.7 : s === 2 ? -0.6 : 0) / 1200);
    const np = Math.min(TP, Math.floor(6500 / f));
    for (let n = 0; n < TP; n++) {
      const i = s * TP + n, w = TAU * f * (n + 1) * Math.sqrt(1 + 6e-5 * (n + 1) * (n + 1)) / SR;
      tc[i] = Math.cos(w); ts[i] = Math.sin(w);
      if (ta[i] < 1e-5) { const q = rnd() * TAU; tx[i] = Math.cos(q); ty[i] = Math.sin(q); }
      else { const h = 1 / Math.hypot(tx[i], ty[i]); tx[i] *= h; ty[i] *= h; }
      if (n >= np) ta[i] = 0;
    }
    tNp[s] = np; tAge[s] = 0; tLast = s; tCount++;
  }
  function tanpura(L, R) {
    if (p.tan) {
      tNext -= DT;
      if (tNext <= 0) { pluck(tIdx); tNext += 60 / p.tanRate * (tIdx === 3 ? 1.6 : 1); tIdx = (tIdx + 1) % 4; }
    }
    const k = Math.min(1, DT / 0.006);
    for (let s = 0; s < TS; s++) {
      if (tAge[s] > 14) continue;
      const t = tAge[s] += DT, fade = p.tan ? 1 : 0, nc = 4 + 24 * Math.exp(-t / 1.05), sd = 2.4 + 0.2 * nc;
      const g = 0.17 * p.tanVol * p.tanVol * (s === 3 ? 1.25 : 1), l = 1 - tPan[s], r = 1 + tPan[s];
      for (let n = 0; n < tNp[s]; n++) {
        const i = s * TP + n, h = n + 1, d = (h - nc) / sd;
        const env = fade * g * Math.abs(Math.sin(Math.PI * h * 0.29)) * Math.pow(h, -0.42) *
          Math.exp(-t * (0.42 + 0.028 * h)) * (0.42 + 2.3 * Math.exp(-0.5 * d * d)) * (1 - Math.exp(-t / 0.004));
        const a0 = ta[i], a1 = a0 + (env - a0) * k;
        ta[i] = a1;
        if (a0 < 1e-6 && a1 < 1e-6) continue;
        let x = tx[i], v = ty[i], a = a0; const c = tc[i], q = ts[i], da = (a1 - a0) / CB;
        for (let j = 0; j < CB; j++) { const nx = x * c - v * q; v = x * q + v * c; x = nx; a += da; L[j] += v * a * l; R[j] += v * a * r; }
        tx[i] = x; ty[i] = v;
      }
    }
  }

  // ---- the case: a small wooden box with a fretwork lid -----------------------------
  function biquad() { return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, l1: 0, l2: 0, r1: 0, r2: 0 }; }
  function shape(q, type, f, Q, dB) {
    const w = TAU * Math.min(f, SR * 0.45) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Q), A = Math.pow(10, (dB || 0) / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    q.b0 = b0 / a0; q.b1 = b1 / a0; q.b2 = b2 / a0; q.a1 = a1 / a0; q.a2 = a2 / a0;
  }
  const box = Array.from({ length: 6 }, biquad);
  let lid = 0, lidSet = -1;
  function shapeCase() {
    if (Math.abs(lid - lidSet) < 0.004) return;
    lidSet = lid;
    shape(box[0], 'hp', 150, 0.7);
    shape(box[1], 'pk', 620, 0.8, 1.6);
    shape(box[2], 'pk', 1180, 2.4, -3);
    shape(box[3], 'pk', 1520, 2.6, 4.2 - lid);
    shape(box[4], 'pk', 2420, 2.4, 3.6 + lid * 1.5);
    shape(box[5], 'lp', 5300 + lid * 4200, 0.62);
  }
  function throughCase(L, R) {
    for (const q of box) {
      let { l1, l2, r1, r2 } = q; const { b0, b1, b2, a1, a2 } = q;
      for (let i = 0; i < CB; i++) {
        const x = L[i], o = b0 * x + l1; l1 = b1 * x - a1 * o + l2; l2 = b2 * x - a2 * o; L[i] = o;
        const u = R[i], w = b0 * u + r1; r1 = b1 * u - a1 * w + r2; r2 = b2 * u - a2 * w; R[i] = w;
      }
      q.l1 = l1 + 1e-20; q.l2 = l2; q.r1 = r1 + 1e-20; q.r2 = r2;
    }
  }

  // ---- the room ------------------------------------------------------------------------
  const ROOMS = [null,
    { size: 0.5, t60: 0.5, damp: 5200, pre: 0.005 },
    { size: 0.92, t60: 1.35, damp: 4300, pre: 0.015 },
    { size: 1.5, t60: 3.1, damp: 3300, pre: 0.032 }];
  const MS = [29.7, 34.1, 39.3, 43.7, 50.3, 56.9, 61.1, 68.3], NL = 8;
  const rb = MS.map(m => new Float32Array(Math.ceil(m * 1.5 / 1000 * SR) + 8)), rl = new Int32Array(NL), ri = new Int32Array(NL);
  const rg = new Float64Array(NL), rz = new Float64Array(NL), pre = new Float32Array(Math.ceil(0.05 * SR)), ap = [new Float32Array(Math.ceil(0.0053 * SR)), new Float32Array(Math.ceil(0.0127 * SR))];
  let preI = 0, preN = 1, api = [0, 0], damp = 0.4, roomNow = -1, wetNow = 0;
  function setRoom(n) {
    roomNow = n; const q = ROOMS[n]; if (!q) return;
    for (let i = 0; i < NL; i++) { rl[i] = Math.floor(MS[i] * q.size / 1000 * SR); rg[i] = Math.pow(10, -3 * rl[i] / (SR * q.t60)); ri[i] = 0; rz[i] = 0; rb[i].fill(0); }
    pre.fill(0); preN = Math.max(1, Math.floor(q.pre * SR)); preI = 0; damp = poleFor(q.damp);
  }
  function reverb(S, L, R) {
    // change rooms only once the old one has faded out
    const target = roomNow === p.room && ROOMS[p.room] ? p.wet : 0;
    if (roomNow !== p.room && wetNow < 1e-3) { setRoom(p.room); wetNow = 0; }
    const w0 = wetNow; wetNow += (target - wetNow) * Math.min(1, DT / 0.03);
    if (!ROOMS[roomNow]) return;
    const dw = (wetNow - w0) / CB; let w = w0;
    for (let i = 0; i < CB; i++) {
      let x = pre[preI]; pre[preI] = S[i]; if (++preI >= preN) preI = 0;
      for (let k = 0; k < 2; k++) { const b = ap[k], d = b[api[k]], o = d - 0.6 * x; b[api[k]] = x + 0.6 * o; x = o; if (++api[k] >= b.length) api[k] = 0; }
      let sum = 0, l = 0, r = 0;
      for (let k = 0; k < NL; k++) { const d = rb[k][ri[k]]; rz[k] += damp * (d - rz[k]); const v = rz[k] * rg[k]; sum += v; if (k & 1) r += k & 2 ? v : -v; else l += k & 2 ? -v : v; }
      sum *= 0.25;
      for (let k = 0; k < NL; k++) { rb[k][ri[k]] = rz[k] * rg[k] - sum + (k & 1 ? -x : x) * 0.5 + 1e-20; if (++ri[k] >= rl[k]) ri[k] = 0; }
      w += dw; L[i] += l * w * 1.5; R[i] += r * w * 1.5;
    }
  }

  // ---- transport: taal and lessons share one beat clock -------------------------------
  let beat = 0, running = false, thekaL = [], thekaI = 0, thekaBase = 0, seq = null, seqI = 0, seqBase = 0, seqOn = false;
  function flattenTheka() {
    thekaL = [];
    p.theka.forEach((b, i) => b.forEach((name, j) => thekaL.push([i + j / b.length, name, i === 0 && j === 0 ? 1 : j ? 0.62 : 0.84])));
  }
  flattenTheka();
  function startClock() { if (!running) { running = true; beat = 0; } }
  function seqKeys(k, on) { const i = k - KLO; if (i < 0 || i >= KN) return; if (on) held[i] |= 2; else held[i] &= ~2; }
  function clearSeqKeys() { for (let i = 0; i < KN; i++) held[i] &= ~2; }
  function transport() {
    if (!running) return;
    const n = p.theka.length;
    if (p.taal && thekaL.length) while (thekaBase + thekaL[thekaI][0] <= beat + 1e-9) {
      const t = thekaL[thekaI]; bol(t[1], t[2] * (0.93 + rnd() * 0.1));
      if (++thekaI >= thekaL.length) { thekaI = 0; thekaBase += n; }
    }
    if (seqOn && seq) {
      const at = beat - seqBase;
      while (seqI < seq.ev.length && seq.ev[seqI][0] <= at + 1e-9) { seqKeys(seq.ev[seqI][1], seq.ev[seqI][2]); seqI++; }
      if (at >= seq.len) { clearSeqKeys(); seqI = 0; if (seq.loop) seqBase += seq.len; else { seqOn = false; flags.seqEnd = 1; } }
    }
    if (!p.taal && !seqOn) { running = false; return; }
    beat += p.bpm / 60 * DT;
  }

  // ---- messages from the page ------------------------------------------------------------
  let now = 0;                               // samples since the start
  const queue = [], flags = {};
  let rec = null, recAt = 0, recSnap = null;
  function msg(m) {
    if (m.at !== undefined) { const at = m.at * SR; let i = queue.length; while (i > 0 && queue[i - 1].at > at) i--; queue.splice(i, 0, { at, m }); }
    else apply(m);
  }
  function apply(m) {
    if (rec && m.t !== 'rec') { const c = Object.assign({}, m); delete c.at; rec.push([Math.round((now - recAt) / SR * 1e4) / 1e4, c]); }
    switch (m.t) {
      case 'key': { const i = m.k - KLO; if (i >= 0 && i < KN) { if (m.on) held[i] |= 1; else held[i] &= ~1; } break; }
      case 'set': set(m.p, m.v); break;
      case 'pump': yT = clamp(m.y, 0, 1); push = 0; manual = 1.6; break;
      case 'push': push = m.on ? 1 : 2; manual = 1.6; if (!m.on) yT = 0; break;
      case 'seq': clearSeqKeys(); seq = { ev: m.ev, len: m.len, loop: m.loop }; seqOn = false; break;
      case 'play':
        if (m.on && seq) {
          startClock(); seqI = 0; seqOn = true; seqBase = beat;
          if (p.taal) { const step = m.bar || 4, b = thekaBase; seqBase = b + Math.ceil((beat - b) / step - 0.02) * step; }
        } else { seqOn = false; clearSeqKeys(); }
        break;
      case 'loop': if (seq) seq.loop = m.v; break;
      case 'off': held.fill(0); seqOn = false; pal.fill(0); break;
      case 'rec':
        if (m.on) { recSnap = snapshot(); recAt = now; rec = []; }
        else if (rec) { flags.tape = { v: 1, sr: SR, snap: recSnap, ev: rec, dur: (now - recAt) / SR }; rec = null; }
        break;
    }
  }
  function set(k, v) {
    if (!(k in p)) return;
    const old = p[k]; p[k] = v;
    if (/^(bass|male|female|trem|dSa|dMa|dPa)$/.test(k)) { if ((old > 0.01) !== (v > 0.01)) thud('stop', 1); }
    else if (k === 'shift' || k === 'coupler') { if (old !== v) thud('slide', 1); }
    else if (k === 'lid') { if (old !== v) thud('lid', 1); }
    else if (k === 'theka') { flattenTheka(); thekaI = 0; if (running) thekaBase = Math.ceil(beat - 1e-9); }
    else if (k === 'taal') { if (v && !old) { startClock(); thekaI = 0; thekaBase = Math.ceil(beat - 1e-9); } }
    else if (k === 'tan') { if (v && !old) { tNext = 0; tIdx = 0; } }
    else if (k === 'auto') { manual = 0; push = 0; if (!v) yT = y; }
  }
  function snapshot() {
    return {
      p: JSON.parse(JSON.stringify(p)), held: Array.from(held), y, V, P, beat, running, thekaI, thekaBase,
      seq: seq && seqOn ? seq : null, seqI, seqBase, seqOn, tNext, tIdx, seed: seed || 20261
    };
  }
  function restore(s) {
    Object.assign(p, s.p); flattenTheka(); held.set(s.held); y = yT = s.y; V = s.V; P = s.P;
    beat = s.beat; running = s.running; thekaI = Math.min(s.thekaI, thekaL.length - 1); thekaBase = s.thekaBase;
    seq = s.seq; seqI = s.seqI; seqBase = s.seqBase; seqOn = s.seqOn; tNext = s.tNext; tIdx = s.tIdx;
    lid = p.lid; volNow = p.vol; for (let b = 0; b < 3; b++) stopV[b] = p[BANK_KEY[b]];
  }

  // ---- one control block ----------------------------------------------------------------
  const HL = new Float32Array(CB), HR = new Float32Array(CB), XL = new Float32Array(CB), XR = new Float32Array(CB), SN = new Float32Array(CB);
  const MASTER = 1.15;
  let quiet = 0;                             // blocks since anything last sounded
  let volNow = p.vol, env = 0, peak = 0, dcl = 0, dcr = 0, dxl = 0, dxr = 0, nz1 = 0, nz2 = 0, nzh = 0, liveReeds = 0;
  function block() {
    while (queue.length && queue[0].at <= now) apply(queue.shift().m);
    transport(); moveKeys(); bellows();
    HL.fill(0); HR.fill(0); XL.fill(0); XR.fill(0);
    if (quiet > SR / CB && !p.tan && !struckAny() && !anyWind()) { use = 0; now += CB; return; }

    // tremolo: a sprung flap fluttering in the wind of the male and female chambers
    tremD += (p.trem - tremD) * DT / 0.06; tremPh += (5.2 + 0.9 * P) * DT; if (tremPh > 1) tremPh -= 1;
    const flutter = 1 - tremD * 0.34 * (0.5 - 0.5 * Math.cos(TAU * tremPh));
    use = 0; liveReeds = 0; let breath = 0;
    for (let b = 0; b < 3; b++) {
      stopV[b] += (p[BANK_KEY[b]] - stopV[b]) * Math.min(1, DT / 0.03);
      const s = stopV[b] < 0.012 ? 0 : stopV[b];
      wind[b] = s ? P * (0.3 + 0.7 * Math.pow(s, 0.6)) * (b ? flutter : 1 - tremD * 0.05) : 0;
      const gain = BANK_GAIN[b] * (0.08 + 0.92 * s) * 0.13;
      for (let m = RLO + 12; m <= RHI - 12; m++) {
        const i = m - p.shift - KLO, o = i >= 0 && i < KN ? pal[i] : 0, n = m + BANK_OCT[b], r = b * RN + n - RLO;
        if (o > 0 || amp[r] > 0) { if (reed(r, n, wind[b] * o, o, gain, CUT[b], BANK_AIR[b] * (0.3 + 0.7 * s), HL, HR)) liveReeds++; }
        if (b === 1 && o > 0) breath += o;
      }
    }
    for (let d = 0; d < 3; d++) {
      drV[d] += (p[DRONE_KEY[d]] - drV[d]) * Math.min(1, DT / 0.05);
      const s = drV[d] < 0.012 ? 0 : drV[d], r = RN * 3 + d;
      if (s || amp[r] > 0) { if (reed(r, droneNote(d), s ? P * (0.4 + 0.6 * s) : 0, 1, 0.1 * (0.1 + 0.9 * s), CUT[3], 0.03, HL, HR)) liveReeds++; }
    }

    // moving air: hiss through open pallets, and the bellows drawing and pushing
    const hiss = p.noise * (Math.min(3, breath) * P * 0.0016 + Math.abs(vel) * (vel > 0 ? 0.0016 : 0.0024));
    const h0 = nzh; nzh += (hiss - nzh) * Math.min(1, DT / 0.02);
    if (nzh > 1e-7 || h0 > 1e-7) {
      const dh = (nzh - h0) / CB, k = poleFor(vel < -0.05 ? 3200 : 2000), k2 = poleFor(260); let h = h0;
      for (let i = 0; i < CB; i++) { h += dh; nz1 += k * (white() - nz1); nz2 += k2 * (nz1 - nz2); const v = (nz1 - nz2) * h * 6; HL[i] += v; HR[i] += v; }
    }
    lid += (p.lid - lid) * Math.min(1, DT / 0.12);
    shapeCase(); throughCase(HL, HR);
    if (p.noise > 0) struck(XL, XR, 0);
    for (let i = 0; i < CB; i++) { HL[i] += XL[i] * p.noise; HR[i] += XR[i] * p.noise; }
    XL.fill(0); XR.fill(0);
    struck(XL, XR, 1);
    const tv = p.taalVol * p.taalVol * 2;
    for (let i = 0; i < CB; i++) { XL[i] *= tv; XR[i] *= tv; }
    tanpura(XL, XR);
    for (let i = 0; i < CB; i++) { SN[i] = (HL[i] + HR[i]) * 0.5 + (XL[i] + XR[i]) * 0.28; HL[i] += XL[i]; HR[i] += XR[i]; }
    reverb(SN, HL, HR);

    // master: volume, DC block, and a limiter that only acts on loud chords
    const v0 = volNow; volNow += (p.vol - volNow) * Math.min(1, DT / 0.025);
    const g0 = v0 * v0 * MASTER, dg = (volNow * volNow * MASTER - g0) / CB; let g = g0, loud = 0;
    const att = 1 - Math.exp(-1 / (0.0012 * SR)), rel = 1 - Math.exp(-1 / (0.16 * SR));
    for (let i = 0; i < CB; i++) {
      g += dg;
      let l = HL[i] * g, r = HR[i] * g;
      dcl = l - dxl + 0.9993 * dcl; dxl = l; dcr = r - dxr + 0.9993 * dcr; dxr = r; l = dcl; r = dcr;
      const a = Math.max(Math.abs(l), Math.abs(r)); env += (a - env) * (a > env ? att : rel);
      if (env > 0.7) { const q = 0.7 / env * Math.pow(env / 0.7, 0.14); l *= q; r *= q; }
      if (l > 0.8 || l < -0.8) l = Math.sign(l) * (0.8 + 0.18 * Math.tanh((Math.abs(l) - 0.8) / 0.18));
      if (r > 0.8 || r < -0.8) r = Math.sign(r) * (0.8 + 0.18 * Math.tanh((Math.abs(r) - 0.8) / 0.18));
      HL[i] = l; HR[i] = r;
      const m = Math.max(Math.abs(l), Math.abs(r)); if (m > peak) peak = m; if (m > loud) loud = m;
    }
    quiet = loud > 2e-5 ? 0 : quiet + 1;
    now += CB;
  }

  const struckAny = () => { for (let k = 0; k < HM; k++) if (hr[k]) return true; return bx.some(b => b.on); };
  const anyWind = () => Math.abs(vel) > 0.01 || pal.some(o => o > 0) || drV.some(d => d > 0.01) || DRONE_KEY.some(k => p[k] > 0.01);

  let pos = CB;
  function process(L, R, n) {
    let i = 0;
    while (i < n) {
      if (pos === CB) { block(); pos = 0; }
      const c = Math.min(CB - pos, n - i);
      for (let k = 0; k < c; k++) { L[i + k] = HL[pos + k]; R[i + k] = HR[pos + k]; }
      pos += c; i += c;
    }
  }

  // ---- what the page draws ------------------------------------------------------------------
  function report() {
    const keys = [], reeds = [];
    for (let i = 0; i < KN; i++) if (pal[i] > 0.02 || down[i]) keys.push(i + KLO, down[i], Math.round(pal[i] * 100) / 100);
    for (let r = 0; r < NR; r++) if (amp[r] > 0.01) reeds.push(r < RN * 3 ? (r / RN) | 0 : 3, r < RN * 3 ? r % RN + RLO : r - RN * 3, Math.round(amp[r] * 100) / 100);
    const o = {
      time: now / SR, P, V, y, vel, use, wind: wind.slice(), trem: tremD * (0.5 - 0.5 * Math.cos(TAU * tremPh)), peak, keys, reeds,
      beat: running && p.taal && beat >= thekaBase - p.theka.length ? (((beat - thekaBase) % p.theka.length) + p.theka.length) % p.theka.length : -1,
      seq: seqOn ? beat - seqBase : -1, pluck: tCount, string: tLast, hand
    };
    peak = 0;
    for (const k in flags) { o[k] = flags[k]; delete flags[k]; }
    return o;
  }

  return { msg, process, report, snapshot, restore, p, KLO, KHI, RLO, RHI, freqOf };
}

/*
 * The live instrument plus, when asked, a second one that plays a recording, so
 * a take never disturbs the player's own settings. The worklet and the fallback
 * both run this.
 */
function HarmoniumRig(SR, post) {
  const live = HarmoniumCore(SR);
  let tape = null, left = 0, dur = 0, n = 0, tl = new Float32Array(128), tr = new Float32Array(128);
  return {
    message(list) {
      for (const m of list) {
        if (m.t !== 'tape') { live.msg(m); continue; }
        tape = null;
        if (!m.tape) { post({ tapeEnd: 1 }); continue; }
        tape = HarmoniumCore(SR, m.tape.snap.seed);
        tape.restore(m.tape.snap);
        for (const [at, ev] of m.tape.ev) tape.msg(Object.assign({}, ev, { at }));
        dur = m.tape.dur; left = (dur + 1.5) * SR;
      }
    },
    process(L, R) {
      const len = L.length;
      live.process(L, R, len);
      if (tape) {
        if (tl.length < len) { tl = new Float32Array(len); tr = new Float32Array(len); }
        tape.process(tl, tr, len);
        for (let k = 0; k < len; k++) { L[k] = Math.max(-1, Math.min(1, L[k] + tl[k])); R[k] = Math.max(-1, Math.min(1, R[k] + tr[k])); }
        left -= len;
      }
      n += len;
      if (n < SR / 60) return;
      n = 0;
      const s = live.report();
      if (tape) {
        const t = tape.report();
        s.ghost = t.keys; s.tapeAt = Math.min(t.time, dur);
        if (left <= 0) { tape = null; s.tapeEnd = 1; }
      }
      post(s);
    }
  };
}

function HarmoniumWorklet() {
  registerProcessor('harmonium', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.rig = HarmoniumRig(sampleRate, m => this.port.postMessage(m));
      this.port.onmessage = e => this.rig.message(e.data);
      this.port.postMessage({ ready: 1 });
    }
    process(_, out) { this.rig.process(out[0][0], out[0][1] || out[0][0]); return true; }
  });
}

if (typeof registerProcessor === 'function') HarmoniumWorklet();
if (typeof module !== 'undefined') module.exports = { HarmoniumCore, HarmoniumRig };
