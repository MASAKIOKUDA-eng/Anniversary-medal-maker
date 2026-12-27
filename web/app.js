'use strict';
// 刻印機の画面。形と陰影は Rust（medal.wasm）が作り、ここは文字の型と操作だけを受け持つ。
// 入力した文字は canvas に描くだけで、HTML にも通信にも使わない。
{
const $ = id => document.getElementById(id);
const VIEW = 520, CARD = 780;
const FRONT = 0, BACK = 1, SAMPLE = 2;
const MOTIFS = ['日の出', '桜', '波と月', '流れ星', '街', '月桂樹', '花火', '万華鏡'];
const METALS = ['金', '銀', '銅'];
const FACE_FONT = '"Shippori Mincho B1","Hiragino Mincho ProN",serif';
const STAMP_FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif';
// 文字の欄と上限。貼り付けなど maxlength の外から来た値もここで切る。
const LIMIT = {top: 14, bottom: 16, name: 10, date: 14, word: 14};
const calm = matchMedia('(prefers-reduced-motion:reduce)');

const today = new Date();
const state = {
  motif: 0, seed: 3, metal: 0, face: FRONT, done: false, sound: true,
  top: '旅の記念', bottom: 'ORIGINAL MEDAL', name: 'たび好き', word: 'また来るね',
  date: `${today.getFullYear()}.${today.getMonth() + 1}.${today.getDate()}`,
};
const past = [];
const light = {x: -0.5, y: 0.6};
let wasm, busy = false, skip = false, frame = 0;

// ---- 文字 ----
const splitter = self.Intl?.Segmenter && new Intl.Segmenter('ja', {granularity: 'grapheme'});
function letters(id) {
  // 制御文字・書字方向の制御・不可視文字を除く
  const s = String(state[id]).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '');
  const list = splitter ? Array.from(splitter.segment(s), g => g.segment) : Array.from(s);
  // 結合文字を大量に重ねた 1 文字は、先頭だけ残す
  return list.map(c => (c.length > 8 ? Array.from(c)[0] : c)).slice(0, LIMIT[id]);
}

const sheet = document.createElement('canvas');
const pen = sheet.getContext('2d', {willReadFrequently: true});

function arc(list, n, radius, size, below) {
  if (!list.length) return;
  pen.font = `800 ${size * n}px ${FACE_FONT}`;
  const R = radius * n / 2, gap = size * n * 0.16;
  const wide = list.map(c => pen.measureText(c).width + gap);
  const total = wide.reduce((a, b) => a + b, 0);
  const room = R * (below ? 2.35 : 2.75), fit = Math.min(1, room / total);
  let at = -total * fit / 2;
  list.forEach((c, i) => {
    const mid = (at + wide[i] * fit / 2) / R;
    at += wide[i] * fit;
    pen.save();
    pen.translate(n / 2, n / 2);
    pen.rotate(below ? -mid : mid);
    pen.translate(0, below ? R : -R);
    pen.scale(fit, fit);
    pen.fillText(c, 0, 0);
    pen.restore();
  });
}

function line(list, count, n, y, size, max) {
  if (!list.length) return;
  pen.font = `800 ${size * n}px ${STAMP_FONT}`;
  const wide = list.map(c => pen.measureText(c).width);
  const total = wide.reduce((a, b) => a + b, 0), fit = Math.min(1, max * n / total);
  pen.save();
  pen.translate(n / 2 - total * fit / 2, y * n);
  pen.scale(fit, fit);
  let at = 0;
  list.forEach((c, i) => { if (i < count) pen.fillText(c, at + wide[i] / 2, 0); at += wide[i]; });
  pen.restore();
}

const backLines = () => [
  [letters('name'), 0.475, 0.125, 0.66],
  [letters('word'), 0.62, 0.078, 0.62],
  [letters('date'), 0.735, 0.066, 0.48],
];

/** 文字の型を描く。count は裏に打ち終えた文字数。 */
function drawText(face, n, count) {
  sheet.width = sheet.height = n;
  pen.fillStyle = '#fff';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  if (face === FRONT) {
    arc(letters('top'), n, 0.732, 0.076, false);
    arc(letters('bottom'), n, 0.745, 0.062, true);
  } else if (face === BACK) {
    for (const [list, y, size, max] of backLines()) {
      line(list, count, n, y, size, max);
      count -= list.length;
    }
  }
}

// ---- Rust の呼び出し ----
function build(face, n, count, motif = state.motif, seed = state.seed) {
  const at = wasm.begin(n);
  if (!at) throw new Error('size');
  if (face !== SAMPLE) {
    drawText(face, n, count);
    const src = pen.getImageData(0, 0, n, n).data;
    const mask = new Uint8Array(wasm.memory.buffer, at, n * n);
    for (let i = 0; i < mask.length; i++) mask[i] = src[i * 4 + 3];
  }
  if (!wasm.build(motif, face, seed)) throw new Error('build');
}
function paint(canvas, n, metal = state.metal, lx = light.x, ly = light.y) {
  const at = wasm.shade(metal, lx, ly);
  if (!at) throw new Error('shade');
  // メモリは伸びることがあるので、毎回つかみ直して写す
  const px = new Uint8ClampedArray(wasm.memory.buffer, at, n * n * 4).slice();
  canvas.getContext('2d').putImageData(new ImageData(px, n, n), 0, 0);
}

const ALL = 99;
function show(count = state.done ? ALL : 0) {
  build(state.face, VIEW, count);
  paint($('medal'), VIEW);
  $('medal').setAttribute('aria-label', state.face === FRONT
    ? `メダルの表。${MOTIFS[state.motif]}、${letters('top').join('')}`
    : state.done ? `メダルの裏。${['name', 'word', 'date'].map(i => letters(i).join('')).join('、')}` : 'メダルの裏。まだ刻印されていません');
}
function relight() {
  frame ||= requestAnimationFrame(() => { frame = 0; if (!busy) paint($('medal'), VIEW); });
}

// ---- 音 ----
let audio;
function clank(low) {
  if (!state.sound) return;
  try {
    audio ||= new AudioContext();
    const t = audio.currentTime, gain = audio.createGain();
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (low ? 0.5 : 0.09));
    gain.connect(audio.destination);
    for (const f of low ? [523, 1319, 2093] : [180, 1470, 2310]) {
      const o = audio.createOscillator();
      o.type = low ? 'sine' : 'square';
      o.frequency.value = f;
      o.connect(gain);
      o.start(t);
      o.stop(t + (low ? 0.5 : 0.09));
    }
  } catch { /* 音が出せない環境ではそのまま進む */ }
}

// ---- 操作 ----
const wait = ms => new Promise(r => setTimeout(r, skip ? 0 : ms));
const say = t => { $('lamp').textContent = t; };

function sync() {
  for (const id of Object.keys(LIMIT)) if ($(id).value !== state[id]) $(id).value = state[id];
  document.querySelectorAll('[name=motif]').forEach(e => { e.checked = +e.value === state.motif; });
  document.querySelectorAll('[name=metal]').forEach(e => { e.checked = +e.value === state.metal; });
  $('flip').textContent = state.face === FRONT ? '裏を見る' : '表を見る';
  $('sound').textContent = state.sound ? '音 あり' : '音 なし';
  $('sound').setAttribute('aria-pressed', state.sound);
  $('undo').disabled = busy || !past.length;
  $('flip').disabled = $('lucky').disabled = $('again').disabled = busy;
  $('save').disabled = busy || !state.done;
  $('go').disabled = false;
  $('go').textContent = busy ? 'とばす' : state.done ? 'もう一度刻印する' : '刻印する';
  document.querySelectorAll('.panel input').forEach(e => { e.disabled = busy; });
}
async function turn(face) {
  if (state.face !== face) {
    $('medal').classList.add('edge');
    await wait(calm.matches ? 0 : 170);
    state.face = face;
    show();
    $('medal').classList.remove('edge');
  }
  sync();
}
function choose(motif, seed) {
  past.push([state.motif, state.seed]);
  if (past.length > 50) past.shift();
  state.motif = motif;
  state.seed = seed;
  say(`図柄は「${MOTIFS[motif]}」です`);
  turn(FRONT).then(() => show());
}
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

async function stamp() {
  if (busy) { skip = true; return; }
  const total = backLines().reduce((a, [l]) => a + l.length, 0);
  if (!total) { say('裏に刻む文字を入れてください'); $('name').focus(); return; }
  busy = true;
  skip = calm.matches;
  state.done = false;
  sync();
  const box = $('window');
  try {
    say('刻印しています');
    await turn(BACK);
    show(0);
    box.classList.add('busy');
    await wait(250);
    const pace = Math.min(150, 4200 / total);
    for (let i = 1; i <= total && !skip; i++) {
      box.classList.add('hit');
      show(i);
      clank(false);
      await wait(pace * 0.45);
      box.classList.remove('hit');
      await wait(pace * 0.55);
    }
    state.done = true;
    show();
    await wait(500);
    await turn(FRONT);
    clank(true);
    say('できあがりました');
    $('tip').textContent = '画像を保存し、Xの投稿画面で添付してください。画像は自動では付きません。';
  } finally {
    box.classList.remove('busy', 'hit');
    busy = false;
    sync();
  }
}

/** 表と裏を並べた 1600×900 の画像。 */
async function card() {
  const out = document.createElement('canvas');
  out.width = 1600;
  out.height = 900;
  const c = out.getContext('2d');
  c.fillStyle = '#ffc928';
  c.fillRect(0, 0, 1600, 900);
  c.fillStyle = '#d8301f';
  c.fillRect(0, 560, 1600, 340);
  c.fillStyle = '#9c1d12';
  c.fillRect(0, 560, 1600, 12);
  const one = document.createElement('canvas');
  one.width = one.height = CARD;
  for (const [face, x] of [[FRONT, 13], [BACK, 807]]) {
    build(face, CARD, ALL);
    paint(one, CARD, state.metal, -0.5, 0.6);
    c.save();
    c.shadowColor = '#0009';
    c.shadowBlur = 36;
    c.shadowOffsetY = 22;
    c.drawImage(one, x, 52);
    c.restore();
  }
  show();
  return new Promise((ok, no) => out.toBlob(b => (b ? ok(b) : no(new Error('png'))), 'image/png'));
}
async function save() {
  $('save').disabled = true;
  try {
    const blob = await card(), filename = 'kinen-medal.png';
    if (self.claude?.use) {
      const downloads = await self.claude.use('downloads');
      if (!downloads) { say('この画面では保存できません'); return; }
      await downloads.save({filename, data: blob});
    } else {
      const file = new File([blob], filename, {type: 'image/png'});
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [file]})) {
        await navigator.share({files: [file]});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    }
    say('画像を渡しました');
  } catch {
    say('保存しませんでした。もう一度押せます');
  } finally {
    sync();
  }
}

// ---- 組み立て ----
function option(name, i, text, face) {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = i;
  input.id = `${name}-${i}`;
  label.append(input, face, text);
  return label;
}
function valid(saved) {
  // 再読み込み前の状態を戻すときも、型と範囲を確かめる
  if (!saved || typeof saved !== 'object') return;
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (int(saved.motif, 7)) state.motif = saved.motif;
  if (int(saved.metal, 2)) state.metal = saved.metal;
  if (int(saved.seed, 0xffffffff)) state.seed = saved.seed;
  for (const k of ['done', 'sound']) if (typeof saved[k] === 'boolean') state[k] = saved[k];
  for (const k of Object.keys(LIMIT)) if (typeof saved[k] === 'string') state[k] = saved[k].slice(0, LIMIT[k]);
}

async function start(saved) {
  valid(saved);
  try {
    const res = await fetch('medal.wasm');
    if (!res.ok) throw new Error('fetch');
    wasm = (await WebAssembly.instantiate(await res.arrayBuffer(), {})).instance.exports;
  } catch {
    say('機械を動かせません。ページを開き直してください');
    return;
  }
  MOTIFS.forEach((text, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    build(SAMPLE, 128, 0, i, 3);
    paint(c, 128, 0, -0.5, 0.6);
    $('motifs').append(option('motif', i, text, c));
  });
  METALS.forEach((text, i) => {
    const s = document.createElement('span');
    s.className = `m${i}`;
    $('metals').append(option('metal', i, text, s));
  });

  $('motifs').addEventListener('change', e => choose(+e.target.value, state.seed));
  $('metals').addEventListener('change', e => { state.metal = +e.target.value; paint($('medal'), VIEW); sync(); });
  $('lucky').addEventListener('click', () => {
    choose((state.motif + 1 + newSeed() % (MOTIFS.length - 1)) % MOTIFS.length, newSeed());
  });
  $('again').addEventListener('click', () => choose(state.motif, newSeed()));
  $('undo').addEventListener('click', () => {
    [state.motif, state.seed] = past.pop();
    say(`図柄を「${MOTIFS[state.motif]}」に戻しました`);
    turn(FRONT).then(() => show());
  });
  let typing = 0;
  for (const id of Object.keys(LIMIT)) {
    $(id).addEventListener('input', e => {
      state[id] = e.target.value;
      const front = id === 'top' || id === 'bottom';
      if (!front && state.done) {
        state.done = false;
        say('刻印し直してください');
        $('tip').textContent = '裏の文字が変わりました。もう一度刻印してください。';
      }
      clearTimeout(typing);
      typing = setTimeout(async () => {
        if (busy) return;
        if (front) await turn(FRONT);
        await ready();
        if (!busy) show();
        $('save').disabled = !state.done;
        if (!state.done) $('go').textContent = '刻印する';
      }, 120);
    });
  }
  $('flip').addEventListener('click', () => turn(state.face === FRONT ? BACK : FRONT));
  $('sound').addEventListener('click', () => { state.sound = !state.sound; sync(); });
  $('panel').addEventListener('submit', e => { e.preventDefault(); stamp(); });
  $('save').addEventListener('click', save);
  $('window').addEventListener('pointermove', e => {
    const b = $('window').getBoundingClientRect();
    light.x = (e.clientX - b.left) / b.width * 2 - 1;
    light.y = 1 - (e.clientY - b.top) / b.height * 2;
    relight();
  });
  $('window').addEventListener('pointerleave', () => { light.x = -0.5; light.y = 0.6; relight(); });

  sync();
  show();
  say(state.done ? 'できあがりました' : '図柄と文字を決めて、刻印ボタンを押してください');
  await ready();
  if (!busy) show();
}
/** 日本語フォントは使う文字の分だけ届くので、文字が変わるたびに待つ。 */
function ready() {
  const face = letters('top').concat(letters('bottom')).join('') || 'あ';
  const mark = ['name', 'word', 'date'].flatMap(letters).join('') || 'あ';
  return Promise.race([
    Promise.allSettled([document.fonts.load(`800 40px ${FACE_FONT}`, face), document.fonts.load(`800 40px ${STAMP_FONT}`, mark)]),
    new Promise(r => setTimeout(r, 3000)),
  ]);
}

const hot = self.claude?.hot;
hot?.snapshot?.(() => ({...state}));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
