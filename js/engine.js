/*
 * Audio engine for the page: owns the AudioContext, passes messages to the
 * sound core, keeps the current settings, records takes and exports WAV files.
 */
const Engine = (() => {
  'use strict';
  const defaults = {
    vol: 0.8, bass: 0.45, male: 0.8, female: 0.35, trem: 0, dSa: 0, dMa: 0, dPa: 0,
    coupler: 0, shift: 0, sa: 0, a4: 440, just: 0, sustain: 0, auto: 1, lid: 0, noise: 0.5,
    room: 2, wet: 0.18, tan: 0, tanVol: 0.5, tanRate: 62, tanFirst: 7, taal: 0, taalVol: 0.6, bpm: 80, theka: null
  };
  const params = Object.assign({}, defaults);
  const handlers = {};
  let ctx = null, node = null, rig = null, ready = false, box = [], due = false, kind = 'none', state = null, recording = false;

  const on = (name, fn) => (handlers[name] = handlers[name] || []).push(fn);
  const emit = (name, v) => (handlers[name] || []).forEach(fn => fn(v));

  function flush() {
    due = false;
    if (!ready || !box.length) return;
    const list = box; box = [];
    if (rig) rig.message(list); else node.port.postMessage(list);
  }
  function send(m) {
    box.push(m);
    if (!due) { due = true; queueMicrotask(flush); }
  }
  function set(k, v) {
    if (params[k] === v) return;
    params[k] = v;
    if (ready) send({ t: 'set', p: k, v });
    emit('param', k);
  }
  const key = (k, down) => send({ t: 'key', k, on: down ? 1 : 0 });

  function receive(s) {
    if (s.ready) return;
    if (s.tape) emit('take', s.tape);
    if (s.tapeEnd) emit('tapeEnd');
    if (s.seqEnd) emit('seqEnd');
    if (s.time !== undefined) { state = s; emit('state', s); }
  }

  // Load the worklet from this folder when served, or from a blob when the page
  // was opened straight from disk. If neither works, run on the main thread.
  async function loadWorklet() {
    if (!ctx.audioWorklet) return false;
    const src = `${HarmoniumCore}\n${HarmoniumRig}\n(${HarmoniumWorklet})();`;
    const tries = [];
    if (/^https?:$/.test(location.protocol)) tries.push(() => 'js/core.js');
    tries.push(() => URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src));
    for (const url of tries) {
      try { await ctx.audioWorklet.addModule(url()); return true; } catch (e) { /* try the next one */ }
    }
    return false;
  }
  // iPhones mute web audio when the ring switch is off unless the page says it plays music
  const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* not allowed here */ } };
  let starting = null;
  function prepare() {
    if (starting) return starting;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { emit('nosound'); return Promise.resolve(); }
    session('playback');
    ctx = new AC({ latencyHint: 'interactive' });
    ctx.onstatechange = () => emit('audio', ctx.state);
    starting = (async () => {
      if (await loadWorklet()) {
        node = new AudioWorkletNode(ctx, 'harmonium', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        node.port.onmessage = e => receive(e.data);
        kind = 'worklet';
      } else {
        node = ctx.createScriptProcessor(1024, 0, 2);
        rig = HarmoniumRig(ctx.sampleRate, receive);
        node.onaudioprocess = e => rig.process(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
        kind = 'main thread';
      }
      node.connect(ctx.destination);
      ready = true;
      const keep = box; box = [];
      for (const k in params) if (params[k] !== null) box.push({ t: 'set', p: k, v: params[k] });
      box.push(...keep.filter(m => m.t !== 'set')); flush();
      emit('ready', kind);
    })();
    return starting;
  }
  // browsers only allow sound after a touch, click or key press
  function wake() {
    prepare();
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  }
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, wake, { capture: true, passive: true });

  function record(go) { if (go === recording) return; recording = go; send({ t: 'rec', on: go ? 1 : 0 }); emit('recording', go); }
  const playTape = tape => send({ t: 'tape', tape: tape || null });

  // Render a take again from its events, faster than real time.
  async function wav(tape, progress) {
    const sr = 44100, total = Math.ceil((tape.dur + 1.6) * sr), core = HarmoniumCore(sr, tape.snap.seed);
    core.restore(tape.snap);
    for (const [at, ev] of tape.ev) core.msg(Object.assign({}, ev, { at }));
    const pcm = new Int16Array(total * 2), N = 2048, L = new Float32Array(N), R = new Float32Array(N);
    let last = performance.now();
    for (let i = 0; i < total; i += N) {
      const n = Math.min(N, total - i);
      core.process(L, R, n);
      for (let k = 0; k < n; k++) { pcm[(i + k) * 2] = L[k] * 32767; pcm[(i + k) * 2 + 1] = R[k] * 32767; }
      if (performance.now() - last > 40) { if (progress) progress(i / total); await new Promise(r => setTimeout(r)); last = performance.now(); }
    }
    const h = new DataView(new ArrayBuffer(44)), str = (o, s) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); h.setUint32(4, 36 + pcm.byteLength, true); str(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true);
    h.setUint32(24, sr, true); h.setUint32(28, sr * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); str(36, 'data'); h.setUint32(40, pcm.byteLength, true);
    return new Blob([h.buffer, pcm.buffer], { type: 'audio/wav' });
  }

  return {
    params, defaults, on, send, set, key, prepare, wake, session, record, playTape, wav,
    get ctx() { return ctx; }, get state() { return state; }, get kind() { return kind; }, get recording() { return recording; }
  };
})();
