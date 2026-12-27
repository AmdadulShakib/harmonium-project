/*
 * Musical knowledge: note names, thaats and ragas, taals, practice lessons, and
 * a small reader for typed sargam. No audio and no page code in here.
 */
const Music = (() => {
  'use strict';
  const WEST = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // Swaras by semitones above Sa. Komal notes are lower case in English and
  // underlined in Hindi. Bangla uses the letters of akarmatrik notation.
  const SWARA = [
    { s: 'S', en: 'Sa', bn: 'সা', hi: 'सा' },
    { s: 'r', en: 're', bn: 'ঋ', hi: 'रे', komal: 1 },
    { s: 'R', en: 'Re', bn: 'রে', hi: 'रे' },
    { s: 'g', en: 'ga', bn: 'জ্ঞ', hi: 'ग', komal: 1 },
    { s: 'G', en: 'Ga', bn: 'গা', hi: 'ग' },
    { s: 'm', en: 'Ma', bn: 'মা', hi: 'म' },
    { s: 'M', en: 'Ma#', bn: 'হ্ম', hi: 'म', tivra: 1 },
    { s: 'P', en: 'Pa', bn: 'পা', hi: 'प' },
    { s: 'd', en: 'dha', bn: 'দ', hi: 'ध', komal: 1 },
    { s: 'D', en: 'Dha', bn: 'ধা', hi: 'ध' },
    { s: 'n', en: 'ni', bn: 'ণ', hi: 'नि', komal: 1 },
    { s: 'N', en: 'Ni', bn: 'নি', hi: 'नि' }
  ];
  const DEG = {}; SWARA.forEach((w, i) => { DEG[w.s] = i; });
  const mod = (a, n) => ((a % n) + n) % n;

  // The key that acts as middle Sa. High tonics sit in the lower octave, as singers use them.
  const saKey = sa => (sa >= 7 ? 48 : 60) + sa;

  // ---- thaats and ragas: [name, going up, coming down] in sargam letters ----
  const RAGAS = [
    { group: 'Thaat', list: [
      ['Bilawal', 'S R G m P D N S\'', 'S\' N D P m G R S'],
      ['Kalyan', 'S R G M P D N S\'', 'S\' N D P M G R S'],
      ['Khamaj', 'S R G m P D n S\'', 'S\' n D P m G R S'],
      ['Bhairav', 'S r G m P d N S\'', 'S\' N d P m G r S'],
      ['Purvi', 'S r G M P d N S\'', 'S\' N d P M G r S'],
      ['Marwa', 'S r G M P D N S\'', 'S\' N D P M G r S'],
      ['Kafi', 'S R g m P D n S\'', 'S\' n D P m g R S'],
      ['Asavari', 'S R g m P d n S\'', 'S\' n d P m g R S'],
      ['Bhairavi', 'S r g m P d n S\'', 'S\' n d P m g r S'],
      ['Todi', 'S r g M P d N S\'', 'S\' N d P M g r S']
    ] },
    { group: 'Raga', list: [
      ['Yaman', '.N R G M D N S\'', 'S\' N D P M G R S'],
      ['Bhupali', 'S R G P D S\'', 'S\' D P G R S'],
      ['Durga', 'S R m P D S\'', 'S\' D P m R S'],
      ['Desh', 'S R m P N S\'', 'S\' n D P m G R S'],
      ['Bhimpalasi', '.n S g m P n S\'', 'S\' n D P m g R S'],
      ['Bageshri', 'S g m D n S\'', 'S\' n D m g R S'],
      ['Malkauns', 'S g m d n S\'', 'S\' n d m g S'],
      ['Brindavani Sarang', '.N S R m P N S\'', 'S\' n P m R S'],
      ['Hamsadhwani', 'S R G P N S\'', 'S\' N P G R S'],
      ['Ahir Bhairav', 'S r G m P D n S\'', 'S\' n D P m G r S'],
      ['Kirwani', 'S R g m P d N S\'', 'S\' N d P m g R S']
    ] }
  ];
  const ragaByName = name => { for (const g of RAGAS) for (const r of g.list) if (r[0] === name) return { name, group: g.group, up: r[1], down: r[2] }; return null; };
  // every swara of a raga, as semitones 0..11
  function scaleOf(r) {
    const set = new Set();
    for (const t of (r.up + ' ' + r.down).split(' ')) set.add(DEG[t.replace(/[.']/g, '')]);
    return [...set].sort((a, b) => a - b);
  }

  // ---- taals: theka, with | between vibhags. X sam, 0 khali, numbers are claps ----
  const TAALS = [
    ['Teental', 'Dha Dhin Dhin Dha | Dha Dhin Dhin Dha | Dha Tin Tin Ta | Ta Dhin Dhin Dha', 'X 2 0 3'],
    ['Keherwa', 'Dha Ge Na Ti | Na Ke Dhin Na', 'X 0'],
    ['Dadra', 'Dha Dhin Na | Dha Tin Na', 'X 0'],
    ['Jhaptal', 'Dhi Na | Dhi Dhi Na | Tin Na | Dhi Dhi Na', 'X 2 0 3'],
    ['Ektaal', 'Dhin Dhin | Dha-Ge Ti-Ra-Ki-Ta | Tu Na | Kat Ta | Dha-Ge Ti-Ra-Ki-Ta | Dhin Na', 'X 0 2 0 3 4'],
    ['Rupak', 'Tin Tin Na | Dhin Na | Dhin Na', '0 1 2']
  ].map(([name, theka, marks]) => {
    const parts = theka.split(' | ').map(v => v.split(' ').map(b => b.split('-')));
    return { name, vibhag: parts.map(v => v.length), marks: marks.split(' '), theka: parts.flat(), beats: parts.flat().length };
  });
  const clickTheka = t => { const out = []; t.vibhag.forEach((n, v) => { for (let i = 0; i < n; i++) out.push([i === 0 ? (v === 0 ? 'tick' : 'tock') : 'tock']); }); return out; };

  // names of tabla strokes in Bangla and Hindi
  const BOLS = {
    bn: { Dha: 'ধা', Dhin: 'ধিন', Dhi: 'ধি', Na: 'না', Ta: 'তা', Tin: 'তিন', Ti: 'তি', Tu: 'তু', Ge: 'গে', Ke: 'কে', Kat: 'কৎ', DhaGe: 'ধাগে', TiRaKiTa: 'তেরেকেটে' },
    hi: { Dha: 'धा', Dhin: 'धिन', Dhi: 'धि', Na: 'ना', Ta: 'ता', Tin: 'तिन', Ti: 'ति', Tu: 'तू', Ge: 'गे', Ke: 'के', Kat: 'कत', DhaGe: 'धागे', TiRaKiTa: 'तिरकिट' }
  };
  const bolName = (beat, mode) => { const j = beat.join(''); return (BOLS[mode] && BOLS[mode][j]) || j; };

  // ---- typed sargam ------------------------------------------------------------
  // One word is one beat. "SR" puts two notes in a beat. "-" holds, "," rests,
  // ".N" is the lower octave and "S'" the upper. Bangla letters work as well.
  const NAMES = [
    ['sa', 0], ['re', 2], ['ga', 4], ['ma', 5], ['pa', 7], ['dha', 9], ['ni', 11],
    ['সা', 0], ['রে', 2], ['রা', 2], ['গা', 4], ['মা', 5], ['পা', 7], ['ধা', 9], ['নি', 11], ['না', 11],
    ['জ্ঞা', 3], ['জ্ঞ', 3], ['হ্মা', 6], ['হ্ম', 6], ['ঋা', 1], ['ঋ', 1], ['দা', 8], ['দ', 8], ['ণা', 10], ['ণি', 10], ['ণ', 10],
    ['স', 0], ['র', 2], ['গ', 4], ['ম', 5], ['প', 7], ['ধ', 9], ['ন', 11]
  ];
  const KOMAL = { re: 1, ga: 3, dha: 8, ni: 10 };
  function readBeat(word) {
    const out = [];
    let i = 0, oct = 0;
    while (i < word.length) {
      const rest = word.slice(i), low = rest.toLowerCase();
      if (rest[0] === '.') { oct = -1; i++; continue; }
      if (rest[0] === '-') { out.push({ hold: 1 }); i++; continue; }
      if (rest[0] === ',' || rest[0] === '_') { out.push({ rest: 1 }); i++; continue; }
      let hit = null;
      for (const [n, d] of NAMES) if (low.startsWith(n)) {
        // a lower-case long name (re, ga, dha, ni) is komal, as printed on the keys
        hit = [n.length, rest[0] === n[0] && KOMAL[n] !== undefined ? KOMAL[n] : d];
        break;
      }
      if (!hit && DEG[rest[0]] !== undefined) hit = [1, DEG[rest[0]]];
      if (!hit) return null;
      i += hit[0];
      let up = 0, d = hit[1];
      if (word[i] === '#' && d === 5) { d = 6; i++; }
      while (word[i] === "'" || word[i] === '’') { up++; i++; }
      out.push({ n: d + 12 * (oct + up) }); oct = 0;
    }
    return out;
  }
  // -> { notes: [{ n, at, len, word }], beats, words, bad }
  function readSargam(text) {
    const notes = [], words = [], bad = [];
    let at = 0;
    for (const raw of text.replace(/\n/g, ' / ').split(/\s+/).filter(Boolean)) {
      if (raw === '|' || raw === '||') { words.push({ bar: 1 }); continue; }
      if (raw === '/') { if (words.length && !words[words.length - 1].line) words.push({ line: 1 }); continue; }
      const b = readBeat(raw);
      if (!b || !b.length) { bad.push(raw); continue; }
      const w = { parts: [], at };
      b.forEach((x, i) => {
        const t = at + i / b.length, len = 1 / b.length;
        if (x.n !== undefined) { notes.push({ n: x.n, at: t, len }); w.parts.push({ n: x.n, i: notes.length - 1 }); }
        else if (x.hold) { if (notes.length) { const p = notes[notes.length - 1]; if (Math.abs(p.at + p.len - t) < 1e-6) p.len += len; } w.parts.push({ hold: 1 }); }
        else w.parts.push({ rest: 1 });
      });
      words.push(w); at += 1;
    }
    return { notes, words, beats: at, bad };
  }

  // ---- lessons ---------------------------------------------------------------------
  // An alankar is a small cell of scale steps moved up the scale, then mirrored down.
  const ALANKARS = [
    ['Sa Re Ga Ma', [0]], ['Sa Sa Re Re', [0, 0]], ['Sa Re Ga, Re Ga Ma', [0, 1, 2]], ['Sa Re Ga Ma, Re Ga Ma Pa', [0, 1, 2, 3]],
    ['Sa Ga, Re Ma', [0, 2]], ['Sa Ma, Re Pa', [0, 3]], ['Sa Pa, Re Dha', [0, 4]], ['Sa Re Sa Re Ga', [0, 1, 0, 1, 2]],
    ['Sa Ga Re Sa', [0, 2, 1, 0]], ['Sa Re Ga Ma Ga Re', [0, 1, 2, 3, 2, 1]], ['Sa Re Ga, Sa Re Ga, Sa Re Ga Ma', [0, 1, 2, 0, 1, 2, 0, 1, 2, 3]]
  ];
  const TUNES = [
    ['Purano shei diner kotha (Auld lang syne)', ".P | S -S S G | R -S R G | S -S G P | D - - D / P -G G S | R -S R G | S -.D .D .P | S - - ,"],
    ['Ode to joy', "G G m P | P m G R | S S R G | G -R R - / G G m P | P m G R | S S R G | R -S S -"],
    ['Twinkle twinkle', "S S P P | D D P - | m m G G | R R S - / P P m m | G G R - | P P m m | G G R - / S S P P | D D P - | m m G G | R R S -"],
    ['Jingle bells', "G G G - | G G G - | G P S -R | G - - - / m m m -m | m G G GG | G R R G | R - P - / G G G - | G G G - | G P S -R | G - - - / m m m -m | m G G GG | P P m R | S - - -"],
    ['Happy birthday', "PP D P | S' N - | PP D P | R' S' - / PP P' G' | S' N D | m'm' G' S' | R' S' -"]
  ];
  const letter = n => { const o = Math.floor(n / 12); return (o < 0 ? '.' : '') + SWARA[mod(n, 12)].s + "'".repeat(Math.max(0, o)); };
  function alankar(i, scale) {
    const [name, cell] = ALANKARS[i], top = scale.length;      // step "top" is the upper Sa
    const at = d => scale[mod(d, top)] + 12 * Math.floor(d / top), up = [], down = [], reach = Math.max(...cell);
    if (cell.length === 1) {
      for (let d = 0; d <= top; d++) up.push(letter(at(d)));
      for (let d = top; d >= 0; d--) down.push(letter(at(d)));
      return { name, text: `${up.join(' ')} / ${down.join(' ')}`, unit: 4 };
    }
    for (let d = 0; d + reach <= top; d++) up.push(cell.map(c => letter(at(d + c))).join(' '));
    for (let d = top; d - reach >= 0; d--) down.push(cell.map(c => letter(at(d - c))).join(' '));
    return { name, text: `${up.join(' | ')} / ${down.join(' | ')}`, unit: cell.length };
  }

  return { WEST, SWARA, RAGAS, TAALS, ALANKARS, TUNES, bolName, saKey, ragaByName, scaleOf, clickTheka, readSargam, alankar, letter, mod };
})();
if (typeof module !== 'undefined') module.exports = Music;
