'use strict';
// オンライン端末風の画面。形と陰影は Rust（medal.wasm）が作り、ここは文字の型と操作だけを受け持つ。
// 入力した文字は canvas に描くだけで、HTML にも通信にも使わない。
{
const $ = id => document.getElementById(id);
const VIEW = 520, CARD = 690;
const FRONT = 0, BACK = 1;
const MOTIFS = ['日の出', '桜', '波と月', '流れ星', '街', '月桂樹', '花火', '万華鏡'];
const METALS = ['金', '銀', '銅'];
// 文字の欄と上限。貼り付けなど maxlength の外から来た値もここで切る。
const LIMIT = {top: 14, bottom: 16, name: 10, date: 14, word: 14};
const SCREEN_FONT = '"DotGothic16","MS Gothic",monospace';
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

/** ドット書体は線が細いので、縁取りで少し太らせて打つ。 */
function type(c, x, y, size) {
  pen.lineWidth = size * 0.025;
  pen.strokeText(c, x, y);
  pen.fillText(c, x, y);
}

function arc(list, n, radius, size, below) {
  if (!list.length) return;
  const px = size * n, R = radius * n / 2, gap = px * 0.16;
  pen.font = `${px}px ${SCREEN_FONT}`;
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
    type(c, 0, 0, px);
    pen.restore();
  });
}

const LEFT = 0.205, WIDTH = 0.59;
/** 左づめの 1 行。count 文字まで打ち、次に打つ位置（カーソル）を返す。 */
function line(list, count, n, y, size) {
  const px = size * n;
  pen.font = `${px}px ${SCREEN_FONT}`;
  const wide = list.map(c => pen.measureText(c).width);
  const total = wide.reduce((a, b) => a + b, 0), fit = Math.min(1, (WIDTH - size * 0.6) * n / (total || 1));
  pen.save();
  pen.translate(LEFT * n, y * n);
  pen.scale(fit, fit);
  let at = 0;
  list.forEach((c, i) => {
    if (i >= count) return;
    type(c, at + wide[i] / 2, 0, px);
    at += wide[i];
  });
  pen.restore();
  return LEFT * n + at * fit;
}

const backLines = () => [
  [letters('name'), 0.432, 0.105],
  [letters('word'), 0.537, 0.066],
  [letters('date'), 0.617, 0.058],
];

/** 見出しと状態行。型の両端にそろえる。 */
function pair(left, right, n, y) {
  const px = 0.04 * n;
  pen.font = `${px}px ${SCREEN_FONT}`;
  for (const [t, side] of [[left, 0], [right, 1]]) {
    const w = pen.measureText(t).width;
    type(t, side ? (LEFT + WIDTH) * n - w / 2 : LEFT * n + w / 2, y * n, px);
  }
}

/** 文字の型を描く。count は裏に打ち終えた文字数。 */
function drawText(face, n, count) {
  sheet.width = sheet.height = n;
  pen.fillStyle = pen.strokeStyle = '#fff';
  pen.lineJoin = 'round';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  if (face === FRONT) {
    arc(letters('top'), n, 0.7, 0.078, false);
    arc(letters('bottom'), n, 0.72, 0.062, true);
    return;
  }
  // 絵柄の番号。縁の符号と同じ値で、入力した文字は含まない
  const no = state.seed.toString(16).toUpperCase().padStart(8, '0');
  arc([...'TRAN: MDL1'], n, 0.665, 0.052, false);
  arc([...`NO. ${no}`], n, 0.67, 0.052, true);
  pair('MDLM02', '記念メダル', n, 0.302);
  const lines = backLines(), waiting = count === 0;
  let cursor;
  for (const [list, y, size] of lines) {
    const x = line(list, count, n, y, size);
    if (list.length && (count > 0 || !cursor)) cursor = [x, y, size];
    count -= list.length;
  }
  if (cursor) {
    const [x, y, size] = cursor;
    pen.fillRect(x + size * n * 0.1, (y - size * 0.42) * n, size * n * 0.42, size * n * 0.84);
  }
  pair('オンライン', waiting ? '入力待' : count >= 0 ? '刻印済' : '処理中', n, 0.71);
}

// ---- Rust の呼び出し ----
function build(face, n, count) {
  const at = wasm.begin(n);
  if (!at) throw new Error('size');
  drawText(face, n, count);
  const src = pen.getImageData(0, 0, n, n).data;
  const mask = new Uint8Array(wasm.memory.buffer, at, n * n);
  for (let i = 0; i < mask.length; i++) mask[i] = src[i * 4 + 3];
  if (!wasm.build(state.motif, face, state.seed)) throw new Error('build');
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
/** メッセージ行。番号の末尾は I=案内、E=誤り。 */
function say(code, text, kind = code.endsWith('E') ? 'err' : '') {
  $('msg').textContent = `${code} ${text}`;
  $('msg').className = kind;
}
const two = n => String(n).padStart(2, '0');
function tick() {
  const d = new Date();
  $('today').textContent = `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`;
  $('clock').textContent = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

// 番号で入れる項目: 欄の id、状態の名前、選択肢、並べる場所
const PICKS = [['sel', 'motif', MOTIFS, 'motifs'], ['met', 'metal', METALS, 'metals']];
const bad = id => $(id).getAttribute('aria-invalid') === 'true';

function sync() {
  for (const id of Object.keys(LIMIT)) if ($(id).value !== state[id]) $(id).value = state[id];
  for (const [id, key, , list] of PICKS) {
    if (!bad(id)) $(id).value = state[key] + 1;
    [...$(list).children].forEach((b, i) => b.setAttribute('aria-pressed', i === state[key]));
  }
  document.querySelectorAll('.f input').forEach(e => { e.readOnly = busy; });
  $('go').disabled = !wasm;
  $('golabel').textContent = busy ? 'とばす' : '刻印';
  $('sound').setAttribute('aria-pressed', state.sound);
  $('undo').setAttribute('aria-disabled', busy || !past.length);
  $('save').setAttribute('aria-disabled', busy || !state.done);
  for (const id of ['lucky', 'again', 'flip']) $(id).setAttribute('aria-disabled', busy);
  $('info').textContent = `${state.face === FRONT ? '表面' : '裏面'}  ${MOTIFS[state.motif]}  ${METALS[state.metal]}  ${state.done ? '刻印済' : '未刻印'}`;
  $('lock').textContent = busy ? 'X 処理中' : '入力可';
  $('lock').className = busy ? 'on' : '';
  $('mode').textContent = state.sound ? '音 ON' : '音 OFF';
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
  $('sel').removeAttribute('aria-invalid');
  say('MDL010I', `図柄は「${MOTIFS[motif]}」です`);
  turn(FRONT).then(() => show());
}
function metal(i) {
  state.metal = i;
  $('met').removeAttribute('aria-invalid');
  say('MDL011I', `素材は「${METALS[i]}」です`);
  paint($('medal'), VIEW);
  sync();
}
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** 番号の欄。範囲外は赤く示し、メダルは変えない。 */
function typed(id, key, names) {
  const v = $(id).value.normalize('NFKC');
  if (/^[1-9]$/.test(v) && +v <= names.length) {
    if (+v - 1 !== state[key] || bad(id)) (key === 'motif' ? choose(+v - 1, state.seed) : metal(+v - 1));
    return;
  }
  $(id).setAttribute('aria-invalid', 'true');
  if (v) say('MDL101E', `${key === 'motif' ? '図柄' : '素材'}は1から${names.length}の番号で入力してください`);
}

async function stamp() {
  if (busy) { skip = true; return; }
  for (const [id, key, names] of PICKS) {
    if (bad(id)) {
      say('MDL101E', `${key === 'motif' ? '図柄' : '素材'}は1から${names.length}の番号で入力してください`);
      $(id).focus();
      return;
    }
  }
  const total = backLines().reduce((a, [l]) => a + l.length, 0);
  if (!total) { say('MDL102E', '裏に刻む文字を入力してください'); $('name').focus(); return; }
  busy = true;
  skip = calm.matches;
  state.done = false;
  sync();
  try {
    say('MDL020I', '刻印を開始しました', 'run');
    await turn(BACK);
    show(0);
    await wait(250);
    const pace = Math.min(150, 4200 / total);
    for (let i = 1; i <= total && !skip; i++) {
      $('view').classList.add('hit');
      show(i);
      clank(false);
      $('msg').textContent = `MDL021I 刻印しています ${two(i)}/${two(total)}`;
      await wait(pace * 0.45);
      $('view').classList.remove('hit');
      await wait(pace * 0.55);
    }
    state.done = true;
    show();
    await wait(500);
    await turn(FRONT);
    clank(true);
    say('MDL000I', '刻印が終わりました。F8で画像を保存し、F9の投稿画面で添付してください');
  } catch {
    say('MDL901E', '刻印できませんでした。もう一度ENTERを押してください');
  } finally {
    $('view').classList.remove('hit');
    busy = false;
    sync();
  }
}

/** 表と裏を並べた 1600×900 の画像。画面と同じ端末風の枠をつける。 */
async function card() {
  const out = document.createElement('canvas');
  out.width = 1600;
  out.height = 900;
  const c = out.getContext('2d');
  c.fillStyle = '#050b08';
  c.fillRect(0, 0, 1600, 900);
  const glow = c.createRadialGradient(800, 430, 100, 800, 430, 900);
  glow.addColorStop(0, '#12301f');
  glow.addColorStop(1, '#12301f00');
  c.fillStyle = glow;
  c.fillRect(0, 0, 1600, 900);
  c.fillStyle = '#0005';
  for (let y = 2; y < 900; y += 4) c.fillRect(0, y, 1600, 1);
  const text = (t, x, y, size, color, align) => {
    c.font = `${size}px ${SCREEN_FONT}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(t, x, y);
  };
  text('MDLM02', 56, 68, 34, '#8fa8ff', 'left');
  text('記念メダル刻印機', 800, 72, 46, '#f4fff6', 'center');
  text('刻印済', 1544, 68, 34, '#fff25c', 'right');
  c.fillStyle = '#8fa8ff';
  c.fillRect(56, 832, 1488, 3);
  text(`図柄 . . ${MOTIFS[state.motif]}`, 56, 874, 32, '#6fe9f2', 'left');
  text(`素材 . . ${METALS[state.metal]}`, 1544, 874, 32, '#6fe9f2', 'right');
  const one = document.createElement('canvas');
  one.width = one.height = CARD;
  for (const [face, x] of [[FRONT, 75], [BACK, 835]]) {
    build(face, CARD, ALL);
    paint(one, CARD, state.metal, -0.5, 0.6);
    c.drawImage(one, x, 114);
  }
  show();
  return new Promise((ok, no) => out.toBlob(b => (b ? ok(b) : no(new Error('png'))), 'image/png'));
}
let saving = false;
async function save() {
  if (saving) return;
  if (!state.done) { say('MDL103E', 'まだ刻印していません。ENTERで刻印してから保存してください'); return; }
  saving = true;
  say('MDL030I', '画像を作成しています', 'run');
  try {
    const blob = await card(), filename = 'kinen-medal.png';
    if (self.claude?.use) {
      const downloads = await self.claude.use('downloads');
      if (!downloads) { say('MDL902E', 'この画面では保存できません'); return; }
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
    say('MDL031I', '画像を出力しました。F9の投稿画面で添付してください');
  } catch {
    say('MDL903E', '画像を保存しませんでした。F8でもう一度できます');
  } finally {
    saving = false;
  }
}

const KEYS = {F2: 'lucky', F3: 'undo', F4: 'again', F7: 'flip', F8: 'save', F9: 'post', F10: 'sound'};
const ACTIONS = {
  lucky: () => choose((state.motif + 1 + newSeed() % (MOTIFS.length - 1)) % MOTIFS.length, newSeed()),
  again: () => choose(state.motif, newSeed()),
  undo() {
    if (!past.length) { say('MDL104E', '前の図柄はありません'); return; }
    [state.motif, state.seed] = past.pop();
    $('sel').removeAttribute('aria-invalid');
    say('MDL012I', `図柄を「${MOTIFS[state.motif]}」に戻しました`);
    turn(FRONT).then(() => show());
  },
  flip: () => turn(state.face === FRONT ? BACK : FRONT),
  save,
};

// ---- 組み立て ----
function valid(saved) {
  // 再読み込み前の状態を戻すときも、型と範囲を確かめる
  if (!saved || typeof saved !== 'object') return;
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (int(saved.motif, MOTIFS.length - 1)) state.motif = saved.motif;
  if (int(saved.metal, METALS.length - 1)) state.metal = saved.metal;
  if (int(saved.seed, 0xffffffff)) state.seed = saved.seed;
  for (const k of ['done', 'sound']) if (typeof saved[k] === 'boolean') state[k] = saved[k];
  for (const k of Object.keys(LIMIT)) if (typeof saved[k] === 'string') state[k] = saved[k].slice(0, LIMIT[k]);
}

async function start(saved) {
  valid(saved);
  tick();
  setInterval(tick, 1000);
  try {
    const res = await fetch('medal.wasm');
    if (!res.ok) throw new Error('fetch');
    wasm = (await WebAssembly.instantiate(await res.arrayBuffer(), {})).instance.exports;
  } catch {
    say('MDL900E', '起動できません。ページを開き直してください');
    return;
  }
  for (const [id, key, names, list] of PICKS) {
    names.forEach((text, i) => {
      const b = document.createElement('button'), no = document.createElement('b');
      b.type = 'button';
      no.textContent = `${i + 1} `;
      b.append(no, text);
      b.addEventListener('click', () => { if (!busy) (key === 'motif' ? choose(i, state.seed) : metal(i)); });
      $(list).append(b);
    });
    $(id).addEventListener('focus', e => e.target.select());
    $(id).addEventListener('input', () => typed(id, key, names));
  }
  let typing = 0;
  for (const id of Object.keys(LIMIT)) {
    $(id).addEventListener('input', e => {
      state[id] = e.target.value;
      const front = id === 'top' || id === 'bottom';
      if (!front && state.done) {
        state.done = false;
        say('MDL013I', '裏の文字が変わりました。ENTERで刻印し直してください');
      }
      clearTimeout(typing);
      typing = setTimeout(async () => {
        if (busy) return;
        if (front) await turn(FRONT);
        await ready();
        if (!busy) { show(); sync(); }
      }, 120);
    });
  }
  for (const id of Object.keys(ACTIONS)) $(id).addEventListener('click', () => { if (!busy) ACTIONS[id](); });
  $('sound').addEventListener('click', () => { state.sound = !state.sound; sync(); });
  $('map').addEventListener('submit', e => { e.preventDefault(); stamp(); });
  addEventListener('keydown', e => {
    // 日本語変換を確定する ENTER では刻印しない
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229) && e.target.matches?.('input')) e.preventDefault();
    if (!Object.hasOwn(KEYS, e.key) || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (!e.repeat) $(KEYS[e.key]).click();
  });
  $('view').addEventListener('pointermove', e => {
    const b = $('medal').getBoundingClientRect();
    light.x = Math.max(-1, Math.min(1, (e.clientX - b.left) / b.width * 2 - 1));
    light.y = Math.max(-1, Math.min(1, 1 - (e.clientY - b.top) / b.height * 2));
    relight();
  });
  $('view').addEventListener('pointerleave', () => { light.x = -0.5; light.y = 0.6; relight(); });

  sync();
  show();
  say('MDL001I', state.done ? '刻印済みのメダルを表示しています' : '図柄の番号と文字を入力し、ENTERを押してください');
  await ready();
  if (!busy) show();
}
/** 日本語フォントは使う文字の分だけ届くので、文字が変わるたびに待つ。 */
function ready() {
  const text = Object.keys(LIMIT).flatMap(letters).join('');
  const fixed = `TRAN: MDLNO.0123456789ABCDEF記念メダル刻印機済処理中入力待オンライン図柄素材${MOTIFS.join('')}${METALS.join('')}`;
  return Promise.race([
    document.fonts.load(`34px ${SCREEN_FONT}`, text + fixed).catch(() => {}),
    new Promise(r => setTimeout(r, 3000)),
  ]);
}

const hot = self.claude?.hot;
hot?.snapshot?.(() => ({...state}));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
