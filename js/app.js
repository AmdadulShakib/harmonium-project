/* Page logic: wires the controls to the engine and the drawing. */
const startPage = kept => {
  'use strict';
  const $ = id => document.getElementById(id), P = Engine.params;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    // `kept` holds only what the browser refused to store
    get(k, d) { if (k in kept) return kept[k]; try { const v = JSON.parse(localStorage.getItem('surbaksho.' + k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('surbaksho.' + k, JSON.stringify(v)); delete kept[k]; return true; } catch (e) { kept[k] = v; return false; } }
  };
  const UI0 = { labels: 'en', range: 'fit', from: innerWidth < 900 ? 60 : 48, typed: !matchMedia('(pointer:coarse)').matches, typeOct: 0, raga: 'Bilawal', lesson: 'a2', loop: false, taal: 'Teental', taalKind: 'bol' };
  const ui = Object.assign({ own: "S R G m | P D N S' / S' N D P | m G R S" }, UI0, store.get('ui', {}));
  let saving = 0;
  function saveNow() { store.set('ui', ui); const q = Object.assign({}, P); delete q.theka; delete q.taal; delete q.tan; store.set('params', q); }
  function save() { clearTimeout(saving); saving = setTimeout(saveNow, 300); }
  let toastT = 0;
  function toast(text, action, fn) {
    const t = $('toast'); t.textContent = text; t.classList.toggle('ask', !!action);
    if (action) { const b = document.createElement('button'); b.textContent = action; b.onclick = () => { fn(); t.classList.remove('show'); }; t.append(b); }
    t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), action ? 7000 : 3400);
  }

  // ---- playing ------------------------------------------------------------------------
  const holds = new Map(), listeners = [];
  function down(k, src) {
    if (k < 48 || k > 89) return;
    let h = holds.get(k); if (!h) holds.set(k, h = new Set());
    if (!h.size) { Engine.key(k, true); Instrument.local.add(k); listeners.forEach(f => f(k)); }
    h.add(src);
  }
  function up(k, src) {
    const h = holds.get(k); if (!h || !h.delete(src) || h.size) return;
    Engine.key(k, false); Instrument.local.delete(k);
  }
  function releaseAll() { for (const [k, h] of holds) { if (h.size) Engine.key(k, false); h.clear(); } Instrument.local.clear(); typing.clear(); Engine.send({ t: 'push', on: 0 }); }

  // ---- computer keyboard: read by position, so any language layout works -----------------
  const KEYMAP = {
    48: 'KeyZ', 49: 'KeyS', 50: 'KeyX', 51: 'KeyD', 52: 'KeyC', 53: 'KeyV', 54: 'KeyG', 55: 'KeyB', 56: 'KeyH', 57: 'KeyN', 58: 'KeyJ', 59: 'KeyM',
    60: 'KeyQ', 61: 'Digit2', 62: 'KeyW', 63: 'Digit3', 64: 'KeyE', 65: 'KeyR', 66: 'Digit5', 67: 'KeyT', 68: 'Digit6', 69: 'KeyY', 70: 'Digit7', 71: 'KeyU',
    72: 'KeyI', 73: 'Digit9', 74: 'KeyO', 75: 'Digit0', 76: 'KeyP', 77: 'BracketLeft', 78: 'Equal', 79: 'BracketRight'
  };
  const EXTRA = { Comma: 60, KeyL: 61, Period: 62, Semicolon: 63, Slash: 64 };
  const CAP = { BracketLeft: '[', BracketRight: ']', Equal: '=', Comma: ',', Period: '.', Semicolon: ';', Slash: '/' };
  const cap = c => CAP[c] || c.replace(/^(Key|Digit)/, '');
  const codeOf = {}; for (const k in KEYMAP) codeOf[KEYMAP[k]] = +k; Object.assign(codeOf, EXTRA);
  const typing = new Map();
  const inField = t => t.closest && t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,select,dialog');
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || inField(e.target)) return;
    const c = e.code;
    if (codeOf[c] !== undefined) { if (!e.repeat && !typing.has(c)) { const k = codeOf[c] + ui.typeOct * 12; typing.set(c, k); down(k, c); } e.preventDefault(); return; }
    if (c === 'Escape') { stopAll(); return; }
    // someone moving through the controls with Tab keeps the usual keys
    const el = e.target, tabbed = el.matches && el.matches(':focus-visible');
    if (c === 'Space') { if (tabbed && el.matches('button,a,input:not([type=range])')) return; if (!e.repeat) Engine.send({ t: 'push', on: 1 }); e.preventDefault(); return; }
    if (tabbed && el.matches('input')) return;
    if (c === 'ArrowLeft' || c === 'ArrowRight') { set('shift', clamp(P.shift + (c === 'ArrowRight' ? 1 : -1), -6, 6)); e.preventDefault(); }
    else if ((c === 'ArrowUp' || c === 'ArrowDown') && scrollY < innerHeight / 2) {   // lower down they scroll the page
      const v = clamp(ui.typeOct + (c === 'ArrowUp' ? 1 : -1), -1, 1); if (v !== ui.typeOct) { ui.typeOct = v; relabel(); toast(v ? `Computer keys play one octave ${v > 0 ? 'higher' : 'lower'}` : 'Computer keys back to the middle'); } e.preventDefault(); }
  });
  window.addEventListener('keyup', e => {
    const c = e.code;
    if (typing.has(c)) { up(typing.get(c), c); typing.delete(c); }
    if (c === 'Space') Engine.send({ t: 'push', on: 0 });
  });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  // a clicked button should not swallow the next Space
  document.addEventListener('pointerup', e => { const b = e.target.closest && e.target.closest('button,input[type=radio],input[type=checkbox],label'); if (b) setTimeout(() => document.activeElement && document.activeElement.matches('button,input[type=radio],input[type=checkbox]') && document.activeElement.blur()); });
  let byPointer = false;
  window.addEventListener('pointerdown', () => { byPointer = true; }, true); window.addEventListener('keydown', () => { byPointer = false; }, true);
  document.addEventListener('change', e => { if (byPointer && e.target.matches('select')) e.target.blur(); });
  function stopAll() { releaseAll(); Engine.send({ t: 'off' }); endLesson(); $('nowbar').hidden = true; document.body.classList.remove('lesson'); if (P.tan) set('tan', 0); if (P.taal) set('taal', 0); Engine.playTape(null); }

  // ---- settings on the instrument -----------------------------------------------------------
  function set(k, v) { Engine.set(k, v); save(); }
  const pct = v => Math.round(v * 100) + '%';
  const at = el => el.style.setProperty('--at', (el.value - el.min) / (el.max - el.min) * 100 + '%');
  const show = {
    shift: v => { $('shift').value = v; const s = P.sa % 12; $('shiftOut').textContent = `Sa sounds ${Music.WEST[Music.mod(s + v, 12)]}`;
      $('notches').innerHTML = Array.from({ length: 13 }, (_, i) => `<b${i - 6 === v ? ' class="on"' : ''}>${Music.WEST[Music.mod(s + i - 6, 12)]}</b>`).join(''); },
    sa: v => { $('saOut').textContent = Music.WEST[v]; show.shift(P.shift); relabel(); },
    coupler: v => { document.querySelector(`#coupler input[value="${v}"]`).checked = true; },
    lid: v => { document.body.classList.toggle('lid-open', !!v); $('lidBtn').textContent = v ? 'Close lid' : 'Open lid'; $('lidBtn').setAttribute('aria-pressed', !!v); },
    auto: v => { $('auto').checked = !!v; document.body.classList.toggle('byhand', !v); },
    sustain: v => { $('sustain').value = v; at($('sustain')); $('sustainOut').textContent = v < 0.05 ? 'Off' : v.toFixed(1) + ' s'; },
    room: v => { $('room').value = v; $('wet').disabled = !v; $('wetOut').textContent = v ? pct(P.wet) : 'Off'; },
    wet: v => { $('wet').value = v; at($('wet')); $('wetOut').textContent = P.room ? pct(v) : 'Off'; },
    vol: v => { $('vol').value = v; at($('vol')); $('volOut').textContent = pct(v); },
    bpm: v => { for (const [i, o] of [['bpm', 'bpmOut'], ['bpm2', 'bpm2Out']]) { $(i).value = v; at($(i)); $(o).textContent = v; } },
    tan: v => { $('tanOn').textContent = v ? 'Stop tanpura' : 'Start tanpura'; for (const i of ['tanOn', 'tanQuick']) $(i).setAttribute('aria-pressed', !!v); },
    tanFirst: v => { document.querySelector(`#tanFirst input[value="${v}"]`).checked = true; tanNames(); },
    tanRate: v => { $('tanRate').value = v; at($('tanRate')); $('tanRateOut').textContent = v; },
    tanVol: v => { $('tanVol').value = v; at($('tanVol')); $('tanVolOut').textContent = pct(v); },
    taal: v => { $('taalOn').textContent = v ? 'Stop tabla' : 'Start tabla'; for (const i of ['taalOn', 'taalQuick']) $(i).setAttribute('aria-pressed', !!v); if (!v) wheelAt(-1); },
    taalVol: v => { $('taalVol').value = v; at($('taalVol')); $('taalVolOut').textContent = pct(v); },
    a4: v => { $('a4').value = v; at($('a4')); $('a4Out').textContent = v + ' Hz'; },
    just: v => { document.querySelector(`#just input[value="${v}"]`).checked = true; },
    noise: v => { $('noise').value = v; at($('noise')); $('noiseOut').textContent = pct(v); }
  };
  for (const p of ['bass', 'male', 'female', 'trem', 'dSa', 'dMa', 'dPa']) show[p] = v => Instrument.stop(p, v);
  Engine.on('param', k => show[k] && show[k](P[k]));

  $('shift').addEventListener('input', e => set('shift', +e.target.value));
  $('coupler').addEventListener('change', e => set('coupler', +e.target.value));
  $('lidBtn').addEventListener('click', () => set('lid', P.lid ? 0 : 1));
  $('auto').addEventListener('change', e => { set('auto', e.target.checked ? 1 : 0); if (!e.target.checked) toast('You pump now: drag the handle down, or hold and release Space'); });
  $('saDown').addEventListener('click', () => set('sa', Music.mod(P.sa - 1, 12)));
  $('saUp').addEventListener('click', () => set('sa', Music.mod(P.sa + 1, 12)));
  for (const id of ['sustain', 'wet', 'vol', 'tanRate', 'tanVol', 'taalVol', 'a4', 'noise', 'bpm']) $(id).addEventListener('input', e => set(id, +e.target.value));
  $('room').addEventListener('change', e => { set('room', +e.target.value); });
  $('labels').addEventListener('change', e => { ui.labels = e.target.value; relabel(); save(); });

  // ---- which keys are in view -------------------------------------------------------------------
  function relabel() {
    const typed = {};
    if (ui.typed) for (const k in KEYMAP) typed[+k + ui.typeOct * 12] = cap(KEYMAP[k]);
    const r = Music.ragaByName(ui.raga);
    Instrument.label({ mode: ui.labels, sa: Music.saKey(P.sa), scale: r ? Music.scaleOf(r) : null, typed });
    ragaInfo(); drawLesson(); drawWheel(); tanNames(); drawBoard();
  }
  const WHITES = []; for (let k = 48; k <= 89; k++) if (!Instrument.black(k)) WHITES.push(k);
  function layout() {
    const w = $('keys').clientWidth, most = clamp(Math.floor(w / 34), 7, 25), best = clamp(Math.floor(w / 43), 7, 25);
    const want = ui.range === 'fit' ? (best >= 22 ? 25 : best) : Math.min(+ui.range, most);
    let i = WHITES.findIndex(k => k >= ui.from); if (i < 0) i = 0;
    i = clamp(i, 0, WHITES.length - want); ui.from = WHITES[i];
    Instrument.buildKeys(WHITES[i], want); relabel(); Instrument.hint(null); if (trial) Instrument.hint(song.base + song.notes[trial.i].n);
    $('viewDown').disabled = i === 0; $('viewUp').disabled = i >= WHITES.length - want;
  }
  $('range').addEventListener('change', e => { ui.range = e.target.value; layout(); save(); });
  const slide = d => { const i = clamp(WHITES.indexOf(ui.from) + d * 7, 0, WHITES.length - 1); ui.from = WHITES[i]; layout(); save(); };
  $('viewDown').addEventListener('click', () => slide(-1)); $('viewUp').addEventListener('click', () => slide(1));
  let lastW = 0;
  const watch = new ResizeObserver(() => { const w = $('keys').clientWidth; if (!w) return; if (Math.abs(w - lastW) > 1) { lastW = w; layout(); } else Instrument.measure(); });

  // ---- riyaz ---------------------------------------------------------------------------------------
  const spell = (n, i) => {                  // one swara as it is written on the keys
    const d = Music.mod(n, 12), o = Math.floor(n / 12), w = Music.SWARA[d], m = ui.labels;
    const c = m === 'hi' ? (w.komal ? ' komal' : w.tivra ? ' tivra' : '') : '';
    return `<span class="s${c}"${m !== 'west' && o ? ` data-o="${o}"` : ''}${i === undefined ? '' : ` data-i="${i}"`} lang="${m === 'bn' || m === 'hi' ? m : 'en'}">${m === 'west' ? Music.WEST[Music.mod(P.sa + d, 12)] : w[m]}</span>`;
  };
  const LESSONS = [...Music.ALANKARS.map((a, i) => ({ id: 'a' + i, name: a[0], a: i })), ...Music.TUNES.map((t, i) => ({ id: 't' + i, name: t[0], text: t[1] })), { id: 'own', name: 'Write your own sargam' }];
  let song = null, songKey = '', trial = null, demo = false, noteAt = -1;
  $('raga').innerHTML = '<option value="None">All keys</option>' + Music.RAGAS.map(g => `<optgroup label="${g.group}">${g.list.map(r => `<option>${r[0]}</option>`).join('')}</optgroup>`).join('');
  $('lessons').innerHTML = LESSONS.map(l => `<button data-id="${l.id}">${l.name}</button>`).join('');
  function ragaInfo() {
    const r = Music.ragaByName(ui.raga), line = t => Music.readSargam(t).notes.map(n => spell(n.n)).join('');
    $('raga').value = ui.raga;
    $('ragaInfo').innerHTML = r ? `<div><i>Up</i><b>${line(r.up)}</b></div><div><i>Down</i><b>${line(r.down)}</b></div>` : 'Every key is open. Exercises use the plain major scale.';
  }
  function lessonText(l) {
    if (l.id === 'own') return ui.own;
    if (l.text) return l.text;
    return Music.alankar(l.a, Music.scaleOf(Music.ragaByName(ui.raga) || Music.ragaByName('Bilawal'))).text;
  }
  function drawLesson() {
    const l = LESSONS.find(x => x.id === ui.lesson) || LESSONS[2], text = lessonText(l), k = [l.id, text, ui.labels, P.sa].join('|');
    if (k === songKey) return;
    if (song && (song.text !== text || song.sa !== P.sa)) endLesson();
    songKey = k; song = Object.assign(Music.readSargam(text), { text, sa: P.sa });
    // pick the octave in which the whole exercise fits on the keyboard
    const lo = Math.min(...song.notes.map(n => n.n)), hi = Math.max(...song.notes.map(n => n.n)), sa = Music.saKey(P.sa);
    song.base = [sa, sa - 12, sa + 12].find(b => b + lo >= 48 && b + hi <= 89) || sa; song.lo = lo; song.hi = hi;
    $('lessonName').textContent = l.name; $('ownBox').hidden = l.id !== 'own';
    for (const b of $('lessons').children) b.setAttribute('aria-pressed', b.dataset.id === l.id);
    let h = '<div class="nl"><div class="nb">', full = false;
    for (const w of song.words) {
      if (w.bar) h += full ? '</div><div class="nb">' : ''; else if (w.line) { h += '</div></div><div class="nl"><div class="nb">'; full = false; }
      else { full = true; h += `<div class="nw">${w.parts.map(p => p.hold ? '<span class="hold">–</span>' : p.rest ? '<span class="hold">·</span>' : spell(p.n, p.i)).join('')}</div>`; }
    }
    $('notation').innerHTML = h + '</div></div>'; $('nowLine').innerHTML = h + '</div></div>'; $('nowName').textContent = l.name; noteAt = -1; if (trial) mark(trial.i);
    note(song.bad.length ? 'I could not read: ' + song.bad.slice(0, 5).join(' ') : '');
  }
  const note = t => { $('lessonNote').textContent = $('nowNote').textContent = t; };
  const sheets = [$('notation'), $('nowLine')], still = matchMedia('(prefers-reduced-motion:reduce)');
  function mark(i) {
    if (i === noteAt) return;
    noteAt = i;
    for (const s of sheets) for (const e of s.querySelectorAll('[data-i]')) { e.classList.toggle('past', i >= 0 && +e.dataset.i < i); e.classList.toggle('now', +e.dataset.i === i); }
    const line = $('nowLine'), e = line.querySelector('.now');
    if (e || i < 0) line.scrollTo({ left: e ? e.parentElement.offsetLeft - line.clientWidth * 0.3 : 0, behavior: still.matches ? 'auto' : 'smooth' });
  }
  function reveal(k) {                       // bring the exercise into view on small keyboards
    if (k >= Instrument.lo && k <= Instrument.hi) return;
    const lo = song.base + song.lo; let i = WHITES.findIndex(w => w >= lo); if (WHITES[i] > lo) i--;
    ui.from = WHITES[Math.max(0, i)]; layout();
    if (k > Instrument.hi) { i = WHITES.findIndex(w => w >= k); ui.from = WHITES[Math.max(0, i - 6)]; layout(); }
  }
  // while a lesson runs its notation stays at the foot of the screen, next to the keys
  let barMode = '';
  function lessonBar(mode) {
    barMode = mode; $('nowbar').hidden = false; document.body.classList.add('lesson'); $('nowGo').textContent = 'Stop';
    const r = $('keys').getBoundingClientRect();
    if (r.top < document.querySelector('header').offsetHeight || r.bottom > innerHeight - $('nowbar').offsetHeight) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });
  }
  $('nowGo').addEventListener('click', () => { if (demo || trial) { endLesson(); note(''); } else if (barMode === 'play') playLesson(); else tryLesson(); });
  $('nowEnd').addEventListener('click', () => { endLesson(); note(''); $('nowbar').hidden = true; document.body.classList.remove('lesson'); });
  function endLesson() {
    if (demo) Engine.send({ t: 'play', on: 0 });
    demo = false; trial = null; Instrument.hint(null); mark(-1);
    $('playLesson').textContent = 'Play it for me'; $('tryLesson').textContent = "I'll play it"; $('playLesson').classList.remove('on'); $('tryLesson').classList.remove('on');
    $('nowGo').textContent = barMode === 'play' ? 'Play again' : 'Try again';
  }
  function playLesson() {
    if (demo) { endLesson(); note(''); return; }
    endLesson();
    if (!song.notes.length) { note('Write a few notes first.'); return; }
    const ev = [];
    for (const n of song.notes) { const k = song.base + n.n; if (k < 48 || k > 89) continue; ev.push([n.at, k, 1], [n.at + n.len - Math.min(0.09, n.len * 0.16), k, 0]); }
    ev.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    reveal(song.base + song.notes[0].n);
    const t = Music.TAALS.find(x => x.name === ui.taal);
    Engine.send({ t: 'seq', ev, len: song.beats, loop: ui.loop }); Engine.send({ t: 'play', on: 1, bar: t.vibhag[0] });
    demo = true; note(''); $('playLesson').textContent = 'Stop'; $('playLesson').classList.add('on'); lessonBar('play');
  }
  function tryLesson() {
    if (trial) { endLesson(); note(''); return; }
    endLesson();
    if (!song.notes.length) { note('Write a few notes first.'); return; }
    startTry(); note('Press the glowing key.');
  }
  function startTry() { trial = { i: 0, slips: 0 }; $('tryLesson').textContent = 'Stop'; $('tryLesson').classList.add('on'); lessonBar('try'); nextTry(); }
  function nextTry() { const k = song.base + song.notes[trial.i].n; reveal(k); Instrument.hint(k); mark(trial.i); }
  listeners.push(k => {
    if (!trial) return;
    const want = song.base + song.notes[trial.i].n;
    if (k === want) {
      trial.i++;
      if (trial.i < song.notes.length) { nextTry(); note(''); return; }
      const s = trial.slips, n = song.notes.length, again = ui.loop;
      endLesson(); note(s ? `Finished: ${n} notes with ${s} slip${s > 1 ? 's' : ''}.` : `Finished: all ${n} notes, no slips.`);
      if (again) startTry();
    } else {
      trial.slips++; const nm = x => Music.SWARA[Music.mod(x - song.base, 12)].en;
      note(`That was ${nm(k)}. Look for ${nm(want)}.`);
      for (const s of sheets) { const e = s.querySelector('.now'); if (e) { e.classList.remove('slip'); void e.offsetWidth; e.classList.add('slip'); } }
    }
  });
  Engine.on('seqEnd', () => { if (demo) { demo = false; endLesson(); note(''); } });
  $('raga').addEventListener('change', e => { ui.raga = e.target.value; relabel(); save(); });
  $('lessons').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.lesson = b.dataset.id; drawLesson(); save(); });
  $('own').addEventListener('input', e => { ui.own = e.target.value; drawLesson(); save(); });
  $('playLesson').addEventListener('click', playLesson); $('tryLesson').addEventListener('click', tryLesson);
  $('loop').addEventListener('change', e => { ui.loop = e.target.checked; Engine.send({ t: 'loop', v: ui.loop }); save(); });
  $('bpm2').addEventListener('input', e => set('bpm', +e.target.value));

  // ---- tanpura and tabla ----------------------------------------------------------------------------
  // each string: where it crosses the bridge, the nut, its peg, and where its name stands
  const STR = [[74, 80, 50, 92, 22, 98], [88, 90, 84, 52, 78, 24], [102, 100, 106, 52, 112, 24], [116, 110, 140, 92, 168, 98]], BRIDGE = 548, NUT = 74, MID = 311;
  const SHELL = 'M66 48V424C60 446 12 460 12 536C12 594 52 628 95 628S178 594 178 536C178 460 130 446 124 424V48Q124 36 112 36H78Q66 36 66 48Z';
  $('tanpura').innerHTML = `<defs><linearGradient id="tWood" x1="0" x2="1"><stop offset="0" stop-color="#6d3416"/><stop offset=".3" stop-color="#d08c4c"/><stop offset=".62" stop-color="#a55f2c"/><stop offset="1" stop-color="#4f240e"/></linearGradient></defs>
    <path d="${SHELL}" fill="#5c0a14" transform="translate(8 8)"/>
    <path d="M40 92H66M124 92H150" stroke="#f8f0de" stroke-width="9" stroke-linecap="round"/>
    <path d="${SHELL}" fill="url(#tWood)"/>
    <path d="M73 58V428C64 456 26 470 26 536C26 584 60 614 95 614S164 584 164 536C164 470 126 456 117 428V58" fill="none" stroke="#f8f0de" stroke-width="3.4" stroke-dasharray=".1 8" stroke-linecap="round"/>
    <path d="${Instrument.flower(95, 484, 8, 4, 22, 6.4)}" fill="#f8f0de" fill-opacity=".85"/>
    <rect x="62" y="${BRIDGE - 4}" width="66" height="13" rx="3" fill="#f8f0de"/><rect x="69" y="${NUT - 4}" width="52" height="6" fill="#f8f0de"/><rect x="82" y="606" width="26" height="9" rx="3" fill="#2a120d"/>
    ${STR.map((s, i) => `<path id="strB${i}" fill="#fff" fill-opacity=".3"/><path id="str${i}" fill="none" stroke="${i === 3 ? '#ffd77c' : '#fbf6ea'}" stroke-width="${i === 3 ? 2.6 : 1.8}"/>${i % 3 ? `<circle cx="${s[2]}" cy="${s[3]}" r="7.5" fill="#f8f0de" stroke="#4f240e" stroke-width="2"/>` : ''}`).join('')}
    <g id="strN"></g>`;
  function tanNames() {
    const nm = [P.tanFirst, 12, 12, 0].map(n => { const d = Music.mod(n, 12), w = Music.SWARA[d]; return ui.labels === 'west' ? Music.WEST[Music.mod(P.sa + P.shift + d, 12)] : w[ui.labels]; });
    $('strN').innerHTML = nm.map((t, i) => `<text x="${STR[i][4]}" y="${STR[i][5]}">${t}</text>`).join('');
  }
  const ring = [0, 0, 0, 0]; let plucks = 0;
  function strings(s, dt, t) {
    if (s && s.pluck !== plucks) { plucks = s.pluck; if (s.string >= 0) ring[s.string] = 1; }
    STR.forEach(([xb, xn, px, py], i) => {
      const was = ring[i], el = $('str' + i); ring[i] = was < 0.004 ? 0 : was * Math.exp(-dt / (P.tan ? 0.9 : 0.12));
      if (was === 0 && el.hasAttribute('d')) return;
      const a = ring[i] * 5, m = (xb + xn) / 2, q = a * Math.sin(t * 0.045 * (1 + i * 0.13));
      el.setAttribute('d', `M${88 + i * 5} 608L${xb} ${BRIDGE}Q${m + q * 2} ${MID} ${xn} ${NUT}L${px} ${py}`);
      $('strB' + i).setAttribute('d', a > 0.1 ? `M${xb} ${BRIDGE}Q${m - a * 2} ${MID} ${xn} ${NUT}Q${m + a * 2} ${MID} ${xb} ${BRIDGE}Z` : 'M0 0');
      const name = $('strN').children[i]; if (name) name.setAttribute('fill-opacity', (0.6 + 0.4 * ring[i]).toFixed(2));
    });
  }
  $('taal').innerHTML = Music.TAALS.map(t => `<option value="${t.name}">${t.name}, ${t.beats} beats</option>`).join('');
  const taalNow = () => Music.TAALS.find(t => t.name === ui.taal) || Music.TAALS[0];
  function drawWheel() {
    const t = taalNow(), n = t.beats, R = 170, r = 102, gap = 1.6 / R, pt = (rad, a) => `${(200 + rad * Math.sin(a)).toFixed(1)} ${(200 - rad * Math.cos(a)).toFixed(1)}`, st = Math.PI * 2 / n;
    const heads = []; t.vibhag.reduce((a, v) => (heads.push(a), a + v), 0);
    $('taal').value = t.name; let h = '';
    for (let i = 0; i < n; i++) {
      const a = (i - 0.5) * st + gap, b = (i + 0.5) * st - gap, m = i * st, big = st > Math.PI ? 1 : 0, vib = heads.indexOf(i), tx = Music.bolName(t.theka[i], ui.labels);
      h += `<path class="c${vib >= 0 ? ' v' : ''}" data-b="${i}" d="M${pt(r, a)}L${pt(R, a)}A${R} ${R} 0 ${big} 1 ${pt(R, b)}L${pt(r, b)}A${r} ${r} 0 ${big} 0 ${pt(r, a)}Z"/>`;
      const [x, y] = pt(136, m).split(' '); h += `<text class="t" data-b="${i}" x="${x}" y="${y}">${tx}</text>`;
      if (vib >= 0) { const [u, v] = pt(188, m).split(' '); h += `<text class="m" x="${u}" y="${v}">${t.marks[vib]}</text>`; }
    }
    $('wheel').innerHTML = h + `<text class="big" id="wBol" x="200" y="192">${n}</text><text class="num" id="wNum" x="200" y="228">beats</text>`; beatNow = -1;
  }
  let beatNow = -1;
  function wheelAt(b) {
    if (b === beatNow) return;
    const w = $('wheel'), t = taalNow(); beatNow = b;
    for (const e of w.querySelectorAll('.on')) e.classList.remove('on');
    if (b < 0) { if ($('wBol')) { $('wBol').textContent = t.beats; $('wNum').textContent = 'beats'; } return; }
    for (const e of w.querySelectorAll(`[data-b="${b}"]`)) e.classList.add('on');
    $('wBol').textContent = Music.bolName(t.theka[b], ui.labels); $('wBol').style.fontSize = t.theka[b].length > 2 ? '29px' : ''; $('wNum').textContent = `${b + 1} of ${t.beats}`;
  }
  const sendTheka = () => Engine.set('theka', ui.taalKind === 'click' ? Music.clickTheka(taalNow()) : taalNow().theka.map(b => b.slice()));
  for (const i of ['tanOn', 'tanQuick']) $(i).addEventListener('click', () => set('tan', P.tan ? 0 : 1));
  $('tanFirst').addEventListener('change', e => set('tanFirst', +e.target.value));
  for (const i of ['taalOn', 'taalQuick']) $(i).addEventListener('click', () => { if (!P.taal) sendTheka(); set('taal', P.taal ? 0 : 1); });
  $('taal').addEventListener('change', e => { ui.taal = e.target.value; drawWheel(); sendTheka(); save(); });
  $('taalKind').addEventListener('change', e => { ui.taalKind = e.target.value; sendTheka(); save(); });
  let taps = [];
  $('tap').addEventListener('click', e => {
    const t = e.timeStamp; if (taps.length && t - taps[taps.length - 1] > 2200) taps = [];
    taps.push(t); if (taps.length > 5) taps.shift();
    if (taps.length > 1) set('bpm', clamp(Math.round(60000 * (taps.length - 1) / (t - taps[0])), 30, 240));
  });

  // ---- recordings --------------------------------------------------------------------------------------
  let takes = store.get('takes', []), playing = null, recFrom = 0;
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const PLAY = '<svg viewBox="0 0 18 18"><path d="M4 2l12 7-12 7z"/></svg>', STOP = '<svg viewBox="0 0 18 18"><path d="M3 3h12v12H3z"/></svg>';
  const keepTakes = () => store.set('takes', takes);
  function drawTakes() {
    const was = document.activeElement, li0 = was && was.closest('#takeList li[data-id]'), what = li0 && (was.dataset.do ? `[data-do=${was.dataset.do}]` : was.matches('input') ? 'input' : '.go');
    $('takeList').innerHTML = takes.length ? takes.map(t => `<li data-id="${t.id}"><button class="go" aria-label="Play or stop">${playing === t.id ? STOP : PLAY}</button><div><input aria-label="Name of this recording" maxlength="60"><span class="when"></span></div><div class="acts"><button data-do="wav">Save WAV</button><button data-do="del">Delete</button></div>${playing === t.id ? '<i class="bar"></i>' : ''}</li>`).join('') : '<li class="none">Nothing recorded yet. Press Record, play something, then press it again.</li>';
    for (const li of $('takeList').querySelectorAll('li[data-id]')) { const t = takes.find(x => x.id === li.dataset.id); li.querySelector('input').value = t.name; li.querySelector('.when').textContent = `${clock(t.dur)}, ${new Date(t.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`; }
    if (li0) { const e = $('takeList').querySelector(`[data-id="${li0.dataset.id}"] ${what}`); if (e) e.focus(); }
  }
  function toggleRec() { if (!Engine.recording) { Engine.playTape(null); recFrom = performance.now(); } Engine.record(!Engine.recording); }
  Engine.on('recording', on => {
    for (const id of ['rec', 'rec2']) $(id).setAttribute('aria-pressed', on);
    $('rec').lastElementChild.textContent = on ? 'Stop' : 'Record'; $('rec2').textContent = on ? 'Stop recording' : 'Record'; if (!on) $('recTime').textContent = '';
  });
  Engine.on('take', tape => {
    if (tape.dur < 0.4) return;
    const n = takes.reduce((a, t) => Math.max(a, +(t.name.match(/^Take (\d+)$/) || [0, 0])[1]), 0) + 1;
    takes.unshift({ id: 't' + Date.now().toString(36), name: 'Take ' + n, at: Date.now(), dur: tape.dur, tape }); const kept = keepTakes(); drawTakes();
    toast(kept ? `Take ${n} saved, ${clock(tape.dur)}` : `Take ${n} is lost when you close this page. Save it as WAV to keep it.`, 'Listen', () => playTake(takes[0].id));
  });
  function playTake(id) { const t = takes.find(x => x.id === id); if (playing === id || !t) { Engine.playTape(null); playing = null; } else { Engine.playTape(t.tape); playing = id; } drawTakes(); }
  Engine.on('tapeEnd', () => { if (playing) { playing = null; drawTakes(); } });
  // a zip holding one uncompressed file
  async function zipOf(blob, filename) {
    const data = new Uint8Array(await blob.arrayBuffer()), name = new TextEncoder().encode(filename), table = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xEDB88320 ^ (i >>> 1) : i >>> 1; return i; });
    let crc = -1; for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8);
    const n = data.length, d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const bytes = list => { const v = new DataView(new ArrayBuffer(list.reduce((a, x) => a + x[0], 0))); let o = 0; for (const [size, x] of list) { if (size === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); o += size; } return v.buffer; };
    const same = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, (crc ^ -1) >>> 0], [4, n], [4, n], [2, name.length], [2, 0]];
    return new Blob([bytes([[4, 0x04034b50], ...same]), name, data, bytes([[4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, 0]]), name,
      bytes([[4, 0x06054b50], [2, 0], [2, 0], [2, 1], [2, 1], [4, 46 + name.length], [4, 30 + name.length + n], [2, 0]])], { type: 'application/zip' });
  }
  const hosted = () => window.claude && window.claude.use;     // on claude.ai the viewer saves files for the page
  if (hosted()) window.claude.use('downloads').then(d => document.body.classList.toggle('nosave', !d));
  async function saveFile(blob, filename) {
    if (hosted()) {
      const d = await window.claude.use('downloads');
      if (!d) { toast('Saving files is not available in this view'); return; }
      try { await d.save({ filename: filename.replace(/wav$/, 'zip'), data: await zipOf(blob, filename) }); toast('Saved as a zip file with the WAV inside'); }   // WAV itself is not on its list of file types
      catch (e) { toast(e && e.code === 'declined' ? 'The file was not saved' : 'This view could not save the file. Open the page in a browser on a computer.'); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  $('rec').addEventListener('click', toggleRec); $('rec2').addEventListener('click', toggleRec);
  $('takeList').addEventListener('click', async e => {
    const li = e.target.closest('li[data-id]'), b = e.target.closest('button'); if (!li || !b) return;
    const i = takes.findIndex(t => t.id === li.dataset.id), t = takes[i];
    if (b.classList.contains('go')) playTake(t.id);
    else if (b.dataset.do === 'wav') {
      b.disabled = true;
      const blob = await Engine.wav(t.tape, p => { b.textContent = pct(p); }); b.textContent = 'Save WAV'; b.disabled = false;
      await saveFile(blob, t.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.wav');
    } else { if (playing === t.id) playTake(t.id); takes.splice(i, 1); keepTakes(); drawTakes(); toast(`${t.name} deleted`, 'Undo', () => { takes.splice(i, 0, t); keepTakes(); drawTakes(); }); }
  });
  $('takeList').addEventListener('change', e => { const li = e.target.closest('li[data-id]'), t = li && takes.find(x => x.id === li.dataset.id); if (t) { t.name = e.target.value.trim() || t.name; e.target.value = t.name; keepTakes(); } });
  drawTakes();

  // ---- map of the computer keys ------------------------------------------------------------------------------
  const ROWS = [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'], ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'], ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'], ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash']];
  function drawBoard() {
    const sa = Music.saKey(P.sa);
    $('board').innerHTML = ROWS.map((r, i) => `<div class="kr" style="margin-inline-start:${[0, 30, 46, 78][i]}px">${r.map(c => {
      const k = codeOf[c]; if (k === undefined) return `<div class="kc">${cap(c).replace('Minus', '-')}</div>`;
      const v = k + ui.typeOct * 12; return `<div class="kc n${Instrument.black(k) ? ' x' : ''}${Music.mod(v - sa, 12) === 0 ? ' home' : ''}" data-c="${c}">${cap(c)}${v >= 48 && v <= 89 ? spell(v - sa) : ''}</div>`;
    }).join('')}</div>`).join('') + '<div class="kr"><div class="kc space" data-c="Space">Space: hold to push air, let go to draw it in</div></div>';
  }
  $('board').addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-c]'); if (!el) return; const c = el.dataset.c; e.preventDefault(); el.classList.add('on');
    const k = codeOf[c] + ui.typeOct * 12; if (c === 'Space') Engine.send({ t: 'push', on: 1 }); else down(k, 'map' + e.pointerId);
    const src = 'map' + e.pointerId, end = u => { if (u.pointerId !== e.pointerId) return; el.classList.remove('on'); if (c === 'Space') Engine.send({ t: 'push', on: 0 }); else up(k, src); for (const n of ['pointerup', 'pointercancel']) window.removeEventListener(n, end); };
    for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, end);
  });
  const capEl = c => $('board').querySelector(`[data-c="${c}"]`);
  window.addEventListener('keydown', e => { if (inField(e.target)) return; const el = capEl(e.code); if (el) el.classList.add('on'); });
  window.addEventListener('keyup', e => { const el = capEl(e.code); if (el) el.classList.remove('on'); });
  $('cuts').innerHTML = [['← →', 'Move the scale changer'], ['↑ ↓', 'Computer keys an octave up or down'], ['Esc', 'Stop every sound']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');

  // ---- sing: a pointer on the felt shows the pitch of your voice -------------------------------------------------
  let mic = null, heard = 0, trail = [];
  function pitchOf(x, sr) {                  // YIN on every second sample
    const W = 900, max = Math.min(420, Math.floor(sr / 2 / 62)), d = new Float32Array(max + 1); let e = 0;
    for (let i = 0; i < W; i++) e += x[i * 2] * x[i * 2];
    if (e / W < 4e-5) return 0;
    let sum = 0;
    for (let t = 1; t <= max; t++) {
      let s = 0; for (let i = 0; i < W; i++) { const q = x[i * 2] - x[(i + t) * 2]; s += q * q; }
      sum += s; d[t] = sum ? s * t / sum : 1;
    }
    for (let t = 14; t < max; t++) if (d[t] < 0.14) {
      while (t + 1 < max && d[t + 1] < d[t]) t++;
      const a = d[t - 1], b = d[t], c = d[t + 1], k = a + c - 2 * b; return sr / 2 / (t + (k ? (a - c) / (2 * k) : 0));
    }
    return 0;
  }
  async function toggleMic() {
    if (mic) { mic.stream.getTracks().forEach(t => t.stop()); mic.src.disconnect(); mic = null; Engine.session('playback'); $('voice').hidden = true; $('mic').setAttribute('aria-pressed', false); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('The microphone needs this page to be opened on localhost, https or as a file'); return; }
    try {
      await Engine.prepare(); Engine.wake(); Engine.session('play-and-record');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
      const src = Engine.ctx.createMediaStreamSource(stream), an = Engine.ctx.createAnalyser(); an.fftSize = 4096; src.connect(an);
      mic = { stream, src, an, buf: new Float32Array(4096) }; $('mic').setAttribute('aria-pressed', true); toast('Sing a note. The red pointer shows which key you are on.');
    } catch (e) { Engine.session('playback'); toast(e.name === 'NotFoundError' ? 'No microphone was found' : 'The microphone is not available here'); }
  }
  function listen(t) {
    if (!mic) return;
    mic.an.getFloatTimeDomainData(mic.buf); const f = pitchOf(mic.buf, Engine.ctx.sampleRate), v = $('voice');
    if (!f) { if (t - heard > 500) { v.hidden = true; trail = []; } return; }
    heard = t; trail.push(69 + 12 * Math.log2(f / P.a4) - P.shift); if (trail.length > 5) trail.shift();
    let k = [...trail].sort((a, b) => a - b)[trail.length >> 1], far = false;
    while (k < Instrument.lo - 0.5) { k += 12; far = true; } while (k > Instrument.hi + 0.5) { k -= 12; far = true; }
    const x = Instrument.feltX(k); if (x === null) return;
    const near = Math.round(k), c = Math.round((k - near) * 100), d = Music.mod(near - Music.saKey(P.sa), 12);
    v.hidden = false; v.style.left = x + 'px'; v.classList.toggle('far', far);
    v.firstChild.textContent = `${ui.labels === 'west' ? Music.WEST[near % 12] : Music.SWARA[d][ui.labels]} ${Math.abs(c) < 8 ? 'in tune' : c > 0 ? c + ' cents high' : -c + ' cents low'}`;
  }
  $('mic').addEventListener('click', toggleMic);

  // ---- settings, MIDI, full screen --------------------------------------------------------------------------------
  $('more').addEventListener('click', () => $('settings').showModal());
  $('settings').addEventListener('click', e => { if (e.target === $('settings')) $('settings').close(); });
  $('just').addEventListener('change', e => set('just', +e.target.value));
  $('typed').addEventListener('change', e => { ui.typed = e.target.checked; relabel(); save(); });
  $('reset').addEventListener('click', () => {
    stopAll(); for (const k in Engine.defaults) if (k !== 'theka') Engine.set(k, Engine.defaults[k]);
    Object.assign(ui, UI0); fillUi(); sendTheka(); layout(); save();
    $('setNote').textContent = 'Everything is back as it came. Your recordings and your own sargam are untouched.';
  });
  if (!navigator.requestMIDIAccess) $('midi').hidden = true;
  $('midi').addEventListener('click', async () => {
    try {
      const m = await navigator.requestMIDIAccess(), names = () => [...m.inputs.values()].map(i => i.name);
      const wire = () => { for (const i of m.inputs.values()) i.onmidimessage = e => { const [s, n, v] = e.data, c = s & 240; if (c === 144 && v) down(n, 'midi' + n); else if (c === 128 || c === 144) up(n, 'midi' + n); else if (c === 176 && n === 1) set('trem', v / 127); }; };
      wire(); m.onstatechange = () => { wire(); $('setNote').textContent = names().length ? 'Connected: ' + names().join(', ') : 'Plug in a MIDI keyboard'; };
      $('setNote').textContent = names().length ? 'Connected: ' + names().join(', ') : 'No MIDI keyboard found yet. Plug one in and it will connect by itself.';
    } catch (e) { $('setNote').textContent = 'This browser did not allow MIDI here.'; }
  });
  if (!document.documentElement.requestFullscreen) $('full').hidden = true;
  $('full').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => toast('Full screen is not available here')); });
  document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });

  function fillUi() {
    for (const [id, v] of [['labels', ui.labels], ['taalKind', ui.taalKind]]) document.querySelector(`#${id} input[value="${v}"]`).checked = true;
    $('range').value = ui.range; $('typed').checked = ui.typed; $('loop').checked = ui.loop; $('own').value = ui.own;
  }

  // ---- start -------------------------------------------------------------------------------------------------------
  const hands = { get: k => P[k], set, pump: y => { Engine.send({ t: 'pump', y }); }, down, up };
  Instrument.init(hands); Mechanism.init(hands);
  Object.assign(P, store.get('params', {}), { tan: 0, taal: 0 });
  fillUi();
  for (const k in show) show[k](P[k]);
  layout(); watch.observe($('keys')); watch.observe($('bellows'));
  Engine.on('nosound', () => toast('This browser cannot play sound from a page'));
  Engine.prepare();
  let t0 = 0;
  function frame(t) {
    const s = Engine.state, dt = Math.min(0.1, (t - t0) / 1000); t0 = t;
    Instrument.frame(s, P.lid, P.shift, t); Mechanism.frame(s, t, P.shift); strings(s, dt, t); listen(t);
    if (s) {
      wheelAt(P.taal && s.beat >= 0 ? Math.floor(s.beat + 1e-6) % taalNow().beats : -1);
      if (demo) { let i = -1; if (s.seq >= 0) { i = song.notes.findIndex(n => s.seq >= n.at && s.seq < n.at + n.len); if (i >= 0) reveal(song.base + song.notes[i].n); } mark(i < 0 ? noteAt : i); }
      if (playing) { const b = $('takeList').querySelector('.bar'), t1 = takes.find(x => x.id === playing); if (b && t1 && s.tapeAt !== undefined) b.style.setProperty('--at', clamp(s.tapeAt / t1.dur, 0, 1) * 100 + '%'); }
    }
    if (Engine.recording) { const e = (t - recFrom) / 1000; $('recTime').textContent = 'Recording ' + clock(Math.max(0, e)); if (e > 1200) toggleRec(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => { saveNow(); return kept; };
};

// When a new version replaces an open page, claude.ai hands over what the old one held.
{
  const hot = window.claude && window.claude.hot;
  let begun = false;
  const begin = held => { if (begun) return; begun = true; const keep = startPage(Object.assign({}, held)); if (hot && hot.snapshot) hot.snapshot(keep); };
  if (hot && hot.ready) { hot.ready(begin); setTimeout(begin, 1500); } else begin(hot && hot.data);
}
