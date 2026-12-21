// === 自動生成ファイル: build.mjs が js/*.js を束ねたもの。直接編集しないこと。 ===
// 元ソースは js/ 以下のモジュール。再生成: node build.mjs
(function(){
'use strict';

/* ---- js/easing.js ---- */
// easing.js — イージング関数群。t は 0..1 を受け取り 0..1 を返す。
const Easings = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => t * (2 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => --t * t * t + 1,
  easeInOutCubic: (t) =>
    t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    if (t === 0) return 0;
    if (t === 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  easeOutBounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};
const EASING_NAMES = Object.keys(Easings);

// 0..1 のローカル時間に対してイージングを適用して返す
function applyEasing(name, t) {
  const fn = Easings[name] || Easings.linear;
  return fn(Math.min(1, Math.max(0, t)));
}

// a から b へ p(0..1) で線形補間
function lerp(a, b, p) {
  return a + (b - a) * p;
}


/* ---- js/status.js ---- */
// status.js — YMM4風の常設ステータスと「アイテム共通の中間点」システム。
//
// 設計(YMM4準拠):
//   - 中間点はアイテムに対して1セット(midpoints)。先頭=0, 末尾=1 を含む昇順の時刻列。
//   - 各常設ステータスは midpoints と同じ長さの values を持ち、各点での値を保持。
//   - 補間方法(interp)はステータスごとに区間ごとに持つ(=YMM4標準の「い」)。
//     interps[i] は「点 i-1 → 点 i」の区間の補間方法(i>=1)。interps[0] は未使用。
//
//   layer = {
//     ...
//     midpoints: [0, 0.4, 1],              // アイテム共通。常に [0,...,1]。
//     status: {
//       x:     { values:[v0,v1,v2], interps:[null,"accel","instant"] },
//       y:     { values:[...],      interps:[...] },
//       z, opacity, scale, aspect, angle: 同様
//     },
//     fadeIn, fadeOut, flipH, blend,
//   }
const INTERPOLATIONS = {
  linear:   { label: "直線移動",   fn: (p) => p },
  accel:    { label: "加速移動",   fn: (p) => p * p },
  decel:    { label: "減速移動",   fn: (p) => p * (2 - p) },
  accelDecel:{label: "加減速移動", fn: (p) => (p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p) },
  instant:  { label: "瞬間移動",   fn: (p) => (p >= 1 ? 1 : 0) },
  bounce:   { label: "バウンド",   fn: (p) => bounceOut(p) },
  elastic:  { label: "弾性",       fn: (p) => elasticOut(p) },
};
const INTERP_KEYS = Object.keys(INTERPOLATIONS);

function bounceOut(t) {
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}
function elasticOut(t) {
  const c4 = (2 * Math.PI) / 3;
  if (t === 0) return 0;
  if (t === 1) return 1;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}
const STATUS_KEYS = ["x", "y", "z", "opacity", "scale", "aspect", "angle"];

// 1ステータス分の初期化(値一定、アニメ無効)
// enabled=false のとき、そのステータスは常に values[0] の一定値(中間点を無視)。
// enabled=true で初めて midpoints に沿った段階変化が有効になる(=その行だけ中間点表示)。
function oneStatus(v) { return { values: [v], interps: [null], enabled: false }; }

const STATUS_BASE = { x: 0, y: 0, z: 0, opacity: 100, scale: 100, aspect: 100, angle: 0 };

// 常設ステータスの初期値。midpoints は呼び出し側で [0] を持つ。
function defaultStatus(x, y) {
  return {
    x: oneStatus(x), y: oneStatus(y), z: oneStatus(0),
    opacity: oneStatus(100), scale: oneStatus(100),
    aspect: oneStatus(100), angle: oneStatus(0),
  };
}

// レイヤーに midpoints/status が無い/壊れている場合に補う(旧データ互換も兼ねる)
function ensureStatus(layer) {
  if (!layer.midpoints || !Array.isArray(layer.midpoints) || layer.midpoints.length === 0) {
    layer.midpoints = [0];
  }
  if (!layer.status) layer.status = defaultStatus(0, 0);
  const n = layer.midpoints.length;
  for (const key of STATUS_KEYS) {
    let st = layer.status[key];
    if (!st || !Array.isArray(st.values)) st = layer.status[key] = oneStatus(STATUS_BASE[key]);
    if (typeof st.enabled !== "boolean") {
      // 旧データ: 複数値を持っていればアニメ有効とみなす
      st.enabled = Array.isArray(st.values) && st.values.length > 1;
    }
    // values を midpoints 長に合わせる(不足は直近値で埋め、超過は切り詰め)
    while (st.values.length < n) st.values.push(st.values[st.values.length - 1] ?? STATUS_BASE[key]);
    st.values.length = n;
    if (!Array.isArray(st.interps)) st.interps = [];
    while (st.interps.length < n) st.interps.push(st.interps.length === 0 ? null : "linear");
    st.interps.length = n;
    st.interps[0] = null;
  }
  return layer;
}

// midpoints と1ステータス(values/interps)から、ローカル進捗 local の値を評価
function evalStatusValue(midpoints, st, local) {
  const vals = st.values;
  // アニメ無効 or 中間点1つ → 常に単一値
  if (!st.enabled || !midpoints || midpoints.length <= 1) return vals[0];
  const mp = midpoints;
  if (local <= mp[0]) return vals[0];
  if (local >= mp[mp.length - 1]) return vals[vals.length - 1];
  for (let i = 0; i < mp.length - 1; i++) {
    const a = mp[i], b = mp[i + 1];
    if (local >= a && local <= b) {
      const span = Math.max(1e-6, b - a);
      const raw = (local - a) / span;
      const interp = st.interps[i + 1] || "linear"; // 区間 i→i+1 の補間
      const fn = (INTERPOLATIONS[interp] || INTERPOLATIONS.linear).fn;
      return vals[i] + (vals[i + 1] - vals[i]) * fn(raw);
    }
  }
  return vals[vals.length - 1];
}

// あるステータスのアニメを有効化し、現在位置 local に中間点を確保する。
// (イ方式: 中間点はアイテム共通。既存の点があればそれを使い、無ければ全ステータスに追加。)
// 戻り値: 有効化した時点で中間点が2つ以上になったら true。
function enableStatusAnimation(layer, key, local) {
  ensureStatus(layer);
  const st = layer.status[key];
  st.enabled = true;
  // 現在位置に中間点が無ければ共通中間点として追加
  const exists = layer.midpoints.some((m) => Math.abs(m - local) < 1e-4);
  if (!exists) addMidpoint(layer, local);
  // それでも中間点が1つ(例: local が端)なら、反対端にもう1点用意して段階変化できるようにする
  if (layer.midpoints.length === 1) {
    addMidpoint(layer, local < 0.5 ? 1 : 0);
  }
  return layer.midpoints.length >= 2;
}

// ステータスのアニメを無効化(単一値に戻す)。値は先頭中間点の値を採用。
function disableStatusAnimation(layer, key) {
  ensureStatus(layer);
  layer.status[key].enabled = false;
}

// レイヤーのローカル進捗(0..1)
function localProgress(layer, time) {
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
}

// 常設ステータスを time(グローバル秒)で評価してまとめて返す
function evalStatus(layer, time) {
  ensureStatus(layer);
  const mp = layer.midpoints;
  const local = localProgress(layer, time);
  const get = (name) => evalStatusValue(mp, layer.status[name], local);

  // フェード(秒数指定)
  let fade = 1;
  const inSec = layer.fadeIn || 0, outSec = layer.fadeOut || 0;
  const t = time - layer.start, dur = layer.end - layer.start;
  if (inSec > 0 && t < inSec) fade *= Math.max(0, t / inSec);
  if (outSec > 0 && t > dur - outSec) fade *= Math.max(0, (dur - t) / outSec);

  return {
    x: get("x"), y: get("y"), z: get("z"),
    opacity: (get("opacity") / 100) * fade,
    scale: get("scale") / 100,
    aspect: get("aspect") / 100,
    angle: (get("angle") * Math.PI) / 180,
    flipH: !!layer.flipH,
  };
}

// 中間点を local(0..1) に1つ追加。全ステータスの values/interps にも一斉に点を挿入する。
// 挿入点の値は、その時点の補間値(現在の見た目)を初期値にする。
function addMidpoint(layer, local) {
  ensureStatus(layer);
  local = Math.min(1, Math.max(0, local));
  const mp = layer.midpoints;
  // 既存の点に非常に近ければ追加しない
  if (mp.some((m) => Math.abs(m - local) < 1e-4)) return -1;

  // 挿入位置(ソート済みを保つ)
  let idx = mp.findIndex((m) => m > local);
  if (idx === -1) idx = mp.length;

  // 各ステータスの現在値(挿入前の補間値)を先に計算
  const insertValues = {};
  for (const key of STATUS_KEYS) {
    insertValues[key] = evalStatusValue(mp, layer.status[key], local);
  }

  mp.splice(idx, 0, local);
  for (const key of STATUS_KEYS) {
    const st = layer.status[key];
    st.values.splice(idx, 0, insertValues[key]);
    // 新しい区間の補間方法: 右隣(あれば)の補間を引き継ぐ、無ければ linear
    const inheritedInterp = st.interps[idx] || "linear";
    st.interps.splice(idx, 0, idx === 0 ? null : inheritedInterp);
    // 先頭が入れ替わった場合、interps[0] は null に、元先頭区間は linear 相当に整える
    if (idx === 0) st.interps[1] = st.interps[1] || "linear";
  }
  return idx;
}

// 中間点 index を削除(先頭/末尾も含め削除可だが、最低1点は残す)
function removeMidpoint(layer, index) {
  ensureStatus(layer);
  if (layer.midpoints.length <= 1) return;
  layer.midpoints.splice(index, 1);
  for (const key of STATUS_KEYS) {
    layer.status[key].values.splice(index, 1);
    layer.status[key].interps.splice(index, 1);
  }
  // interps[0] は常に null
  for (const key of STATUS_KEYS) if (layer.status[key].interps.length) layer.status[key].interps[0] = null;
}

// 中間点の時刻を移動(先頭0/末尾1は固定しない=自由移動。ソートは呼び出し側で保証)
function moveMidpoint(layer, index, newLocal) {
  const mp = layer.midpoints;
  const lo = index > 0 ? mp[index - 1] + 1e-3 : 0;
  const hi = index < mp.length - 1 ? mp[index + 1] - 1e-3 : 1;
  mp[index] = Math.min(hi, Math.max(lo, newLocal));
}


/* ---- js/history.js ---- */
// history.js — Undo/Redo(スナップショット方式)。
// 編集内容(レイヤー/中間点/エフェクト/プリセットパラメータ定義/尺/選択)を丸ごと記録する。
// 再生位置(state.time)は編集内容ではないので記録対象外(YMM4同様 Ctrl+Z の対象外)。
class History {
  constructor(limit = 60) {
    this.limit = limit;
    this.stack = [];   // スナップショット列
    this.index = -1;   // 現在位置
  }

  // 現在状態を snapshotFn() で取得し、記録する。直前と同一なら無視。
  commit(snapshotFn) {
    const snap = snapshotFn();
    const json = JSON.stringify(snap);
    if (this.index >= 0 && this.stack[this.index] === json) return; // 変化なし
    // 現在位置より先(やり直し分)を捨てる
    this.stack.length = this.index + 1;
    this.stack.push(json);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  canUndo() { return this.index > 0; }
  canRedo() { return this.index < this.stack.length - 1; }

  // 1つ戻す。復元すべきスナップショット(オブジェクト)を返す。戻せなければ null。
  undo() {
    if (!this.canUndo()) return null;
    this.index--;
    return JSON.parse(this.stack[this.index]);
  }

  // 1つ進める。復元オブジェクトを返す。進めなければ null。
  redo() {
    if (!this.canRedo()) return null;
    this.index++;
    return JSON.parse(this.stack[this.index]);
  }

  reset() { this.stack = []; this.index = -1; }
}


/* ---- js/effects.js ---- */
// effects.js — 映像エフェクトのスタック(順序あり)と適用。
//
// データモデル:
//   layer.effects = [ { type, params: {k:v}, anim: { paramKey: {values:[], interps:[]} } } , ... ]
//     - 上から順に適用(配列の先頭=最初に掛かる)。順序入れ替え/追加/削除可。
//     - params: 固定値。anim: そのパラメータに常設中間点(layer.midpoints)で時間変化を持たせる。
//
// 適用方式:
//   レイヤーの描画結果をオフスクリーンcanvas(プロジェクト全体サイズ)に取り、
//   各エフェクトがそれを加工して返す。最終結果を本canvasに合成する。
//
//   各エフェクト定義: { label, params:[定義...], apply(srcCanvas, p, g) -> canvas }
//     params 定義: { key, label, type:"number"|"color"|"angle", min, max, step, unit, animatable }

// 反復/ランダムの「移動方法」: 位相 phase(0..1) を 0..1 の係数に整形して返す。
// 直線=三角波(往復線形), 単振動=sin, 瞬間=矩形(ステップ)。戻り値は -1..1。
function waveShape(method, phase) {
  const t = ((phase % 1) + 1) % 1; // 0..1
  switch (method) {
    case "linear":  // 直線往復(三角波)
      return t < 0.5 ? (t * 4 - 1) : (3 - t * 4); // -1→1→-1
    case "instant": // 瞬間移動(前半 -1, 後半 +1)
      return t < 0.5 ? -1 : 1;
    case "sine":    // 単振動
    default:
      return Math.sin(t * Math.PI * 2);
  }
}

// シード付き疑似乱数(0..1)。同じ seed+index で再現可能。
function seededRand(seed, index) {
  let a = (Math.imul(seed | 0, 2654435761) ^ Math.imul(index | 0, 40503)) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 2246822507);
  a = Math.imul(a ^ (a >>> 13), 3266489909);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}

// ランダム系: 時刻 time(秒)を速さ speed で区切ったステップ間を、移動方法で補間した -1..1 を返す。
function randomSignal(method, seed, time, speed) {
  const phase = time * Math.max(0.01, speed);
  const i = Math.floor(phase);
  const frac = phase - i;
  const a = seededRand(seed, i) * 2 - 1;
  const b = seededRand(seed, i + 1) * 2 - 1;
  if (method === "instant") return a;
  if (method === "linear") return a + (b - a) * frac;           // 直線補間
  // 単振動っぽく: ease(sin)補間
  const e = (1 - Math.cos(frac * Math.PI)) / 2;
  return a + (b - a) * e;
}

function makeCanvas(w, h) {
  const c = (typeof OffscreenCanvas !== "undefined")
    ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement("canvas"), { width: w, height: h });
  // OffscreenCanvas も width/height を確実に設定
  c.width = w; c.height = h;
  return c;
}

// --- 各エフェクト定義 ---
const EFFECTS = {
  outline: {
    label: "縁取り",
    params: [
      { key: "color", label: "色", type: "color", default: "#ffffff" },
      { key: "size", label: "太さ", type: "number", min: 0, max: 100, step: 1, unit: "px", default: 4, animatable: true },
    ],
    apply(src, p, g) {
      const size = Math.max(0, Math.round(p.size));
      if (size === 0) return src;
      // 1) 元画像のシルエットを縁色で塗ったスタンプを作る
      const stamp = makeCanvas(src.width, src.height);
      const sctx = stamp.getContext("2d");
      sctx.drawImage(src, 0, 0);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = p.color;
      sctx.fillRect(0, 0, stamp.width, stamp.height);
      // 2) スタンプを円周方向に size ぶんずらして重ね、太らせた縁を作る
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      const steps = Math.max(16, Math.min(64, size * 4));
      for (let a = 0; a < steps; a++) {
        const ang = (a / steps) * Math.PI * 2;
        ctx.drawImage(stamp, Math.cos(ang) * size, Math.sin(ang) * size);
      }
      // 3) 元画像を上に重ねる
      ctx.drawImage(src, 0, 0);
      return out;
    },
  },

  shadow: {
    label: "影",
    params: [
      { key: "color", label: "影の色", type: "color", default: "#000000" },
      { key: "angle", label: "方向", type: "angle", min: 0, max: 360, step: 1, unit: "°", default: 135, animatable: true },
      { key: "distance", label: "距離", type: "number", min: 0, max: 400, step: 1, unit: "px", default: 12, animatable: true },
      { key: "blur", label: "にじみ", type: "number", min: 0, max: 100, step: 1, unit: "px", default: 8, animatable: true },
      { key: "opacity", label: "濃さ", type: "number", min: 0, max: 100, step: 1, unit: "%", default: 70, animatable: true },
    ],
    apply(src, p, g) {
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      const rad = (p.angle * Math.PI) / 180;
      const dx = Math.cos(rad) * p.distance, dy = Math.sin(rad) * p.distance;
      // 影(元画像のシルエットを色付け+ぼかし+オフセット)
      const sh = makeCanvas(src.width, src.height);
      const sctx = sh.getContext("2d");
      sctx.drawImage(src, 0, 0);
      sctx.globalCompositeOperation = "source-in";
      sctx.fillStyle = p.color;
      sctx.fillRect(0, 0, sh.width, sh.height);
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, p.opacity / 100));
      ctx.filter = p.blur > 0 ? `blur(${p.blur}px)` : "none";
      ctx.drawImage(sh, dx, dy);
      ctx.restore();
      // 本体
      ctx.filter = "none";
      ctx.globalAlpha = 1;
      ctx.drawImage(src, 0, 0);
      return out;
    },
  },

  colorAdjust: {
    label: "色調補正",
    params: [
      { key: "brightness", label: "明るさ", type: "number", min: 0, max: 300, step: 1, unit: "%", default: 100, animatable: true },
      { key: "contrast", label: "コントラスト", type: "number", min: 0, max: 300, step: 1, unit: "%", default: 100, animatable: true },
      { key: "saturate", label: "彩度", type: "number", min: 0, max: 300, step: 1, unit: "%", default: 100, animatable: true },
      { key: "hue", label: "色相", type: "angle", min: 0, max: 360, step: 1, unit: "°", default: 0, animatable: true },
    ],
    apply(src, p, g) {
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      ctx.filter = `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturate}%) hue-rotate(${p.hue}deg)`;
      ctx.drawImage(src, 0, 0);
      return out;
    },
  },

  blur: {
    label: "ぼかし",
    params: [
      { key: "amount", label: "ぼかし量", type: "number", min: 0, max: 100, step: 0.5, unit: "px", default: 4, animatable: true },
    ],
    apply(src, p, g) {
      if (p.amount <= 0) return src;
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      ctx.filter = `blur(${p.amount}px)`;
      ctx.drawImage(src, 0, 0);
      return out;
    },
  },

  mosaic: {
    label: "モザイク",
    params: [
      { key: "block", label: "粗さ", type: "number", min: 1, max: 100, step: 1, unit: "px", default: 12, animatable: true },
    ],
    apply(src, p, g) {
      const block = Math.max(1, p.block | 0);
      if (block <= 1) return src;
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      const sw = Math.max(1, Math.round(src.width / block));
      const sh = Math.max(1, Math.round(src.height / block));
      const small = makeCanvas(sw, sh);
      const sctx = small.getContext("2d");
      sctx.imageSmoothingEnabled = false;
      sctx.drawImage(src, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, sw, sh, 0, 0, out.width, out.height);
      return out;
    },
  },

  clip: {
    label: "クリッピング",
    params: [
      { key: "top", label: "上カット", type: "number", min: 0, max: 4096, step: 1, unit: "px", default: 0, animatable: true },
      { key: "bottom", label: "下カット", type: "number", min: 0, max: 4096, step: 1, unit: "px", default: 0, animatable: true },
      { key: "left", label: "左カット", type: "number", min: 0, max: 4096, step: 1, unit: "px", default: 0, animatable: true },
      { key: "right", label: "右カット", type: "number", min: 0, max: 4096, step: 1, unit: "px", default: 0, animatable: true },
    ],
    apply(src, p, g) {
      const out = makeCanvas(src.width, src.height);
      const ctx = out.getContext("2d");
      // 画面中心基準でカット矩形を作る(素材はおおむね中心付近に描かれる前提)
      const x = p.left, y = p.top;
      const w = out.width - p.left - p.right;
      const h = out.height - p.top - p.bottom;
      if (w <= 0 || h <= 0) return out; // 全カット=空
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.drawImage(src, 0, 0);
      ctx.restore();
      return out;
    },
  },

  // ====== モーション系(transform型) ======
  // transform(c) は {dx,dy,dAngle(deg),dScale(倍率加算),dOpacity(0..1倍率),reveal?} を返す。
  repeatMove: {
    label: "反復移動",
    motion: true,
    params: [
      { key: "angle", label: "方向", type: "angle", min: 0, max: 360, step: 1, unit: "°", default: 0, animatable: true },
      { key: "amp", label: "振幅", type: "number", min: 0, max: 2000, step: 1, unit: "px", default: 60, animatable: true },
      { key: "period", label: "周期", type: "number", min: 0.1, max: 20, step: 0.1, unit: "秒", default: 1 },
      { key: "method", label: "移動方法", type: "select", default: "sine",
        options: [["sine","単振動"],["linear","直線"],["instant","瞬間移動"]] },
    ],
    transform(c) {
      const s = waveShape(c.p.method, c.time / Math.max(0.1, c.p.period));
      const rad = (c.p.angle * Math.PI) / 180;
      return { dx: Math.cos(rad) * c.p.amp * s, dy: Math.sin(rad) * c.p.amp * s };
    },
  },
  repeatRotate: {
    label: "反復回転",
    motion: true,
    params: [
      { key: "amp", label: "最大角度", type: "number", min: 0, max: 720, step: 1, unit: "°", default: 20, animatable: true },
      { key: "period", label: "周期", type: "number", min: 0.1, max: 20, step: 0.1, unit: "秒", default: 1 },
      { key: "method", label: "回転方法", type: "select", default: "sine",
        options: [["sine","単振動"],["linear","直線"],["instant","瞬間移動"]] },
    ],
    transform(c) {
      return { dAngle: c.p.amp * waveShape(c.p.method, c.time / Math.max(0.1, c.p.period)) };
    },
  },
  randomMove: {
    label: "ランダム移動",
    motion: true,
    params: [
      { key: "maxDist", label: "最大移動距離", type: "number", min: 0, max: 2000, step: 1, unit: "px", default: 40, animatable: true },
      { key: "dirMode", label: "移動方向", type: "select", default: "any",
        options: [["any","360度"],["axis","直線上"]] },
      { key: "axis", label: "直線の角度", type: "angle", min: 0, max: 360, step: 1, unit: "°", default: 0 },
      { key: "method", label: "移動方法", type: "select", default: "sine",
        options: [["sine","単振動"],["linear","直線"],["instant","瞬間移動"]] },
      { key: "speed", label: "速さ", type: "number", min: 0.1, max: 30, step: 0.1, unit: "回/秒", default: 3 },
      { key: "seed", label: "シード", type: "number", min: 1, max: 9999, step: 1, default: 7 },
    ],
    transform(c) {
      const p = c.p, seed = p.seed | 0;
      if (p.dirMode === "axis") {
        const s = randomSignal(p.method, seed, c.time, p.speed);
        const rad = (p.axis * Math.PI) / 180;
        return { dx: Math.cos(rad) * p.maxDist * s, dy: Math.sin(rad) * p.maxDist * s };
      }
      // 360度: X/Y 別シードで動かし、円内に収める
      const sx = randomSignal(p.method, seed, c.time, p.speed);
      const sy = randomSignal(p.method, seed + 1000, c.time, p.speed);
      return { dx: sx * p.maxDist, dy: sy * p.maxDist };
    },
  },
  randomRotate: {
    label: "ランダム回転",
    motion: true,
    params: [
      { key: "maxAngle", label: "最大角度", type: "number", min: 0, max: 360, step: 1, unit: "°", default: 15, animatable: true },
      { key: "method", label: "回転方法", type: "select", default: "sine",
        options: [["sine","単振動"],["linear","直線"],["instant","瞬間移動"]] },
      { key: "speed", label: "速さ", type: "number", min: 0.1, max: 30, step: 0.1, unit: "回/秒", default: 3 },
      { key: "seed", label: "シード", type: "number", min: 1, max: 9999, step: 1, default: 7 },
    ],
    transform(c) {
      return { dAngle: c.p.maxAngle * randomSignal(c.p.method, c.p.seed | 0, c.time, c.p.speed) };
    },
  },
  flyIn: {
    label: "画面外から登場",
    motion: true,
    params: [
      { key: "dir", label: "方向", type: "select", default: "left",
        options: [["left","左から"],["right","右から"],["top","上から"],["bottom","下から"]] },
      { key: "duration", label: "所要時間", type: "number", min: 0.1, max: 10, step: 0.1, unit: "秒", default: 0.6 },
      { key: "ease", label: "動き方", type: "select", default: "decel",
        options: [["decel","減速"],["linear","直線"],["accel","加速"],["back","弾性(行き過ぎ)"]] },
    ],
    transform(c) {
      const t = Math.min(1, c.time / Math.max(0.01, c.p.duration)); // 0..1(登場の進行)
      if (t >= 1) return {};
      const e = easeFn(c.p.ease, t);
      const off = (1 - e); // 1=画面外, 0=定位置
      const W = c.g.width, H = c.g.height;
      const d = c.p.dir;
      const dx = d === "left" ? -W * off : d === "right" ? W * off : 0;
      const dy = d === "top" ? -H * off : d === "bottom" ? H * off : 0;
      return { dx, dy };
    },
  },
  flyOut: {
    label: "画面外へ退場",
    motion: true,
    params: [
      { key: "dir", label: "方向", type: "select", default: "right",
        options: [["left","左へ"],["right","右へ"],["top","上へ"],["bottom","下へ"]] },
      { key: "duration", label: "所要時間", type: "number", min: 0.1, max: 10, step: 0.1, unit: "秒", default: 0.6 },
      { key: "ease", label: "動き方", type: "select", default: "accel",
        options: [["accel","加速"],["linear","直線"],["decel","減速"]] },
    ],
    transform(c) {
      const total = c.layer.end - c.layer.start;
      const tStart = total - c.p.duration;
      if (c.time < tStart) return {};
      const t = Math.min(1, (c.time - tStart) / Math.max(0.01, c.p.duration));
      const e = easeFn(c.p.ease, t);
      const W = c.g.width, H = c.g.height, d = c.p.dir;
      const dx = d === "left" ? -W * e : d === "right" ? W * e : 0;
      const dy = d === "top" ? -H * e : d === "bottom" ? H * e : 0;
      return { dx, dy };
    },
  },
  center: {
    label: "中心位置",
    motion: true,
    params: [
      { key: "x", label: "中心X", type: "number", min: -2000, max: 2000, step: 1, unit: "px", default: 0, animatable: true },
      { key: "y", label: "中心Y", type: "number", min: -2000, max: 2000, step: 1, unit: "px", default: 0, animatable: true },
    ],
    transform(c) { return { pivotX: c.p.x, pivotY: c.p.y }; },
  },
  blink: {
    label: "点滅",
    motion: true,
    params: [
      { key: "period", label: "周期", type: "number", min: 0.1, max: 10, step: 0.1, unit: "秒", default: 0.5 },
      { key: "min", label: "最小不透明度", type: "number", min: 0, max: 100, step: 1, unit: "%", default: 0 },
    ],
    transform(c) {
      const s = (Math.sin((c.time / Math.max(0.1, c.p.period)) * Math.PI * 2) + 1) / 2; // 0..1
      const minv = c.p.min / 100;
      return { dOpacity: minv + (1 - minv) * s };
    },
  },
  zoomIn: {
    label: "ズーム登場",
    motion: true,
    params: [
      { key: "from", label: "開始倍率", type: "number", min: 0, max: 500, step: 1, unit: "%", default: 0 },
      { key: "duration", label: "所要時間", type: "number", min: 0.1, max: 10, step: 0.1, unit: "秒", default: 0.6 },
      { key: "ease", label: "動き方", type: "select", default: "decel",
        options: [["decel","減速"],["linear","直線"],["accel","加速"],["back","弾性(行き過ぎ)"]] },
    ],
    transform(c) {
      const t = Math.min(1, c.time / Math.max(0.01, c.p.duration));
      if (t >= 1) return {};
      const e = easeFn(c.p.ease, t);
      const from = c.p.from / 100;
      const factor = from + (1 - from) * e; // 現在の実効倍率
      return { scaleMul: factor };
    },
  },
  charReveal: {
    label: "一文字ずつ登場(テキスト)",
    motion: true,
    textOnly: true,
    params: [
      { key: "perChar", label: "1文字の間隔", type: "number", min: 0, max: 2, step: 0.01, unit: "秒", default: 0.06 },
      { key: "start", label: "開始", type: "number", min: 0, max: 10, step: 0.1, unit: "秒", default: 0 },
    ],
    transform(c) {
      // reveal(0..1) を返す。text ドロワーが参照する。
      // 全文字数は描画側で把握するため、ここでは「表示すべき文字数の目安」を時間から出す。
      const shownChars = Math.max(0, (c.time - c.p.start) / Math.max(0.001, c.p.perChar));
      return { charCount: shownChars };
    },
  },
};

// 登場/退場用のイージング
function easeFn(name, t) {
  t = Math.min(1, Math.max(0, t));
  switch (name) {
    case "linear": return t;
    case "accel": return t * t;
    case "decel": return t * (2 - t);
    case "back": { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
    default: return t * (2 - t);
  }
}
const EFFECT_TYPES = Object.keys(EFFECTS);

// エフェクト追加用の初期オブジェクト(paramsはdefaultで初期化, animは空)
function createEffect(type) {
  const def = EFFECTS[type];
  if (!def) return null;
  const params = {};
  for (const pr of def.params) params[pr.key] = pr.default;
  return { type, params, anim: {} };
}

// time における、あるエフェクトの実効パラメータ(中間点があれば評価)
function evalEffectParams(effect, layer, time) {
  const def = EFFECTS[effect.type];
  const out = {};
  const dur = Math.max(1e-6, layer.end - layer.start);
  const local = Math.min(1, Math.max(0, (time - layer.start) / dur));
  for (const pr of def.params) {
    const a = effect.anim && effect.anim[pr.key];
    if (a && a.enabled && a.values && a.values.length) {
      out[pr.key] = evalStatusValue(layer.midpoints, a, local);
    } else {
      out[pr.key] = effect.params[pr.key];
    }
  }
  return out;
}

// レイヤー描画結果 srcCanvas に「変形系(apply)」エフェクトを順に適用し、最終canvasを返す
function applyEffects(srcCanvas, layer, time, g) {
  let cur = srcCanvas;
  for (const eff of (layer.effects || [])) {
    const def = EFFECTS[eff.type];
    if (!def || !def.apply) continue; // motion系は apply を持たない
    const p = evalEffectParams(eff, layer, time);
    cur = def.apply(cur, p, g);
  }
  return cur;
}

// このレイヤーにエフェクトのうち apply(画像加工) を持つものがあるか
function hasPixelEffects(layer) {
  return (layer.effects || []).some((e) => EFFECTS[e.type] && EFFECTS[e.type].apply);
}

// モーション系(transform)を集計して、ステータスへのオフセットを返す。
// 戻り値: { dx, dy, dAngle(rad), scaleMul, opacityMul, pivotX, pivotY, charCount|null }
function collectMotion(layer, time, g, st) {
  const acc = { dx: 0, dy: 0, dAngleDeg: 0, scaleMul: 1, opacityMul: 1, pivotX: 0, pivotY: 0, charCount: null };
  for (const eff of (layer.effects || [])) {
    const def = EFFECTS[eff.type];
    if (!def || !def.motion || !def.transform) continue;
    const p = evalEffectParams(eff, layer, time);
    const r = def.transform({ p, time: time - layer.start, local: localOf(layer, time), layer, g, st }) || {};
    if (r.dx) acc.dx += r.dx;
    if (r.dy) acc.dy += r.dy;
    if (r.dAngle) acc.dAngleDeg += r.dAngle;
    if (r.scaleMul != null) acc.scaleMul *= r.scaleMul;
    if (r.dOpacity != null) acc.opacityMul *= r.dOpacity;
    if (r.pivotX) acc.pivotX += r.pivotX;
    if (r.pivotY) acc.pivotY += r.pivotY;
    if (r.charCount != null) acc.charCount = r.charCount;
  }
  return acc;
}
function localOf(layer, time) {
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
}


/* ---- js/gif-encoder.js ---- */
// gif-encoder.js — 依存なしの軽量アニメーションGIFエンコーダ。
// NeuQuant による色数削減 + LZW 圧縮。worker や CDN に依存しない。
// 使い方:
//   const enc = new GIFEncoder(width, height);
//   enc.setDelay(ms); enc.setRepeat(0); enc.start();
//   enc.addFrame(ctx);  // CanvasRenderingContext2D
//   const bytes = enc.finish(); // Uint8Array

// ---- NeuQuant (Anthony Dekker のアルゴリズムの移植版) ----
class NeuQuant {
  constructor(pixels, sample) {
    this.netsize = 256;
    this.prime1 = 499; this.prime2 = 491; this.prime3 = 487; this.prime4 = 503;
    this.minpicturebytes = 3 * this.prime4;
    this.maxnetpos = this.netsize - 1;
    this.netbiasshift = 4;
    this.ncycles = 100;
    this.intbiasshift = 16;
    this.intbias = 1 << this.intbiasshift;
    this.gammashift = 10;
    this.betashift = 10;
    this.beta = this.intbias >> this.betashift;
    this.betagamma = this.intbias << (this.gammashift - this.betashift);
    this.initrad = this.netsize >> 3;
    this.radiusbiasshift = 6;
    this.radiusbias = 1 << this.radiusbiasshift;
    this.initradius = this.initrad * this.radiusbias;
    this.radiusdec = 30;
    this.alphabiasshift = 10;
    this.initalpha = 1 << this.alphabiasshift;
    this.radbiasshift = 8;
    this.radbias = 1 << this.radbiasshift;
    this.alpharadbshift = this.alphabiasshift + this.radbiasshift;
    this.alpharadbias = 1 << this.alpharadbshift;

    this.pixels = pixels;
    this.samplefac = sample;
    this.network = [];
    this.netindex = new Int32Array(256);
    this.bias = new Int32Array(this.netsize);
    this.freq = new Int32Array(this.netsize);
    this.radpower = new Int32Array(this.netsize >> 3);

    for (let i = 0; i < this.netsize; i++) {
      const v = (i << (this.netbiasshift + 8)) / this.netsize;
      this.network[i] = new Float64Array([v, v, v, 0]);
      this.freq[i] = this.intbias / this.netsize;
      this.bias[i] = 0;
    }
  }

  buildColormap() { this.learn(); this.unbiasnet(); this.inxbuild(); }

  getColormap() {
    const map = [];
    const index = [];
    for (let i = 0; i < this.netsize; i++) index[this.network[i][3]] = i;
    let k = 0;
    for (let l = 0; l < this.netsize; l++) {
      const j = index[l];
      map[k++] = this.network[j][0] & 0xff;
      map[k++] = this.network[j][1] & 0xff;
      map[k++] = this.network[j][2] & 0xff;
    }
    return map;
  }

  unbiasnet() {
    for (let i = 0; i < this.netsize; i++) {
      this.network[i][0] >>= this.netbiasshift;
      this.network[i][1] >>= this.netbiasshift;
      this.network[i][2] >>= this.netbiasshift;
      this.network[i][3] = i;
    }
  }

  altersingle(alpha, i, b, g, r) {
    this.network[i][0] -= (alpha * (this.network[i][0] - b)) / this.initalpha;
    this.network[i][1] -= (alpha * (this.network[i][1] - g)) / this.initalpha;
    this.network[i][2] -= (alpha * (this.network[i][2] - r)) / this.initalpha;
  }

  alterneigh(radius, i, b, g, r) {
    const lo = Math.abs(i - radius);
    const hi = Math.min(i + radius, this.netsize);
    let j = i + 1, k = i - 1, m = 1;
    while (j < hi || k > lo) {
      const a = this.radpower[m++];
      if (j < hi) {
        const p = this.network[j++];
        p[0] -= (a * (p[0] - b)) / this.alpharadbias;
        p[1] -= (a * (p[1] - g)) / this.alpharadbias;
        p[2] -= (a * (p[2] - r)) / this.alpharadbias;
      }
      if (k > lo) {
        const p = this.network[k--];
        p[0] -= (a * (p[0] - b)) / this.alpharadbias;
        p[1] -= (a * (p[1] - g)) / this.alpharadbias;
        p[2] -= (a * (p[2] - r)) / this.alpharadbias;
      }
    }
  }

  contest(b, g, r) {
    let bestd = ~(1 << 31), bestbiasd = bestd, bestpos = -1, bestbiaspos = bestpos;
    for (let i = 0; i < this.netsize; i++) {
      const n = this.network[i];
      let dist = Math.abs(n[0] - b) + Math.abs(n[1] - g) + Math.abs(n[2] - r);
      if (dist < bestd) { bestd = dist; bestpos = i; }
      const biasdist = dist - ((this.bias[i]) >> (this.intbiasshift - this.netbiasshift));
      if (biasdist < bestbiasd) { bestbiasd = biasdist; bestbiaspos = i; }
      const betafreq = this.freq[i] >> this.betashift;
      this.freq[i] -= betafreq;
      this.bias[i] += betafreq << this.gammashift;
    }
    this.freq[bestpos] += this.beta;
    this.bias[bestpos] -= this.betagamma;
    return bestbiaspos;
  }

  inxbuild() {
    let previouscol = 0, startpos = 0;
    for (let i = 0; i < this.netsize; i++) {
      const p = this.network[i];
      let smallpos = i, smallval = p[1];
      for (let j = i + 1; j < this.netsize; j++) {
        const q = this.network[j];
        if (q[1] < smallval) { smallpos = j; smallval = q[1]; }
      }
      const q = this.network[smallpos];
      if (i !== smallpos) {
        for (let t = 0; t < 4; t++) { const tmp = q[t]; q[t] = p[t]; p[t] = tmp; }
      }
      if (smallval !== previouscol) {
        this.netindex[previouscol] = (startpos + i) >> 1;
        for (let j = previouscol + 1; j < smallval; j++) this.netindex[j] = i;
        previouscol = smallval; startpos = i;
      }
    }
    this.netindex[previouscol] = (startpos + this.maxnetpos) >> 1;
    for (let j = previouscol + 1; j < 256; j++) this.netindex[j] = this.maxnetpos;
  }

  learn() {
    const lengthcount = this.pixels.length;
    const alphadec = 30 + (this.samplefac - 1) / 3;
    const samplepixels = lengthcount / (3 * this.samplefac);
    let delta = ~~(samplepixels / this.ncycles);
    let alpha = this.initalpha;
    let radius = this.initradius;
    let rad = radius >> this.radiusbiasshift;
    if (rad <= 1) rad = 0;
    for (let i = 0; i < rad; i++)
      this.radpower[i] = alpha * (((rad * rad - i * i) * this.radbias) / (rad * rad));
    let step;
    if (lengthcount < this.minpicturebytes) { this.samplefac = 1; step = 3; }
    else if (lengthcount % this.prime1 !== 0) step = 3 * this.prime1;
    else if (lengthcount % this.prime2 !== 0) step = 3 * this.prime2;
    else if (lengthcount % this.prime3 !== 0) step = 3 * this.prime3;
    else step = 3 * this.prime4;
    let pix = 0, i = 0;
    while (i < samplepixels) {
      const b = (this.pixels[pix] & 0xff) << this.netbiasshift;
      const g = (this.pixels[pix + 1] & 0xff) << this.netbiasshift;
      const r = (this.pixels[pix + 2] & 0xff) << this.netbiasshift;
      const j = this.contest(b, g, r);
      this.altersingle(alpha, j, b, g, r);
      if (rad !== 0) this.alterneigh(rad, j, b, g, r);
      pix += step;
      if (pix >= lengthcount) pix -= lengthcount;
      i++;
      if (delta === 0) delta = 1;
      if (i % delta === 0) {
        alpha -= alpha / alphadec;
        radius -= radius / this.radiusdec;
        rad = radius >> this.radiusbiasshift;
        if (rad <= 1) rad = 0;
        for (let k = 0; k < rad; k++)
          this.radpower[k] = alpha * (((rad * rad - k * k) * this.radbias) / (rad * rad));
      }
    }
  }

  map(b, g, r) {
    let bestd = 1000, best = -1;
    let i = this.netindex[g], j = i - 1;
    while (i < this.netsize || j >= 0) {
      if (i < this.netsize) {
        const p = this.network[i];
        let dist = p[1] - g;
        if (dist >= bestd) i = this.netsize;
        else {
          i++;
          if (dist < 0) dist = -dist;
          let a = p[0] - b; if (a < 0) a = -a; dist += a;
          if (dist < bestd) {
            a = p[2] - r; if (a < 0) a = -a; dist += a;
            if (dist < bestd) { bestd = dist; best = p[3]; }
          }
        }
      }
      if (j >= 0) {
        const p = this.network[j];
        let dist = g - p[1];
        if (dist >= bestd) j = -1;
        else {
          j--;
          if (dist < 0) dist = -dist;
          let a = p[0] - b; if (a < 0) a = -a; dist += a;
          if (dist < bestd) {
            a = p[2] - r; if (a < 0) a = -a; dist += a;
            if (dist < bestd) { bestd = dist; best = p[3]; }
          }
        }
      }
    }
    return best;
  }
}

// ---- LZW エンコーダ (GIF 仕様) ----
class LZWEncoder {
  constructor(width, height, pixels, colorDepth) {
    this.EOF = -1;
    this.imgW = width; this.imgH = height; this.pixAry = pixels;
    this.initCodeSize = Math.max(2, colorDepth);
    this.accum = new Uint8Array(256);
    this.htab = new Int32Array(5003);
    this.codetab = new Int32Array(5003);
    this.cur_accum = 0; this.cur_bits = 0; this.a_count = 0;
    this.free_ent = 0; this.maxcode = 0; this.clear_flg = false;
    this.g_init_bits = 0; this.ClearCode = 0; this.EOFCode = 0;
    this.remaining = 0; this.curPixel = 0;
    this.BITS = 12; this.HSIZE = 5003;
    this.masks = [0x0000,0x0001,0x0003,0x0007,0x000F,0x001F,0x003F,0x007F,0x00FF,
      0x01FF,0x03FF,0x07FF,0x0FFF,0x1FFF,0x3FFF,0x7FFF,0xFFFF];
  }
  encode(out) {
    out.writeByte(this.initCodeSize);
    this.remaining = this.imgW * this.imgH;
    this.curPixel = 0;
    this.compress(this.initCodeSize + 1, out);
    out.writeByte(0);
  }
  compress(init_bits, out) {
    let fcode, c, i, ent, disp, hsize_reg, hshift;
    this.g_init_bits = init_bits;
    this.clear_flg = false;
    this.n_bits = this.g_init_bits;
    this.maxcode = this.MAXCODE(this.n_bits);
    this.ClearCode = 1 << (init_bits - 1);
    this.EOFCode = this.ClearCode + 1;
    this.free_ent = this.ClearCode + 2;
    this.a_count = 0;
    ent = this.nextPixel();
    hshift = 0;
    for (fcode = this.HSIZE; fcode < 65536; fcode *= 2) hshift++;
    hshift = 8 - hshift;
    hsize_reg = this.HSIZE;
    this.clHash(hsize_reg);
    this.output(this.ClearCode, out);
    outer: while ((c = this.nextPixel()) !== this.EOF) {
      fcode = (c << this.BITS) + ent;
      i = (c << hshift) ^ ent;
      if (this.htab[i] === fcode) { ent = this.codetab[i]; continue; }
      else if (this.htab[i] >= 0) {
        disp = hsize_reg - i; if (i === 0) disp = 1;
        do {
          if ((i -= disp) < 0) i += hsize_reg;
          if (this.htab[i] === fcode) { ent = this.codetab[i]; continue outer; }
        } while (this.htab[i] >= 0);
      }
      this.output(ent, out);
      ent = c;
      if (this.free_ent < 1 << this.BITS) {
        this.codetab[i] = this.free_ent++;
        this.htab[i] = fcode;
      } else this.clBlock(out);
    }
    this.output(ent, out);
    this.output(this.EOFCode, out);
  }
  MAXCODE(n) { return (1 << n) - 1; }
  nextPixel() {
    if (this.remaining === 0) return this.EOF;
    this.remaining--;
    return this.pixAry[this.curPixel++] & 0xff;
  }
  output(code, out) {
    this.cur_accum &= this.masks[this.cur_bits];
    if (this.cur_bits > 0) this.cur_accum |= code << this.cur_bits;
    else this.cur_accum = code;
    this.cur_bits += this.n_bits;
    while (this.cur_bits >= 8) {
      this.charOut(this.cur_accum & 0xff, out);
      this.cur_accum >>= 8; this.cur_bits -= 8;
    }
    if (this.free_ent > this.maxcode || this.clear_flg) {
      if (this.clear_flg) {
        this.maxcode = this.MAXCODE(this.n_bits = this.g_init_bits);
        this.clear_flg = false;
      } else {
        this.n_bits++;
        this.maxcode = this.n_bits === this.BITS ? 1 << this.BITS : this.MAXCODE(this.n_bits);
      }
    }
    if (code === this.EOFCode) {
      while (this.cur_bits > 0) {
        this.charOut(this.cur_accum & 0xff, out);
        this.cur_accum >>= 8; this.cur_bits -= 8;
      }
      this.flushChar(out);
    }
  }
  clBlock(out) { this.clHash(this.HSIZE); this.free_ent = this.ClearCode + 2; this.clear_flg = true; this.output(this.ClearCode, out); }
  clHash(hsize) { for (let i = 0; i < hsize; ++i) this.htab[i] = -1; }
  charOut(c, out) { this.accum[this.a_count++] = c; if (this.a_count >= 254) this.flushChar(out); }
  flushChar(out) { if (this.a_count > 0) { out.writeByte(this.a_count); out.writeBytes(this.accum, 0, this.a_count); this.a_count = 0; } }
}

class ByteArray {
  constructor() { this.data = []; }
  writeByte(v) { this.data.push(v & 0xff); }
  writeBytes(arr, off = 0, len = arr.length) { for (let i = 0; i < len; i++) this.data.push(arr[off + i] & 0xff); }
  writeUTF(s) { for (let i = 0; i < s.length; i++) this.data.push(s.charCodeAt(i) & 0xff); }
  getData() { return Uint8Array.from(this.data); }
}
class GIFEncoder {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.delay = 100; this.repeat = 0; this.sample = 10;
    this.out = new ByteArray();
    this.started = false; this.firstFrame = true;
    this.transIndex = 0; this.dispose = -1; this.transparent = null;
  }
  setDelay(ms) { this.delay = Math.round(ms); }
  setRepeat(n) { this.repeat = n; }
  setQuality(q) { this.sample = q < 1 ? 1 : q; }
  start() { this.out.writeUTF("GIF89a"); this.started = true; }

  addFrame(ctx) {
    const image = ctx.getImageData(0, 0, this.width, this.height).data;
    const nPix = this.width * this.height;
    this.pixels = new Uint8Array(nPix * 3);
    for (let i = 0, k = 0; i < nPix; i++) {
      const j = i * 4;
      this.pixels[k++] = image[j];
      this.pixels[k++] = image[j + 1];
      this.pixels[k++] = image[j + 2];
    }
    this.analyzePixels();
    if (this.firstFrame) {
      this.writeLSD();
      this.writePalette();
      if (this.repeat >= 0) this.writeNetscapeExt();
    }
    this.writeGraphicCtrlExt();
    this.writeImageDesc();
    if (!this.firstFrame) this.writePalette();
    this.writePixels();
    this.firstFrame = false;
  }

  analyzePixels() {
    const nq = new NeuQuant(this.pixels, this.sample);
    nq.buildColormap();
    this.colorTab = nq.getColormap();
    const nPix = this.pixels.length / 3;
    this.indexedPixels = new Uint8Array(nPix);
    for (let i = 0, k = 0; i < nPix; i++) {
      this.indexedPixels[i] = nq.map(
        this.pixels[k++] & 0xff, this.pixels[k++] & 0xff, this.pixels[k++] & 0xff
      );
    }
    this.colorDepth = 8; this.palSize = 7;
  }

  writeLSD() {
    this.writeShort(this.width); this.writeShort(this.height);
    this.out.writeByte(0x80 | 0x70 | this.palSize);
    this.out.writeByte(0); this.out.writeByte(0);
  }
  writePalette() {
    this.out.writeBytes(Uint8Array.from(this.colorTab));
    const n = 3 * 256 - this.colorTab.length;
    for (let i = 0; i < n; i++) this.out.writeByte(0);
  }
  writeNetscapeExt() {
    this.out.writeByte(0x21); this.out.writeByte(0xff); this.out.writeByte(11);
    this.out.writeUTF("NETSCAPE2.0");
    this.out.writeByte(3); this.out.writeByte(1);
    this.writeShort(this.repeat); this.out.writeByte(0);
  }
  writeGraphicCtrlExt() {
    this.out.writeByte(0x21); this.out.writeByte(0xf9); this.out.writeByte(4);
    this.out.writeByte(0); // no transparency/disposal
    this.writeShort(Math.round(this.delay / 10));
    this.out.writeByte(0); this.out.writeByte(0);
  }
  writeImageDesc() {
    this.out.writeByte(0x2c);
    this.writeShort(0); this.writeShort(0);
    this.writeShort(this.width); this.writeShort(this.height);
    if (this.firstFrame) this.out.writeByte(0);
    else this.out.writeByte(0x80 | this.palSize);
  }
  writePixels() {
    const enc = new LZWEncoder(this.width, this.height, this.indexedPixels, this.colorDepth);
    enc.encode(this.out);
  }
  writeShort(v) { this.out.writeByte(v & 0xff); this.out.writeByte((v >> 8) & 0xff); }

  finish() { this.out.writeByte(0x3b); return this.out.getData(); }
}


/* ---- js/zip.js ---- */
// zip.js — 依存なしの最小ZIP(store/無圧縮)ビルダー。連番PNGのまとめ用。
// 使い方:
//   const zip = new ZipBuilder();
//   zip.addFile("frame_0001.png", uint8array);
//   const blob = zip.build(); // Blob(application/zip)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function strBytes(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}
class ZipBuilder {
  constructor() { this.files = []; }

  addFile(name, data) {
    this.files.push({ name, data, crc: crc32(data) });
  }

  build() {
    const chunks = [];
    const central = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate =
      ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

    for (const f of this.files) {
      const nameBytes = strBytes(f.name);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0, true);
      local.setUint16(8, 0, true); // store
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, f.crc, true);
      local.setUint32(18, f.data.length, true);
      local.setUint32(22, f.data.length, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);

      chunks.push(new Uint8Array(local.buffer), nameBytes, f.data);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, dosTime, true);
      cen.setUint16(14, dosDate, true);
      cen.setUint32(16, f.crc, true);
      cen.setUint32(20, f.data.length, true);
      cen.setUint32(24, f.data.length, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint16(30, 0, true);
      cen.setUint16(32, 0, true);
      cen.setUint16(34, 0, true);
      cen.setUint16(36, 0, true);
      cen.setUint32(38, 0, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);

      offset += 30 + nameBytes.length + f.data.length;
    }

    const centralStart = offset;
    let centralSize = 0;
    for (const c of central) centralSize += c.length;

    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(4, 0, true);
    end.setUint16(6, 0, true);
    end.setUint16(8, this.files.length, true);
    end.setUint16(10, this.files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, centralStart, true);
    end.setUint16(20, 0, true);

    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], {
      type: "application/zip",
    });
  }
}


/* ---- js/renderer.js ---- */
// renderer.js — レイヤー描画エンジン(YMM4風 常設ステータス対応版)。
//
// 役割分担:
//   - 常設ステータス(X/Y/Z/不透明度/拡大率/縦横比/角度/左右反転)は renderFrame が
//     各ドロワーの"外側"で一律に適用する(translate/rotate/scale/globalAlpha)。
//   - 各ドロワーは「原点中心のローカル座標」に中身だけを描く。
//     → 素材固有の演出(焦げ/光沢/振り子 等)は props と tracks(従来方式)で保持。
//
// 旧データとの互換: props.x/y/opacity/rotation があっても、常設ステータス status が
// あればそちらを優先する。status が無い場合は defaultStatus を使う。



// 素材固有プロパティ(tracks=従来キーフレーム)の評価。常設ステータスとは別系統。
function evalProp(layer, prop, time) {
  const base = layer.props ? layer.props[prop] : undefined;
  const track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track || track.keys.length === 0) return base;
  const dur = Math.max(1e-6, layer.end - layer.start);
  const local = (time - layer.start) / dur;
  const keys = track.keys;
  if (local <= keys[0].t) return keys[0].v;
  if (local >= keys[keys.length - 1].t) return keys[keys.length - 1].v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (local >= a.t && local <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const p = applyEasing(b.ease || "linear", (local - a.t) / span);
      if (typeof a.v === "number") return lerp(a.v, b.v, p);
      return p < 1 ? a.v : b.v;
    }
  }
  return base;
}
function layerProgress(layer, time) {
  return localProgress(layer, time);
}

// 角丸矩形パス
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 各レイヤータイプの描画関数 ----
// 前提: ctx は既に常設ステータスで translate/rotate/scale/globalAlpha 済み。
//       各ドロワーは原点中心にローカル描画する(x/y/opacity/angle を自分で読まない)。
const drawers = {
  rect(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const radius = p("radius") || 0;
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    if (p("fill")) { ctx.fillStyle = layer.props.color || "#4fd1c5"; ctx.fill(); }
    if (p("strokeWidth") > 0) {
      ctx.lineWidth = p("strokeWidth");
      ctx.strokeStyle = layer.props.strokeColor || "#ffffff";
      ctx.stroke();
    }
  },

  // 円 / 楕円
  ellipse(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(0.1, w / 2), Math.max(0.1, h / 2), 0, 0, Math.PI * 2);
    if (p("fill")) { ctx.fillStyle = layer.props.color || "#4fd1c5"; ctx.fill(); }
    if (p("strokeWidth") > 0) {
      ctx.lineWidth = p("strokeWidth");
      ctx.strokeStyle = layer.props.strokeColor || "#ffffff";
      ctx.stroke();
    }
  },

  text(ctx, layer, time, g) {
    const P = layer.props;
    const p = (k) => evalProp(layer, k, time);
    const size = p("fontSize");
    const reveal = p("reveal");
    const text = P.text || "";
    const lines = text.split("\n");
    const weight = P.bold ? "bold " : "";
    const style = P.italic ? "italic " : "";
    ctx.font = `${style}${weight}${size}px ${P.font || "sans-serif"}`;
    ctx.fillStyle = P.color || "#ffffff";
    ctx.textBaseline = "middle";
    const align = P.align || "center"; // left/center/right
    ctx.textAlign = "left"; // 自前で配置するので left 固定
    const lineH = size * (P.lineHeight || 1.4);
    const spacing = P.letterSpacing || 0; // 文字間隔(px)
    const strokeOn = P.strokeColor && (P.strokeWidth || 0) > 0;

    const totalChars = text.replace(/\n/g, "").length || 1;
    // 一文字ずつ登場エフェクト(_charCount)があれば優先、無ければ reveal(0..1)
    let shown;
    if (layer._charCount != null) shown = Math.max(0, Math.min(totalChars, Math.floor(layer._charCount)));
    else shown = Math.round(totalChars * (reveal == null ? 1 : reveal));
    let count = 0;
    const startY = -((lines.length - 1) * lineH) / 2;

    // 1行の表示幅(文字間隔込み)
    const lineWidth = (chars) => {
      let w = 0;
      for (const ch of chars) w += ctx.measureText(ch).width + spacing;
      return Math.max(0, w - spacing);
    };

    for (let i = 0; i < lines.length; i++) {
      let out = "";
      for (const ch of lines[i]) if (count < shown) { out += ch; count++; }
      if (!out) continue;
      const y = startY + i * lineH;
      const w = lineWidth(out);
      let x = align === "center" ? -w / 2 : align === "right" ? -w : 0;
      // 文字ごとに描く(文字間隔対応)
      for (const ch of out) {
        if (strokeOn) {
          ctx.lineWidth = P.strokeWidth;
          ctx.strokeStyle = P.strokeColor;
          ctx.strokeText(ch, x, y);
        }
        ctx.fillText(ch, x, y);
        x += ctx.measureText(ch).width + spacing;
      }
      // 下線 / 打ち消し線
      if (P.underline || P.strikethrough) {
        const x0 = align === "center" ? -w / 2 : align === "right" ? -w : 0;
        ctx.strokeStyle = P.color || "#ffffff";
        ctx.lineWidth = Math.max(1, size / 16);
        if (P.underline) line(ctx, x0, y + size * 0.42, x0 + w, y + size * 0.42);
        if (P.strikethrough) line(ctx, x0, y, x0 + w, y);
      }
    }
  },

  image(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const img = g.images[layer.props.src];
    const w = p("w"), h = p("h");
    if (img && img.complete && img.naturalWidth) {
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fillStyle = "#2b3245"; ctx.fill();
      ctx.strokeStyle = "#4a5578"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8892b0"; ctx.font = "14px sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.label || "画像", 0, 0);
    }
  },

  metalPlate(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const radius = p("radius");
    const sweep = p("sweep");
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    const base = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    base.addColorStop(0, "#9aa3b2");
    base.addColorStop(0.5, "#6b7280");
    base.addColorStop(0.5, "#5b616e");
    base.addColorStop(1, "#3c4250");
    ctx.fillStyle = base; ctx.fill();
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.clip();
    const sx = -w * 0.8 + sweep * w * 1.6;
    const grad = ctx.createLinearGradient(sx - w * 0.2, -h, sx + w * 0.2, h);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(-w, -h, 2 * w, 2 * h);
    ctx.restore();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.stroke();
  },

  burningPaper(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const burn = p("burn");
    const fire = p("fire");
    const seed = layer.props.seed || 7;
    const rnd = mulberry32(seed);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fillStyle = layer.props.color || "#f5f0e1"; ctx.fill();
    if (layer.props.text) {
      ctx.fillStyle = "#333"; ctx.font = "18px serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.text, 0, 0);
    }
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4); ctx.clip();
    const burnH = h * burn;
    const cols = 40, colW = w / cols;
    ctx.fillStyle = "#1a1410";
    for (let i = 0; i < cols; i++) {
      const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
      ctx.fillRect(-w / 2 + i * colW, -h / 2, colW + 1, Math.max(0, burnH + jitter));
    }
    if (burn > 0.02 && burn < 0.99) {
      ctx.fillStyle = "rgba(255,120,20,0.8)";
      for (let i = 0; i < cols; i++) {
        const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
        const y = -h / 2 + Math.max(0, burnH + jitter);
        ctx.fillRect(-w / 2 + i * colW, y - 3, colW + 1, 4);
      }
    }
    ctx.restore();
    if (fire > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const flames = 60;
      for (let i = 0; i < flames; i++) {
        const tt = i / flames;
        const edge = -w / 2 + tt * w;
        const flicker = rnd();
        const fh = (20 + flicker * 40) * fire;
        const baseY = -h / 2 + h * burn;
        const grad = ctx.createLinearGradient(0, baseY, 0, baseY - fh);
        grad.addColorStop(0, "rgba(255,80,0,0.0)");
        grad.addColorStop(0.3, "rgba(255,120,0,0.6)");
        grad.addColorStop(0.7, "rgba(255,200,40,0.7)");
        grad.addColorStop(1, "rgba(255,255,180,0.0)");
        ctx.fillStyle = grad;
        const fw = 8 + flicker * 10;
        ctx.beginPath();
        ctx.moveTo(edge - fw / 2, baseY);
        ctx.quadraticCurveTo(edge, baseY - fh, edge + fw / 2, baseY);
        ctx.fill();
      }
      ctx.restore();
    }
  },

  // 回転する十字の半直線ワイプ(ローカル中心)。角度は素材固有の spin で持つ。
  crossWipe(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const spin = (p("spin") || 0) * Math.PI / 180; // 素材固有の回転
    const extend = p("extend");
    const maxLen = Math.hypot(g.width, g.height);
    const target = g.images[layer.props.revealSrc];
    if (target && target.complete && target.naturalWidth) {
      ctx.save();
      const reveal = Math.min(1, extend);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const start = spin - Math.PI;
      ctx.arc(0, 0, maxLen, start, start + Math.PI * 2 * reveal);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(target, -g.width / 2, -g.height / 2, g.width, g.height);
      ctx.restore();
    }
    ctx.save();
    ctx.rotate(spin);
    ctx.strokeStyle = layer.props.color || "#ffffff";
    ctx.lineWidth = p("lineWidth") || 3;
    ctx.shadowColor = layer.props.color || "#ffffff";
    ctx.shadowBlur = 12;
    const len = maxLen * extend;
    for (let a = 0; a < 4; a++) {
      ctx.save();
      ctx.rotate((a * Math.PI) / 2);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  },

  // ブランコ: ピボットは原点。振り子の揺れは素材固有。
  swing(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const len = p("length");
    const amp = p("amplitude");
    const prog = localProgress(layer, time);
    const decay = Math.exp(-prog * (layer.props.damping || 1.5));
    const angle = (amp * decay * Math.sin(prog * Math.PI * 2 * (layer.props.cycles || 3))) * Math.PI / 180;
    const w = p("w"), h = p("h");
    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = layer.props.ropeColor || "#8a7a5c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, 0); ctx.lineTo(-w / 2 + 6, len);
    ctx.moveTo(w / 2 - 6, 0); ctx.lineTo(w / 2 - 6, len);
    ctx.stroke();
    roundRectPath(ctx, -w / 2, len, w, h, 6);
    ctx.fillStyle = layer.props.color || "#b5651d"; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#555"; ctx.fill();
    ctx.restore();
  },
};

// 合成モード名 → canvas globalCompositeOperation
const BLEND_MAP = {
  normal: "source-over", add: "lighter", screen: "screen",
  multiply: "multiply", overlay: "overlay", lighten: "lighten", darken: "darken",
};

// レイヤーの「中身」を、常設ステータス+モーションを適用して描く(ピクセルエフェクト前の素の絵)
function paintLayerContent(ctx, layer, time, g, st, motion) {
  const fn = drawers[layer.type];
  if (!fn) return;
  const m = motion || {};
  ctx.save();
  // 位置 = 画面中心 + ステータスX/Y + モーションのdx/dy
  const px = g.width / 2 + st.x + (m.dx || 0);
  const py = g.height / 2 + st.y + (m.dy || 0);
  ctx.translate(px, py);
  // 中心(ピボット)オフセット: 回転/拡大の基準をずらす
  const pivX = m.pivotX || 0, pivY = m.pivotY || 0;
  ctx.translate(pivX, pivY);
  ctx.rotate(st.angle + ((m.dAngleDeg || 0) * Math.PI) / 180);
  const smul = m.scaleMul != null ? m.scaleMul : 1;
  const sx = st.scale * st.aspect * smul * (st.flipH ? -1 : 1);
  const sy = st.scale * smul;
  ctx.scale(sx, sy);
  ctx.translate(-pivX, -pivY);
  // 一文字ずつ登場: text ドロワーが参照する一時フィールド
  layer._charCount = (m.charCount != null) ? m.charCount : null;
  fn(ctx, layer, time, g);
  layer._charCount = null;
  ctx.restore();
}

// レイヤー1枚を描画(ピクセルエフェクトがあればオフスクリーン経由で加工)
function drawLayer(ctx, layer, time, g) {
  const fn = drawers[layer.type];
  if (!fn) return;
  const st = evalStatus(layer, time);
  const motion = collectMotion(layer, time, g, st);
  const alpha = Math.min(1, Math.max(0, st.opacity * (motion.opacityMul != null ? motion.opacityMul : 1)));
  const blend = BLEND_MAP[layer.blend] || "source-over";

  if (!hasPixelEffects(layer)) {
    // ピクセル加工なし: 直描き(モーションは適用)
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = blend;
    paintLayerContent(ctx, layer, time, g, st, motion);
    ctx.restore();
    return;
  }

  // ピクセルエフェクトあり: オフスクリーンに素の絵(モーション込み)を描き、加工して合成
  const off = g.getScratch(g.width, g.height);
  const octx = off.getContext("2d");
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.clearRect(0, 0, off.width, off.height);
  paintLayerContent(octx, layer, time, g, st, motion);
  const result = applyEffects(off, layer, time, g);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = blend;
  ctx.drawImage(result, 0, 0);
  ctx.restore();
}

// プロジェクト全体を time(秒)でキャンバスに描画
// スクラッチcanvasのファクトリ(エフェクト用オフスクリーン)
function makeScratch(w, h) {
  const c = (typeof OffscreenCanvas !== "undefined")
    ? new OffscreenCanvas(w, h)
    : (typeof document !== "undefined" ? document.createElement("canvas") : null);
  if (!c) return null;
  c.width = w; c.height = h;
  return c;
}
function renderFrame(ctx, project, time, resources) {
  const g = {
    width: project.width,
    height: project.height,
    images: (resources && resources.images) || {},
    getScratch: (w, h) => makeScratch(w, h),
  };
  ctx.clearRect(0, 0, project.width, project.height);
  ctx.fillStyle = project.bg || "#0d1117";
  ctx.fillRect(0, 0, project.width, project.height);

  // row(レイヤー層) 昇順 → z(ステータス) で安定ソート。小さいほど奥。
  const visible = project.layers
    .filter((l) => !l.hidden && time >= l.start && time <= l.end)
    .map((l, i) => ({ l, i, z: evalStatus(l, time).z, row: l.row || 0 }))
    .sort((a, b) => (a.row - b.row) || (a.z - b.z) || (a.i - b.i));

  for (const { l } of visible) drawLayer(ctx, l, time, g);
}


/* ---- js/presets.js ---- */
// presets.js — プリセット素材ライブラリ(常設ステータス対応版)。
//
// 各プリセットは「中身(type) + 常設ステータス(status) + 素材固有props/tracks」の組。
// 常設ステータス X/Y は「画面中心からのオフセット」で表す(0,0 = 中央)。
//
// 分類(category): composed / effect / transition / motion / style

let uid = 0;
const nid = () => `L${++uid}_${Math.random().toString(36).slice(2, 6)}`;

// オーサリング用ヘルパ: ステータスごとのキーフレームを宣言し、
// layer() が「アイテム共通の中間点(midpoints) + 各ステータスの values/interps」に compile する。
//   hold(v)                → 値一定(キーフレーム1点 @t=0)
//   anim(v0, v1, interp, t0, t1) → t0→t1 で v0→v1(区間 t1 の補間が interp)
const hold = (v) => [{ t: 0, v }];
const anim = (v0, v1, interp = "linear", t0 = 0, t1 = 1) => [
  { t: t0, v: v0 },
  { t: t1, v: v1, interp },
];

const STATUS_DEFAULT = { x: 0, y: 0, z: 0, opacity: 100, scale: 100, aspect: 100, angle: 0 };

// ステータス別キーフレーム(authoring)を、共通midpoints + 各values/interpsへ変換
function compileStatus(authored) {
  authored = authored || {};
  // 1) 全ステータスのキーフレーム時刻の和集合を midpoints にする(0 は必ず含む)
  const times = new Set([0]);
  for (const key of STATUS_KEYS) {
    const kf = authored[key];
    if (kf) for (const k of kf) times.add(round3(k.t));
  }
  const midpoints = [...times].sort((a, b) => a - b);

  // 2) 各ステータスを midpoints に合わせて評価(線形保持)
  const status = {};
  for (const key of STATUS_KEYS) {
    const authoredKf = authored[key] && authored[key].length ? authored[key] : null;
    const kf = authoredKf ? sortKf(authoredKf) : [{ t: 0, v: STATUS_DEFAULT[key] }];
    const values = [];
    const interps = [];
    midpoints.forEach((t, i) => {
      values.push(sampleKf(kf, t));
      if (i === 0) { interps.push(null); return; }
      const exact = kf.find((k) => round3(k.t) === t);
      interps.push((exact && exact.interp) ? exact.interp : "linear");
    });
    // このステータスが実際に動く(キーフレームが2点以上)なら enabled=true
    const enabled = !!authoredKf && kf.length > 1;
    status[key] = { values, interps, enabled };
  }
  return { midpoints, status };
}
function sortKf(kf) { return [...kf].sort((a, b) => a.t - b.t); }
function sampleKf(kf, t) {
  if (t <= kf[0].t) return kf[0].v;
  if (t >= kf[kf.length - 1].t) return kf[kf.length - 1].v;
  for (let i = 0; i < kf.length - 1; i++) {
    const a = kf[i], b = kf[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const raw = (t - a.t) / span;
      const fn = (INTERPOLATIONS[b.interp] || INTERPOLATIONS.linear).fn;
      return a.v + (b.v - a.v) * fn(raw);
    }
  }
  return kf[kf.length - 1].v;
}
const round3 = (v) => Math.round(v * 1000) / 1000;

function layer(opts) {
  const { midpoints, status } = compileStatus(opts.status);
  return {
    id: nid(),
    name: opts.name,
    type: opts.type,
    start: opts.start ?? 0,
    end: opts.end ?? 3,
    row: opts.row ?? 0,
    color: opts.color || "#5570e8",
    note: "",
    locked: false,
    hidden: false,
    blend: "normal",
    flipH: false,
    fadeIn: opts.fadeIn ?? 0,
    fadeOut: opts.fadeOut ?? 0,
    midpoints,
    status,
    props: opts.props || {},
    tracks: opts.tracks || [],
    effects: [],
  };
}

// テキスト素材の標準プロパティ(YMM4のテキスト項目に相当)
function textProps(overrides = {}) {
  return Object.assign({
    text: "テキスト", fontSize: 48, color: "#ffffff",
    font: "sans-serif", align: "center", lineHeight: 1.4, letterSpacing: 0,
    bold: false, italic: false, underline: false, strikethrough: false,
    strokeWidth: 0, strokeColor: "#000000",
  }, overrides);
}
// テキスト素材の標準パラメータ(右パネルに出す編集項目)
function textParams(id) {
  return [
    { layer: id, prop: "text", label: "本文", type: "textarea" },
    { layer: id, prop: "fontSize", label: "文字サイズ", type: "number", min: 4, max: 400 },
    { layer: id, prop: "font", label: "フォント", type: "select",
      options: [["sans-serif","ゴシック"],["serif","明朝"],["monospace","等幅"]] },
    { layer: id, prop: "align", label: "文字揃え", type: "select",
      options: [["center","中央"],["left","左"],["right","右"]] },
    { layer: id, prop: "lineHeight", label: "行の高さ(倍)", type: "number", min: 0.5, max: 4, step: 0.1 },
    { layer: id, prop: "letterSpacing", label: "文字間隔(px)", type: "number", min: -20, max: 100, step: 1 },
    { layer: id, prop: "bold", label: "太字", type: "checkbox" },
    { layer: id, prop: "italic", label: "斜体", type: "checkbox" },
    { layer: id, prop: "underline", label: "下線", type: "checkbox" },
    { layer: id, prop: "strikethrough", label: "打ち消し線", type: "checkbox" },
    { layer: id, prop: "color", label: "文字色", type: "color" },
    { layer: id, prop: "strokeWidth", label: "縁取りの太さ", type: "number", min: 0, max: 40 },
    { layer: id, prop: "strokeColor", label: "縁取りの色", type: "color" },
  ];
}
const PRESETS = [
  // 1) 合成: 枠が回転しながら出現 → その後テキスト出現
  {
    id: "rotate-frame-text",
    name: "回転枠＋テキスト出現",
    category: "composed",
    desc: "枠が時計回りに回転しながら現れ、その後に文字が出現。枠とテキストは別レイヤーで編集可。",
    build() {
      const frame = layer({
        name: "枠", type: "rect", start: 0, end: 3, row: 0, color: "#4fd1c5",
        status: {
          angle: anim(-90, 0, "decel", 0, 0.4),
          opacity: anim(0, 100, "decel", 0, 0.2),
        },
        props: { w: 420, h: 220, radius: 16, fill: false, strokeWidth: 4, strokeColor: "#4fd1c5" },
        tracks: [{ prop: "w", keys: [{ t: 0, v: 40 }, { t: 0.4, v: 420, ease: "easeOutBack" }] }],
      });
      const txt = layer({
        name: "テキスト", type: "text", start: 0, end: 3, row: 1, color: "#8aa0ff",
        props: textProps({ fontSize: 30, bold: true,
          text: "今回の目標\n① 構成を固める\n② 実装して公開" }),
        tracks: [
          { prop: "reveal", keys: [{ t: 0.45, v: 0 }, { t: 0.9, v: 1 }] },
        ],
      });
      return {
        layers: [frame, txt],
        params: [
          { layer: frame.id, prop: "strokeColor", label: "枠の色", type: "color" },
          ...textParams(txt.id),
        ],
      };
    },
  },

  // 2) エフェクト: 燃える紙
  {
    id: "burning-paper",
    name: "炎上する紙",
    category: "effect",
    desc: "上部からランダムに焦げる+周囲の炎。焦げと炎の時間を揃えて一緒に燃える。",
    build() {
      const paper = layer({
        name: "燃える紙", type: "burningPaper", start: 0, end: 4, row: 0, color: "#e8794a",
        props: { w: 300, h: 380, color: "#f5f0e1", text: "", seed: 11, burn: 0, fire: 0 },
        tracks: [
          { prop: "burn", keys: [{ t: 0.1, v: 0 }, { t: 0.95, v: 1.1, ease: "easeInQuad" }] },
          { prop: "fire", keys: [{ t: 0.1, v: 0 }, { t: 0.5, v: 1, ease: "easeOutQuad" }, { t: 0.95, v: 0.2, ease: "easeInQuad" }] },
        ],
      });
      return {
        layers: [paper],
        params: [
          { layer: paper.id, prop: "text", label: "紙の文字", type: "text" },
          { layer: paper.id, prop: "seed", label: "焦げパターン", type: "number", min: 1, max: 999 },
          { layer: paper.id, prop: "color", label: "紙の色", type: "color" },
          { layer: paper.id, prop: "burn", label: "焦げ(キーフレーム)", type: "track" },
          { layer: paper.id, prop: "fire", label: "炎(キーフレーム)", type: "track" },
        ],
      };
    },
  },

  // 3) トランジション: 十字回転ワイプ
  {
    id: "cross-wipe",
    name: "十字回転ワイプ",
    category: "transition",
    desc: "画面端まで伸びる十字が回転し、通過領域から別素材が登場。",
    build() {
      const wipe = layer({
        name: "十字ワイプ", type: "crossWipe", start: 0, end: 2.5, row: 2, color: "#ffd166",
        props: { color: "#ffd166", lineWidth: 4, revealSrc: "", spin: 0, extend: 0 },
        tracks: [
          { prop: "extend", keys: [{ t: 0, v: 0 }, { t: 0.5, v: 1, ease: "easeOutCubic" }] },
          { prop: "spin", keys: [{ t: 0, v: 0 }, { t: 1, v: 360, ease: "easeInOutCubic" }] },
        ],
      });
      return {
        layers: [wipe],
        params: [
          { layer: wipe.id, prop: "color", label: "線の色", type: "color" },
          { layer: wipe.id, prop: "lineWidth", label: "線の太さ", type: "number", min: 1, max: 20 },
          { layer: wipe.id, prop: "revealSrc", label: "登場素材", type: "image" },
        ],
      };
    },
  },

  // 4) モーション: ブランコ
  {
    id: "swing",
    name: "ブランコ",
    category: "motion",
    desc: "吊り下げた素材が減衰しながら揺れる振り子運動。",
    build() {
      const sw = layer({
        name: "ブランコ", type: "swing", start: 0, end: 4, row: 0, color: "#b5651d",
        status: { y: hold(-150) },
        props: { length: 200, amplitude: 35, w: 160, h: 24, color: "#b5651d",
          ropeColor: "#8a7a5c", damping: 1.2, cycles: 4 },
      });
      return {
        layers: [sw],
        params: [
          { layer: sw.id, prop: "amplitude", label: "振れ幅(度)", type: "number", min: 0, max: 90 },
          { layer: sw.id, prop: "length", label: "ロープ長", type: "number", min: 20, max: 500 },
          { layer: sw.id, prop: "damping", label: "減衰", type: "number", min: 0, max: 5, step: 0.1 },
          { layer: sw.id, prop: "cycles", label: "揺れ回数", type: "number", min: 1, max: 12 },
          { layer: sw.id, prop: "color", label: "座面の色", type: "color" },
        ],
      };
    },
  },

  // 5) スタイル: 金属板の光沢
  {
    id: "metal-sheen",
    name: "金属板の光沢",
    category: "style",
    desc: "角丸の金属板に、斜めの光沢が一瞬スイープして入る。",
    build() {
      const plate = layer({
        name: "金属板", type: "metalPlate", start: 0, end: 2.5, row: 0, color: "#9aa3b2",
        props: { w: 460, h: 160, radius: 24, sweep: -0.3 },
        tracks: [{ prop: "sweep", keys: [{ t: 0.25, v: -0.3 }, { t: 0.55, v: 1.3, ease: "easeInOutQuad" }] }],
      });
      return {
        layers: [plate],
        params: [
          { layer: plate.id, prop: "w", label: "幅", type: "number", min: 40, max: 2000 },
          { layer: plate.id, prop: "h", label: "高さ", type: "number", min: 40, max: 2000 },
          { layer: plate.id, prop: "radius", label: "角丸", type: "number", min: 0, max: 200 },
          { layer: plate.id, prop: "sweep", label: "光沢位置(キーフレーム)", type: "track" },
        ],
      };
    },
  },

  // 6) 合成/モーション: 回転移動+軌跡テキスト
  {
    id: "spin-move-trail-text",
    name: "回転移動＋軌跡テキスト",
    category: "composed",
    desc: "四角形が回転しながら左へ移動し、移動後の軌跡から文字が出現。",
    build() {
      const box = layer({
        name: "四角形", type: "rect", start: 0, end: 3, row: 1, color: "#f472b6",
        status: {
          x: anim(250, -250, "accelDecel", 0, 0.5),
          angle: anim(0, 540, "decel", 0, 0.5),
        },
        props: { w: 90, h: 90, radius: 10, fill: true, color: "#f472b6", strokeWidth: 0 },
      });
      const txt = layer({
        name: "軌跡テキスト", type: "text", start: 0, end: 3, row: 0, color: "#8aa0ff",
        props: textProps({ fontSize: 48, bold: true, text: "APPEAR" }),
        tracks: [{ prop: "reveal", keys: [{ t: 0.5, v: 0 }, { t: 0.85, v: 1 }] }],
      });
      return {
        layers: [box, txt],
        params: [
          { layer: box.id, prop: "color", label: "四角形の色", type: "color" },
          ...textParams(txt.id),
        ],
      };
    },
  },

  // ===== 基本素材(素のパーツ。常設ステータスだけで動かせる) =====
  {
    id: "basic-rect",
    name: "四角形",
    category: "basic",
    desc: "塗り/枠/角丸/色を設定できる基本の四角形。",
    build() {
      const r = layer({
        name: "四角形", type: "rect", start: 0, end: 4, row: 0, color: "#4fd1c5",
        props: { w: 300, h: 200, radius: 0, fill: true, color: "#4fd1c5",
          strokeWidth: 0, strokeColor: "#ffffff" },
      });
      return {
        layers: [r],
        params: [
          { layer: r.id, prop: "w", label: "幅", type: "number", min: 1, max: 4096 },
          { layer: r.id, prop: "h", label: "高さ", type: "number", min: 1, max: 4096 },
          { layer: r.id, prop: "radius", label: "角丸", type: "number", min: 0, max: 2000 },
          { layer: r.id, prop: "fill", label: "塗りつぶす", type: "checkbox" },
          { layer: r.id, prop: "color", label: "塗りの色", type: "color" },
          { layer: r.id, prop: "strokeWidth", label: "枠の太さ", type: "number", min: 0, max: 200 },
          { layer: r.id, prop: "strokeColor", label: "枠の色", type: "color" },
        ],
      };
    },
  },
  {
    id: "basic-circle",
    name: "円 / 楕円",
    category: "basic",
    desc: "塗り/枠/色を設定できる基本の円・楕円。幅と高さで楕円に。",
    build() {
      const c = layer({
        name: "円", type: "ellipse", start: 0, end: 4, row: 0, color: "#f472b6",
        props: { w: 220, h: 220, fill: true, color: "#f472b6",
          strokeWidth: 0, strokeColor: "#ffffff" },
      });
      return {
        layers: [c],
        params: [
          { layer: c.id, prop: "w", label: "幅", type: "number", min: 1, max: 4096 },
          { layer: c.id, prop: "h", label: "高さ", type: "number", min: 1, max: 4096 },
          { layer: c.id, prop: "fill", label: "塗りつぶす", type: "checkbox" },
          { layer: c.id, prop: "color", label: "塗りの色", type: "color" },
          { layer: c.id, prop: "strokeWidth", label: "枠の太さ", type: "number", min: 0, max: 200 },
          { layer: c.id, prop: "strokeColor", label: "枠の色", type: "color" },
        ],
      };
    },
  },
  {
    id: "plain-text",
    name: "テキスト",
    category: "basic",
    desc: "フォント/サイズ/色/装飾を設定できる基本のテキスト。",
    build() {
      const txt = layer({
        name: "テキスト", type: "text", start: 0, end: 4, row: 0, color: "#8aa0ff",
        props: textProps(),
      });
      return {
        layers: [txt],
        params: textParams(txt.id),
      };
    },
  },
  {
    id: "plain-image",
    name: "画像",
    category: "basic",
    desc: "PCから読み込んだ画像を常設ステータスで動かす素の素材。",
    build() {
      const img = layer({
        name: "画像", type: "image", start: 0, end: 4, row: 0, color: "#5570e8",
        props: { src: "", label: "画像", w: 320, h: 320 },
      });
      return {
        layers: [img],
        params: [
          { layer: img.id, prop: "src", label: "画像ファイル", type: "image" },
          { layer: img.id, prop: "w", label: "幅", type: "number", min: 1, max: 4096 },
          { layer: img.id, prop: "h", label: "高さ", type: "number", min: 1, max: 4096 },
        ],
      };
    },
  },
];
const CATEGORIES = {
  basic: "基本素材",
  composed: "合成/演出",
  effect: "エフェクト",
  transition: "トランジション",
  motion: "モーション",
  style: "質感/スタイル",
};
function getPreset(id) {
  return PRESETS.find((p) => p.id === id);
}


/* ---- js/inspector.js ---- */
// inspector.js — 右の詳細設定パネル(YMM4風: 全般 + 常設ステータス + 共通中間点 + 固有設定)。
// 中間点はアイテム共通(layer.midpoints)。各ステータスは midpoints に沿った値と、
// 区間ごとの補間方法(interps)をステータス別に持つ(= YMM4標準の「い」)。



const STATUS_DEFS = [
  { key: "x", label: "X座標", step: 1, unit: "px" },
  { key: "y", label: "Y座標", step: 1, unit: "px" },
  { key: "z", label: "Z座標(奥行)", step: 1, unit: "" },
  { key: "opacity", label: "不透明度", step: 1, min: 0, max: 100, unit: "%" },
  { key: "scale", label: "拡大率", step: 1, min: 0, max: 1000, unit: "%" },
  { key: "aspect", label: "縦横比", step: 1, min: 1, max: 1000, unit: "%" },
  { key: "angle", label: "回転角", step: 1, unit: "°" },
];
function renderInspector(container, layer, ctx) {
  // ctx: { onChange(), onDelete(id), onDuplicate(id), requestImage(cb), preset, project, state }
  container.innerHTML = "";
  if (!layer) {
    container.innerHTML = '<p class="placeholder">素材を選択すると詳細がここに表示されます。</p>';
    return;
  }
  ensureStatus(layer);

  // ===== 全般 =====
  const gen = section("全般");
  rowText(gen, "名前", layer, "name", ctx);
  const fps = ctx.project ? ctx.project.fps : 30;
  rowNumber(gen, "開始(秒)", layer, "start", { min: 0, step: 0.1 }, ctx);
  const lenRow = rowWrap(gen, `長さ(秒) / ${Math.round((layer.end - layer.start) * fps)}フレーム`);
  const lenInp = el("input", { type: "number", min: 0.1, step: 0.1, value: +(layer.end - layer.start).toFixed(2) });
  lenInp.oninput = () => { layer.end = layer.start + Math.max(0.1, parseFloat(lenInp.value) || 0.1); ctx.onChange(); };
  lenRow.appendChild(lenInp);
  rowNumber(gen, "レイヤー(層)", layer, "row", { min: 0, max: 99, step: 1 }, ctx);
  rowColor(gen, "アイテムの色", layer, "color", ctx);
  rowSelect(gen, "合成モード", layer, "blend",
    [["normal","通常"],["add","加算"],["screen","スクリーン"],["multiply","乗算"],
     ["overlay","オーバーレイ"],["lighten","比較(明)"],["darken","比較(暗)"]], ctx);
  const flags = rowWrap(gen, "表示制御");
  flags.appendChild(checkbox("非表示", layer, "hidden", ctx));
  flags.appendChild(checkbox("ロック", layer, "locked", ctx));
  flags.appendChild(checkbox("左右反転", layer, "flipH", ctx));
  rowTextarea(gen, "備考", layer, "note", ctx);
  container.appendChild(gen);

  // ===== 中間点(アイテム共通) =====
  const mpSec = section("中間点");
  renderMidpointBar(mpSec, layer, ctx);
  container.appendChild(mpSec);

  // ===== 描画(常設ステータス) =====
  const draw = section("描画 / 常設ステータス");
  const local = currentLocal(layer, ctx);
  for (const def of STATUS_DEFS) renderStatusRow(draw, layer, def, local, ctx);
  rowNumber(draw, "フェードイン(秒)", layer, "fadeIn", { min: 0, step: 0.1 }, ctx);
  rowNumber(draw, "フェードアウト(秒)", layer, "fadeOut", { min: 0, step: 0.1 }, ctx);
  container.appendChild(draw);

  // ===== この素材の設定(素材固有) =====
  const params = (ctx.preset && ctx.preset.params) || [];
  const mine = params.filter((p) => p.layer === layer.id);
  if (mine.length) {
    const ps = section("この素材の設定");
    for (const p of mine) renderParam(ps, layer, p, ctx);
    container.appendChild(ps);
  }

  // ===== 映像エフェクト(スタック) =====
  const fx = section("映像エフェクト");
  renderEffects(fx, layer, local, ctx);
  container.appendChild(fx);

  // ===== 操作 =====
  const act = el("div", { class: "insp-actions" });
  const dup = el("button", { class: "btn btn-xs" }); dup.textContent = "複製";
  dup.onclick = () => ctx.onDuplicate && ctx.onDuplicate(layer.id);
  const del = el("button", { class: "btn btn-del btn-xs" }); del.textContent = "このレイヤーを削除";
  del.onclick = () => ctx.onDelete(layer.id);
  act.append(dup, del);
  container.appendChild(act);
}

function currentLocal(layer, ctx) {
  const t = ctx.state ? ctx.state.time : layer.start;
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (t - layer.start) / dur));
}

// ---- 中間点の管理(アイテム共通): 現在位置の表示 + 追加/削除 ----
function renderMidpointBar(parent, layer, ctx) {
  const local = currentLocal(layer, ctx);
  const dur = Math.max(1e-6, layer.end - layer.start);

  // 現在位置のライブ表示(再生ヘッドがこのアイテム内のどこか)
  const live = el("div", { class: "mp-live", id: "mpLive" });
  live.textContent = livePosText(layer, ctx);
  parent.appendChild(live);

  const enabledCount = STATUS_KEYS.filter((k) => layer.status[k] && layer.status[k].enabled).length;
  const info = el("div", { class: "mp-info" });
  info.textContent = enabledCount === 0
    ? "中間点を足して各ステータスの「◇」を押すと段階変化します。中間点の追加/削除はここで行います。"
    : `中間点 ${layer.midpoints.length} 個 / アニメ有効 ${enabledCount} 項目`;
  parent.appendChild(info);

  // 中間点チップ一覧(位置% + 削除)
  const bar = el("div", { class: "mp-bar" });
  layer.midpoints.forEach((t, i) => {
    const chip = el("div", { class: "mp-chip" + (Math.abs(t - local) < 0.01 ? " near" : "") });
    chip.textContent = `${Math.round(t * 100)}%`;
    chip.title = `中間点 ${i + 1}（${(t * dur).toFixed(2)}s）`;
    if (layer.midpoints.length > 1) {
      const x = el("span", { class: "mp-chip-x", title: "この中間点を削除" });
      x.textContent = "×";
      x.onclick = (e) => {
        e.stopPropagation();
        removeMidpoint(layer, i);
        ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
      };
      chip.appendChild(x);
    }
    bar.appendChild(chip);
  });
  parent.appendChild(bar);

  // 追加/削除ボタン
  const actions = el("div", { class: "mp-actions" });
  const add = el("button", { class: "btn btn-xs" });
  add.textContent = "＋ 現在位置に中間点を追加";
  add.onclick = () => {
    const l2 = currentLocal(layer, ctx); // クリック時点で取り直し(再生位置移動後も正しい)
    const idx = addMidpoint(layer, l2);
    if (idx < 0) { ctx.toast && ctx.toast(`現在位置(${Math.round(l2 * 100)}%)には既に中間点があります`); return; }
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };
  actions.appendChild(add);

  // 現在位置に最も近い中間点を削除
  const delNear = el("button", { class: "btn btn-xs btn-del" });
  delNear.textContent = "現在位置の中間点を削除";
  delNear.onclick = () => {
    if (layer.midpoints.length <= 1) { ctx.toast && ctx.toast("中間点は1つ以上必要です"); return; }
    const l2 = currentLocal(layer, ctx);
    let best = 0, bd = Infinity;
    layer.midpoints.forEach((t, i) => { const d = Math.abs(t - l2); if (d < bd) { bd = d; best = i; } });
    if (bd > 0.02) { ctx.toast && ctx.toast("現在位置の近くに中間点がありません"); return; }
    removeMidpoint(layer, best);
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };
  actions.appendChild(delNear);
  parent.appendChild(actions);
}

// 現在の再生ヘッド位置を、このアイテム基準で言語化
function livePosText(layer, ctx) {
  const time = ctx.state ? ctx.state.time : 0;
  const inRange = time >= layer.start && time <= layer.end;
  const local = currentLocal(layer, ctx);
  const sec = (time - layer.start);
  if (!inRange) return `再生位置 ${time.toFixed(2)}s（このアイテムの範囲外）`;
  return `再生位置 ${time.toFixed(2)}s ／ アイテム内 ${sec.toFixed(2)}s（${Math.round(local * 100)}%）`;
}

// ---- 映像エフェクト(順序ありスタック) ----
function renderEffects(parent, layer, local, ctx) {
  if (!Array.isArray(layer.effects)) layer.effects = [];

  // 追加UI
  const addRow = el("div", { class: "fx-add" });
  const sel = el("select", { class: "fx-add-sel" });
  sel.appendChild(opt("", "＋ エフェクトを追加…"));
  for (const t of EFFECT_TYPES) {
    const def = EFFECTS[t];
    if (def.textOnly && layer.type !== "text") continue; // テキスト専用はテキストにだけ出す
    sel.appendChild(opt(t, def.label));
  }
  sel.onchange = () => {
    if (!sel.value) return;
    const eff = createEffect(sel.value);
    if (eff) { layer.effects.push(eff); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); }
    sel.value = "";
  };
  addRow.appendChild(sel);
  parent.appendChild(addRow);

  if (layer.effects.length === 0) {
    const hint = el("div", { class: "mp-info" });
    hint.textContent = "エフェクトなし。上から順に適用されます（順番で見え方が変わります）。";
    parent.appendChild(hint);
    return;
  }

  layer.effects.forEach((eff, i) => {
    const def = EFFECTS[eff.type];
    if (!def) return;
    const card = el("div", { class: "fx-card" });

    // ヘッダ: 名前 + 並べ替え + 削除
    const head = el("div", { class: "fx-head" });
    const name = el("span", { class: "fx-name" });
    name.textContent = `${i + 1}. ${def.label}`;
    head.appendChild(name);
    const up = el("button", { class: "btn btn-xs", title: "上へ(先に適用)" }); up.textContent = "↑";
    up.disabled = i === 0;
    up.onclick = () => { swap(layer.effects, i, i - 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    const down = el("button", { class: "btn btn-xs", title: "下へ(後に適用)" }); down.textContent = "↓";
    down.disabled = i === layer.effects.length - 1;
    down.onclick = () => { swap(layer.effects, i, i + 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    const del = el("button", { class: "btn btn-xs btn-del", title: "削除" }); del.textContent = "×";
    del.onclick = () => { layer.effects.splice(i, 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    head.append(up, down, del);
    card.appendChild(head);

    // 各パラメータ
    for (const pr of def.params) renderEffectParam(card, layer, eff, pr, local, ctx);
    parent.appendChild(card);
  });
}

function renderEffectParam(parent, layer, eff, pr, local, ctx) {
  const row = el("div", { class: "fx-param" });
  const head = el("div", { class: "status-head" });
  const title = el("span", { class: "status-title" });
  title.textContent = pr.label + (pr.unit ? `（${pr.unit}）` : "");
  head.appendChild(title);

  if (pr.type === "color") {
    const inp = el("input", { type: "color", value: normColor(eff.params[pr.key]) });
    inp.oninput = () => { eff.params[pr.key] = inp.value; ctx.onChange(); };
    head.appendChild(inp);
    row.appendChild(head);
    parent.appendChild(row);
    return;
  }

  if (pr.type === "select") {
    const s = el("select");
    for (const [v, l] of (pr.options || [])) { const o = opt(v, l); if ((eff.params[pr.key] ?? (pr.options[0] && pr.options[0][0])) === v) o.selected = true; s.appendChild(o); }
    s.onchange = () => { eff.params[pr.key] = s.value; ctx.onChange(); };
    head.appendChild(s);
    row.appendChild(head);
    parent.appendChild(row);
    return;
  }

  // number / angle: アニメトグル(中間点対応) + 数値+スライダー
  const anim = eff.anim[pr.key];
  const animOn = !!(anim && anim.enabled);
  if (pr.animatable) {
    const cur = el("span", { class: "status-readout" });
    const effVal = evalEffectParams(eff, layer, ctx.state ? ctx.state.time : layer.start)[pr.key];
    cur.textContent = round2(effVal);
    head.appendChild(cur);
    const tg = el("button", { class: "btn btn-xs anim-toggle" + (animOn ? " on" : ""),
      title: animOn ? "アニメ有効(押すと一定値に)" : "このエフェクト値をアニメ有効に" });
    tg.textContent = animOn ? "◆" : "◇";
    tg.onclick = () => {
      if (animOn) { eff.anim[pr.key].enabled = false; }
      else {
        // 中間点に沿った values 配列を用意(現在の固定値で全点を埋める)
        const n = layer.midpoints.length;
        const base = eff.params[pr.key];
        eff.anim[pr.key] = { values: Array(n).fill(base), interps: Array(n).fill("linear"), enabled: true };
        eff.anim[pr.key].interps[0] = null;
        if (n < 2) ctx.toast && ctx.toast("中間点を追加すると段階変化します（上の「中間点」）");
      }
      ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
    };
    head.appendChild(tg);
  }
  row.appendChild(head);

  const defRange = { min: pr.min, max: pr.max, step: pr.step || 1 };
  if (animOn) {
    // 中間点ごとに値+補間
    ensureEffectAnimLength(eff.anim[pr.key], layer.midpoints.length);
    const list = el("div", { class: "kv-list" });
    layer.midpoints.forEach((t, i) => {
      const r = el("div", { class: "kv-point" });
      const top = el("div", { class: "kv-row" });
      const lab = el("span", { class: "kv-t" + (Math.abs(t - local) < 0.02 ? " near" : "") });
      lab.textContent = `${Math.round(t * 100)}%`;
      top.appendChild(lab);
      if (i === 0) { const s = el("span", { class: "kv-start" }); s.textContent = "始点"; top.appendChild(s); }
      else {
        const isel = el("select", { class: "kv-interp" });
        for (const k of INTERP_KEYS) { const o = opt(k, INTERPOLATIONS[k].label); if ((eff.anim[pr.key].interps[i] || "linear") === k) o.selected = true; isel.appendChild(o); }
        isel.onchange = () => { eff.anim[pr.key].interps[i] = isel.value; ctx.onChange(); };
        top.appendChild(isel);
      }
      r.appendChild(top);
      r.appendChild(sliderNumberRow(defRange2(pr), defRange, eff.anim[pr.key].values[i],
        (v) => { eff.anim[pr.key].values[i] = v; ctx.onChange(); }));
      list.appendChild(r);
    });
    row.appendChild(list);
  } else {
    row.appendChild(sliderNumberRow(defRange2(pr), defRange, eff.params[pr.key],
      (v) => { eff.params[pr.key] = v; ctx.onChange(); }));
  }
  parent.appendChild(row);
}

// sliderNumberRow 用に def 形(step/min/max)を作る
function defRange2(pr) { return { step: pr.step || 1, min: pr.min, max: pr.max }; }
// エフェクトanimのvalues/interps長をmidpointsに合わせる
function ensureEffectAnimLength(a, n) {
  while (a.values.length < n) a.values.push(a.values[a.values.length - 1] ?? 0);
  a.values.length = n;
  while (a.interps.length < n) a.interps.push(a.interps.length === 0 ? null : "linear");
  a.interps.length = n;
  a.interps[0] = null;
}
function swap(arr, i, j) { const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

// スライダーの範囲(ステータス別)
function sliderRange(def, project) {
  const w = project ? project.width : 1920, h = project ? project.height : 1080;
  switch (def.key) {
    case "x": return { min: -w, max: w };
    case "y": return { min: -h, max: h };
    case "z": return { min: -1000, max: 1000 };
    case "opacity": return { min: 0, max: 100 };
    case "scale": return { min: 0, max: 400 };
    case "aspect": return { min: 10, max: 400 };
    case "angle": return { min: -360, max: 360 };
    default: return { min: -1000, max: 1000 };
  }
}

// ---- 常設ステータス1項目 ----
// enabled=false: 単一値(数値+スライダー) + 「◆」ボタン(現在位置に中間点を打ってアニメ有効化)。
// enabled=true : 各中間点ごとに [値(数値+スライダー) / 区間の補間] + 「無効化」ボタン。
function renderStatusRow(parent, layer, def, local, ctx) {
  const st = layer.status[def.key];
  const mp = layer.midpoints;
  const range = sliderRange(def, ctx.project);
  const box = el("div", { class: "status-item" });

  const head = el("div", { class: "status-head" });
  const title = el("span", { class: "status-title" });
  title.textContent = def.label + (def.unit ? `（${def.unit}）` : "");
  head.appendChild(title);

  // アニメ有効/無効のトグル(◇=無効, ◆=有効)。中間点は増やさない(追加は「中間点」セクション)。
  const toggle = el("button", {
    class: "btn btn-xs anim-toggle" + (st.enabled ? " on" : ""),
    title: st.enabled ? "アニメ有効(押すと一定値に戻す)" : "このステータスをアニメ有効にする",
  });
  toggle.textContent = st.enabled ? "◆" : "◇";
  toggle.onclick = () => {
    if (st.enabled) {
      disableStatusAnimation(layer, def.key);
    } else {
      st.enabled = true;
      if (layer.midpoints.length < 2) {
        ctx.toast && ctx.toast("中間点が1つだけです。上の「中間点」で点を追加すると段階変化します。");
      }
    }
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };

  if (!st.enabled) {
    const cur = el("span", { class: "status-readout" }); cur.textContent = round2(st.values[0]);
    head.appendChild(cur);
    head.appendChild(toggle);
    box.appendChild(head);

    const row = sliderNumberRow(def, range, st.values[0], (v) => {
      st.values[0] = clampDef(v, def);
      // enabled=false のときは全中間点の値を揃える(一定値を保つ)
      for (let i = 0; i < st.values.length; i++) st.values[i] = st.values[0];
      ctx.onChange();
    });
    box.appendChild(row);
  } else {
    const cur = el("span", { class: "status-readout" });
    cur.textContent = round2(evalStatusValue(mp, st, local));
    head.appendChild(cur);
    head.appendChild(toggle);
    box.appendChild(head);

    const list = el("div", { class: "kv-list" });
    mp.forEach((t, i) => {
      const r = el("div", { class: "kv-point" });
      const topline = el("div", { class: "kv-row" });
      const label = el("span", { class: "kv-t" + (Math.abs(t - local) < 0.02 ? " near" : "") });
      label.textContent = `${Math.round(t * 100)}%`;
      topline.appendChild(label);
      if (i === 0) {
        const s = el("span", { class: "kv-start" }); s.textContent = "始点";
        topline.appendChild(s);
      } else {
        const sel = el("select", { class: "kv-interp", title: "ひとつ前の点からの補間方法" });
        for (const k of INTERP_KEYS) {
          const o = opt(k, INTERPOLATIONS[k].label);
          if ((st.interps[i] || "linear") === k) o.selected = true;
          sel.appendChild(o);
        }
        sel.onchange = () => { st.interps[i] = sel.value; ctx.onChange(); };
        topline.appendChild(sel);
      }
      r.appendChild(topline);
      // 値(数値+スライダー)
      r.appendChild(sliderNumberRow(def, range, st.values[i], (v) => { st.values[i] = clampDef(v, def); ctx.onChange(); }));
      list.appendChild(r);
    });
    box.appendChild(list);
  }
  parent.appendChild(box);
}

// 数値入力 + スライダーの行。双方向同期。onInput(value) を呼ぶ。
function sliderNumberRow(def, range, value, onInput) {
  const row = el("div", { class: "slider-row" });
  const num = el("input", { type: "number", step: def.step, value: round2(value), class: "slider-num" });
  if (def.min != null) num.min = def.min; if (def.max != null) num.max = def.max;
  const sld = el("input", { type: "range", min: range.min, max: range.max, step: def.step, value, class: "val-slider" });
  num.oninput = () => { const v = parseFloat(num.value); if (!isNaN(v)) { sld.value = v; onInput(v); } };
  sld.oninput = () => { const v = parseFloat(sld.value); num.value = round2(v); onInput(v); };
  row.append(sld, num);
  return row;
}

// ---- 素材固有パラメータ ----
function renderParam(parent, layer, p, ctx) {
  if (p.type === "track") { renderTrackEditor(parent, layer, p.prop, p.label, ctx); return; }
  if (p.type === "image") {
    const row = rowWrap(parent, p.label);
    const btn = el("button", { class: "btn btn-xs" });
    btn.textContent = layer.props[p.prop] ? "画像を変更" : "画像を選択";
    btn.onclick = () => ctx.requestImage((key) => { layer.props[p.prop] = key; ctx.onChange(); });
    row.appendChild(btn);
    return;
  }
  const target = layer.props;
  if (p.type === "textarea") rowTextarea(parent, p.label, target, p.prop, ctx);
  else if (p.type === "text") rowText(parent, p.label, target, p.prop, ctx);
  else if (p.type === "color") rowColor(parent, p.label, target, p.prop, ctx);
  else if (p.type === "select") rowSelect(parent, p.label, target, p.prop, p.options, ctx);
  else if (p.type === "checkbox") { const r = rowWrap(parent, ""); r.appendChild(checkbox(p.label, target, p.prop, ctx)); }
  else if (p.type === "number") rowNumber(parent, p.label, target, p.prop, { min: p.min, max: p.max, step: p.step || 1 }, ctx);
}

function renderTrackEditor(parent, layer, prop, label, ctx) {
  const row = rowWrap(parent, label + "（t=0〜1, 値, イージング）");
  const box = el("div", { class: "track-editor" });
  let track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track) { track = { prop, keys: [] }; (layer.tracks ||= []).push(track); }
  function redraw() {
    box.innerHTML = "";
    track.keys.forEach((k, i) => {
      const kr = el("div", { class: "track-key" });
      const tIn = el("input", { type: "number", step: 0.05, min: 0, max: 1, value: k.t });
      tIn.oninput = () => { k.t = parseFloat(tIn.value); ctx.onChange(); };
      const vIn = el("input", { type: "number", step: 0.05, value: k.v });
      vIn.oninput = () => { k.v = parseFloat(vIn.value); ctx.onChange(); };
      const eSel = el("select");
      EASING_NAMES.forEach((name) => { const o = opt(name, name); if ((k.ease || "linear") === name) o.selected = true; eSel.appendChild(o); });
      eSel.onchange = () => { k.ease = eSel.value; ctx.onChange(); };
      const del = el("button", { class: "btn btn-xs btn-del" }); del.textContent = "×";
      del.onclick = () => { track.keys.splice(i, 1); redraw(); ctx.onChange(); };
      kr.append(tIn, vIn, eSel, del);
      box.appendChild(kr);
    });
    const add = el("button", { class: "btn btn-xs" }); add.textContent = "+ キー追加";
    add.onclick = () => {
      const last = track.keys[track.keys.length - 1];
      track.keys.push({ t: last ? Math.min(1, last.t + 0.2) : 0, v: last ? last.v : 0, ease: "linear" });
      redraw(); ctx.onChange();
    };
    box.appendChild(add);
  }
  redraw();
  row.appendChild(box);
}

// ---- DOMヘルパ ----
function el(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === "class") e.className = attrs[k];
    else if (k === "value") continue;
    else e.setAttribute(k, attrs[k]);
  }
  if (attrs && "value" in attrs) e.value = attrs.value;
  return e;
}
function opt(v, label) { const o = document.createElement("option"); o.value = v; o.textContent = label; return o; }
function section(title) { const s = el("div", { class: "insp-section" }); const h = document.createElement("h4"); h.textContent = title; s.appendChild(h); return s; }
function rowWrap(parent, label) { const r = el("div", { class: "insp-row" }); if (label) { const l = document.createElement("label"); l.textContent = label; r.appendChild(l); } parent.appendChild(r); return r; }
function rowNumber(parent, label, obj, key, o, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "number", step: o.step ?? 1, value: obj[key] });
  if (o.min != null) i.min = o.min; if (o.max != null) i.max = o.max;
  i.oninput = () => { obj[key] = parseFloat(i.value); ctx.onChange(); };
  r.appendChild(i);
}
function rowText(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "text", value: obj[key] || "" });
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowTextarea(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = document.createElement("textarea"); i.value = obj[key] || "";
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowColor(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "color", value: normColor(obj[key]) });
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowSelect(parent, label, obj, key, options, ctx) {
  const r = rowWrap(parent, label);
  const s = el("select");
  for (const [v, l] of options) { const o = opt(v, l); if ((obj[key] ?? options[0][0]) === v) o.selected = true; s.appendChild(o); }
  s.onchange = () => { obj[key] = s.value; ctx.onChange(); };
  r.appendChild(s);
}
function checkbox(label, obj, key, ctx) {
  const w = el("label", { class: "chk" });
  const i = el("input", { type: "checkbox" }); i.checked = !!obj[key];
  i.onchange = () => { obj[key] = i.checked; ctx.onChange(); };
  const span = document.createElement("span"); span.textContent = label;
  w.append(i, span); return w;
}
function normColor(c) {
  if (!c || c[0] !== "#") return "#ffffff";
  if (c.length === 4) return "#" + c.slice(1).split("").map((x) => x + x).join("");
  return c.slice(0, 7);
}
const round2 = (v) => Math.round(v * 100) / 100;
function clampDef(v, def) {
  if (isNaN(v)) return 0;
  if (def.min != null) v = Math.max(def.min, v);
  if (def.max != null) v = Math.min(def.max, v);
  return v;
}


/* ---- js/timeline.js ---- */
// timeline.js — タイムラインUI。
//  - レイヤーを row(層)順に表示、アイテム色でバー描画
//  - バー本体ドラッグ=移動 / 端ドラッグ=尺変更(ロック時は不可)
//  - バー右クリック=その位置にアイテム共通の中間点を追加
function renderTimeline(body, project, state, ctx) {
  // ctx: { onSelect(id), onChange(), onToggleHidden(id), onAddPoint(id, local) }
  body.innerHTML = "";
  const dur = project.duration;

  const ordered = [...project.layers].sort((a, b) => (a.row || 0) - (b.row || 0));

  for (const layer of ordered) {
    const row = tlEl("div", { class: "tl-row" });

    const label = tlEl("div", { class: "tl-label" });
    const eye = tlEl("span", { class: "eye" });
    eye.textContent = layer.hidden ? "🙈" : "👁";
    eye.title = "表示/非表示";
    eye.onclick = (e) => { e.stopPropagation(); ctx.onToggleHidden(layer.id); };
    const lock = tlEl("span", { class: "eye" });
    lock.textContent = layer.locked ? "🔒" : "🔓";
    lock.title = "ロック";
    lock.onclick = (e) => { e.stopPropagation(); layer.locked = !layer.locked; ctx.onChange(); };
    const dot = tlEl("span", { class: "row-dot" }); dot.style.background = layer.color || "#5570e8";
    const name = document.createElement("span"); name.textContent = `${layer.row ?? 0}: ${layer.name}`;
    label.append(eye, lock, dot, name);
    label.onclick = () => ctx.onSelect(layer.id);

    const track = tlEl("div", { class: "tl-track" });
    const bar = tlEl("div", { class: "tl-bar" + (state.selectedId === layer.id ? " selected" : "") });
    bar.style.left = (layer.start / dur) * 100 + "%";
    bar.style.width = ((layer.end - layer.start) / dur) * 100 + "%";
    bar.style.background = barGradient(layer.color || "#5570e8");
    bar.textContent = layer.name;
    // 選択は mousedown(setupDrag内)で行う。click は再描画でノードが差し替わり取りこぼすため使わない。

    // 中間点マーカー(共通中間点を菱形で表示)
    renderPointMarkers(bar, layer);

    const hL = tlEl("div", { class: "tl-handle left" });
    const hR = tlEl("div", { class: "tl-handle right" });
    bar.append(hL, hR);
    setupDrag(bar, hL, hR, track, layer, project, ctx);

    // 右クリックで中間点を追加(その位置にアイテム共通の中間点を1つ)
    bar.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // 位置計算は再描画の前に行う(onSelectがDOMを作り直すと rect が無効化されるため)
      const rect = track.getBoundingClientRect();
      const px = e.clientX, py = e.clientY;
      const globalSec = rect.width > 0 ? ((px - rect.left) / rect.width) * dur : layer.start;
      const local = tlClamp01((globalSec - layer.start) / Math.max(1e-6, layer.end - layer.start));
      ctx.onSelectLight ? ctx.onSelectLight(layer.id) : ctx.onSelect(layer.id);
      openPointMenu(px, py, layer, local, ctx);
    });

    track.appendChild(bar);
    row.append(label, track);
    body.appendChild(row);
  }

  const head = tlEl("div", { class: "tl-playhead" }); head.id = "tlPlayhead";
  body.appendChild(head);
  updatePlayhead(body, project, state.time);

  // アイテム以外(トラックの空き/body背景)をクリックで、その位置に再生ヘッドを移動
  const seekFromEvent = (e) => {
    // バー・ハンドル・ラベル上は無視(それぞれの操作が優先)
    if (e.target.closest && e.target.closest(".tl-bar, .tl-label, .tl-handle")) return;
    const trackEl = body.querySelector(".tl-track");
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    if (ratio < 0 || ratio > 1) return;
    ctx.onSeek && ctx.onSeek(ratio * project.duration);
  };
  body.addEventListener("mousedown", seekFromEvent);
}

function renderPointMarkers(bar, layer) {
  const mp = layer.midpoints || [];
  if (mp.length < 2) return; // 中間点が実質ある場合のみ表示
  for (const t of mp) {
    const m = tlEl("div", { class: "pt-marker" });
    m.style.left = (t * 100) + "%";
    m.title = `中間点 @ ${Math.round(t * 100)}%`;
    bar.appendChild(m);
  }
}

// 右クリックメニュー(中間点を追加)
function openPointMenu(x, y, layer, local, ctx) {
  closePointMenu();
  const menu = tlEl("div", { class: "ctx-menu" });
  menu.id = "ctxMenu";
  const title = tlEl("div", { class: "ctx-title" });
  title.textContent = "中間点";
  menu.appendChild(title);

  const addHere = tlEl("div", { class: "ctx-item" });
  addHere.textContent = `この位置(${Math.round(local * 100)}%)に中間点を追加`;
  addHere.onclick = () => { ctx.onAddPoint(layer.id, local); closePointMenu(); };
  menu.appendChild(addHere);

  // この位置に近い中間点があれば「削除」を出す
  const mp = layer.midpoints || [];
  let nearIdx = -1, nd = Infinity;
  mp.forEach((t, i) => { const d = Math.abs(t - local); if (d < nd) { nd = d; nearIdx = i; } });
  if (mp.length > 1 && nearIdx >= 0 && nd <= 0.03) {
    const delHere = tlEl("div", { class: "ctx-item ctx-del" });
    delHere.textContent = `この中間点(${Math.round(mp[nearIdx] * 100)}%)を削除`;
    delHere.onclick = () => { ctx.onDeletePoint(layer.id, nearIdx); closePointMenu(); };
    menu.appendChild(delHere);
  }

  menu.appendChild(menuHint("※ 追加後、右パネルで各ステータスの値と補間を編集"));

  document.body.appendChild(menu);
  const vw = window.innerWidth, vh = window.innerHeight;
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, vw - rect.width - 8) + "px";
  menu.style.top = Math.min(y, vh - rect.height - 8) + "px";
  setTimeout(() => document.addEventListener("mousedown", onDocDown, { once: true }), 0);
}
function menuHint(text) { const h = tlEl("div", { class: "ctx-hint" }); h.textContent = text; return h; }
function onDocDown(e) { if (!e.target.closest || !e.target.closest("#ctxMenu")) closePointMenu(); }
function closePointMenu() { const m = document.getElementById("ctxMenu"); if (m) m.remove(); }
function updatePlayhead(body, project, time) {
  const head = body.querySelector("#tlPlayhead");
  if (!head) return;
  const firstTrack = body.querySelector(".tl-track");
  if (!firstTrack) return;
  const rowRect = firstTrack.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const offsetLeft = rowRect.left - bodyRect.left + body.scrollLeft;
  head.style.left = offsetLeft + (time / project.duration) * rowRect.width + "px";
}

function setupDrag(bar, hL, hR, track, layer, project, ctx) {
  let mode = null, startX = 0, origStart = 0, origEnd = 0, moved = false;

  const down = (m) => (e) => {
    if (layer.locked) return;
    if (e.button !== 0) return; // 左クリックのみ
    e.preventDefault(); e.stopPropagation();
    // 選択は「軽い」方で(タイムラインのDOMを作り直さない=ドラッグ対象ノードを壊さない)
    ctx.onSelectLight ? ctx.onSelectLight(layer.id) : ctx.onSelect(layer.id);
    mode = m; startX = e.clientX; moved = false;
    origStart = layer.start; origEnd = layer.end;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const move = (e) => {
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dur = Math.max(1e-6, project.duration);     // ドラッグ中は常に最新の尺を参照
    const delta = ((e.clientX - startX) / rect.width) * dur;
    if (Math.abs(e.clientX - startX) > 2) moved = true;
    // 上限: 尺の2倍まで(暴走防止)
    const cap = dur * 2;
    if (mode === "move") {
      const len = origEnd - origStart;
      let ns = Math.max(0, Math.min(cap - len, origStart + delta));
      layer.start = ns; layer.end = ns + len;
    } else if (mode === "left") {
      layer.start = Math.max(0, Math.min(layer.end - 0.1, origStart + delta));
    } else if (mode === "right") {
      layer.end = Math.max(layer.start + 0.1, Math.min(cap, origEnd + delta));
    }
    // ドラッグ中はタイムラインを作り直さず、この1本のバーの見た目だけ更新(ノード差し替え回避)
    bar.style.left = (layer.start / dur) * 100 + "%";
    bar.style.width = ((layer.end - layer.start) / dur) * 100 + "%";
    ctx.onDrag ? ctx.onDrag() : ctx.onChange();
  };
  const up = () => {
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
    const didMove = moved && mode;
    mode = null; moved = false;
    // 動かしたら確定(尺再計算+全再描画)。単なるクリックは選択ハイライトだけ更新。
    if (didMove) ctx.onCommit && ctx.onCommit();
    else ctx.onSelectRefresh && ctx.onSelectRefresh();
  };
  bar.addEventListener("mousedown", down("move"));
  hL.addEventListener("mousedown", down("left"));
  hR.addEventListener("mousedown", down("right"));
}

function barGradient(hex) {
  return `linear-gradient(180deg, ${lighten(hex, 18)}, ${hex})`;
}
function lighten(hex, amt) {
  const c = hex.replace("#", "");
  const n = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
  let r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  r = Math.min(255, r + amt); g = Math.min(255, g + amt); b = Math.min(255, b + amt);
  return `rgb(${r},${g},${b})`;
}
function tlClamp01(v) { return Math.min(1, Math.max(0, isNaN(v) ? 0 : v)); }
function tlEl(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs && attrs.class) e.className = attrs.class;
  if (attrs && attrs.id) e.id = attrs.id;
  return e;
}


/* ---- js/app.js ---- */
// app.js — 状態管理・プレビュー再生・エクスポート・UI配線。








// ---- プロジェクト状態 ----
const project = {
  width: 1280, height: 720, fps: 30, duration: 4, bg: "#0d1117",
  layers: [],
};
const resources = { images: {} };    // key -> HTMLImageElement
const state = { time: 0, playing: false, selectedId: null, activePresetParams: [], filter: "all" };

// ---- Undo/Redo ----
const history = new History(60);
// 編集内容のスナップショット(再生位置 state.time は含めない)
function snapshot() {
  return {
    layers: project.layers,
    duration: project.duration,
    activePresetParams: state.activePresetParams,
    selectedId: state.selectedId,
  };
}
// 編集を履歴に記録(構造変化や入力確定時に呼ぶ)
function commitHistory() { history.commit(snapshot); }
// スナップショットをプロジェクトへ復元
function restoreSnapshot(s) {
  project.layers = s.layers;
  project.duration = s.duration;
  state.activePresetParams = s.activePresetParams;
  state.selectedId = s.selectedId;
  const inp = $("duration"); if (inp) inp.value = project.duration;
  if (state.time > project.duration) state.time = project.duration;
  refresh();
}
function doUndo() {
  const s = history.undo();
  if (!s) { toast("これ以上戻せません"); return; }
  restoreSnapshot(s); toast("元に戻しました");
}
function doRedo() {
  const s = history.redo();
  if (!s) { toast("やり直せる操作がありません"); return; }
  restoreSnapshot(s); toast("やり直しました");
}

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const sctx = stage.getContext("2d");

// ---- 初期化 ----
function init() {
  applyStage();
  buildLibrary();
  wireTop();
  wireTransport();
  wireKeyboard();
  wireAutoSelect();
  wireHistory();
  // 初期プリセットを1つ置いておく
  addPreset("rotate-frame-text");
  commitHistory(); // 初期状態を履歴の起点に
  refresh();
  loop();
}

function applyStage() {
  project.width = clampInt($("canvasW").value, 16, 4096, 1280);
  project.height = clampInt($("canvasH").value, 16, 4096, 720);
  project.fps = clampInt($("fps").value, 1, 60, 30);
  project.duration = Math.max(0.5, parseFloat($("duration").value) || 4);
  project.bg = $("bgColor").value;
  stage.width = project.width;
  stage.height = project.height;
  fitStage();
}

function fitStage() {
  // プレビュー領域に収まるよう CSS で縮小表示(内部解像度は維持)
  const wrap = document.querySelector(".preview-wrap");
  const maxW = wrap.clientWidth - 24;
  const maxH = wrap.clientHeight - 24;
  const scale = Math.min(maxW / project.width, maxH / project.height, 1);
  stage.style.width = project.width * scale + "px";
  stage.style.height = project.height * scale + "px";
}

function clampInt(v, min, max, def) {
  let n = parseInt(v, 10);
  if (isNaN(n)) n = def;
  return Math.max(min, Math.min(max, n));
}

// プロジェクト尺を、最も長いレイヤーの終端に自動で合わせる
function fitDuration() {
  if (project.layers.length === 0) return;
  let maxEnd = 0;
  for (const l of project.layers) {
    if (Number.isFinite(l.end) && l.end > maxEnd) maxEnd = l.end;
  }
  if (!Number.isFinite(maxEnd) || maxEnd <= 0) return;
  const d = Math.max(0.5, Math.min(600, Math.round(maxEnd * 100) / 100)); // 上限10分
  if (Math.abs(d - project.duration) < 1e-6) return;
  project.duration = d;
  const inp = $("duration");
  if (inp) inp.value = d;
  if (state.time > d) state.time = d;
}

// ---- 左: ライブラリ ----
function buildLibrary() {
  const filter = $("libFilter");
  filter.innerHTML = "";
  const cats = ["all", ...Object.keys(CATEGORIES)];
  for (const c of cats) {
    const b = document.createElement("button");
    b.textContent = c === "all" ? "すべて" : CATEGORIES[c];
    b.className = state.filter === c ? "active" : "";
    b.onclick = () => { state.filter = c; buildLibrary(); };
    filter.appendChild(b);
  }
  const list = $("libList");
  list.innerHTML = "";
  for (const p of PRESETS) {
    if (state.filter !== "all" && p.category !== state.filter) continue;
    const card = document.createElement("div");
    card.className = "lib-card";
    card.innerHTML = `
      <span class="cat">${CATEGORIES[p.category] || p.category}</span>
      <div class="name">${p.name}</div>
      <div class="desc">${p.desc}</div>`;
    card.onclick = () => addPreset(p.id);
    list.appendChild(card);
  }
}

function addPreset(id) {
  const preset = getPreset(id);
  if (!preset) return;
  const built = preset.build();
  // 既存レイヤーと重ならないよう row(層) をずらして積む
  const baseRow = project.layers.reduce((m, l) => Math.max(m, l.row || 0), -1) + 1;
  for (const l of built.layers) {
    l.row = (l.row || 0) + baseRow;
    project.layers.push(l);
  }
  state.activePresetParams.push(...built.params.map((p) => ({ ...p, presetId: id })));
  state.selectedId = built.layers[0].id;
  fitDuration();
  toast(`「${preset.name}」を追加しました`);
  commitHistory();
  refresh();
}

// ---- 選択レイヤー ----
function selectedLayer() {
  return project.layers.find((l) => l.id === state.selectedId) || null;
}

function presetContextFor(layer) {
  // このレイヤーに関係するパラメータ定義をまとめた擬似プリセットを返す
  const params = state.activePresetParams.filter((p) => p.layer === layer.id);
  return { params };
}

// タイムライン用コールバック(共通)
function timelineCtx() {
  return {
    onSelect: (id) => { state.selectedId = id; refresh(); },
    // 軽い選択: 右パネルだけ作り直し、タイムラインDOMは触らない(ドラッグ対象ノードを壊さない)
    onSelectLight: (id) => { state.selectedId = id; drawInspectorAndStage(); },
    // クリック(ドラッグ無し)後に、選択ハイライトを反映するための全再描画
    onSelectRefresh: () => refresh(),
    onChange: () => { drawStage(); updateBarsLight(); },
    // ドラッグ中(高頻度): canvasだけ再描画。タイムライン/インスペクタは作り直さない。
    onDrag: () => { drawStage(); },
    // ドラッグ確定時: 尺を最長レイヤーに合わせ直してから全再描画+履歴
    onCommit: () => { fitDuration(); commitHistory(); refresh(); },
    onToggleHidden: (id) => {
      const l = project.layers.find((x) => x.id === id);
      if (l) { l.hidden = !l.hidden; commitHistory(); refresh(); }
    },
    onAddPoint: (id, local) => {
      const l = project.layers.find((x) => x.id === id);
      if (!l) return;
      const idx = addMidpoint(l, local);
      if (idx < 0) { toast(`その位置(${Math.round(local * 100)}%)には既に中間点があります`); return; }
      toast("中間点を追加しました");
      commitHistory();
      refresh();
    },
    onDeletePoint: (id, index) => {
      const l = project.layers.find((x) => x.id === id);
      if (!l || l.midpoints.length <= 1) return;
      removeMidpoint(l, index);
      toast("中間点を削除しました");
      commitHistory();
      refresh();
    },
    onSeek: (sec) => {
      state.playing = false;
      updatePlayButton();
      // 右パネルの作り直しはせず、canvas と再生位置表示だけ更新(クリックのラグ解消)
      seekTo(sec);
    },
  };
}

// ---- 全体リフレッシュ ----
function refresh() {
  renderTimeline($("tlBody"), project, state, timelineCtx());
  drawInspectorAndStage();
}

function drawInspectorAndStage() {
  const layer = selectedLayer();
  renderInspector($("inspectorBody"), layer, {
    preset: layer ? presetContextFor(layer) : null,
    project, state,
    // 値編集(スライダー/数値)は高頻度。canvas だけ再描画し、重いタイムライン再構築はしない。
    onChange: () => { drawStage(); },
    // パネルの行数が変わる構造的操作(中間点の増減/エフェクト追加削除並べ替え/アニメ有効無効)。履歴に記録。
    onRebuild: () => { commitHistory(); refresh(); },
    toast: (m) => toast(m),
    onDelete: (id) => deleteLayer(id),
    onDuplicate: (id) => duplicateLayer(id),
    requestImage: (cb) => requestImage(cb),
  });
  drawStage();
}

// レイヤー複製(ステータス/tracksを深くコピー)
function duplicateLayer(id) {
  const src = project.layers.find((l) => l.id === id);
  if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  copy.name = src.name + " (複製)";
  copy.row = project.layers.reduce((m, l) => Math.max(m, l.row || 0), 0) + 1;
  project.layers.push(copy);
  // プリセットパラメータ定義も複製(新IDに付け替え)
  const dupParams = state.activePresetParams
    .filter((p) => p.layer === id)
    .map((p) => ({ ...p, layer: copy.id }));
  state.activePresetParams.push(...dupParams);
  state.selectedId = copy.id;
  toast("レイヤーを複製しました");
  commitHistory();
  refresh();
}

// タイムラインのバー位置だけ軽く更新(尺変更時)
function updateBarsLight() {
  renderTimeline($("tlBody"), project, state, timelineCtx());
}

// ---- 再生/一時停止アイコン ----
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';

function updatePlayButton() {
  const btn = $("btnPlay");
  if (!btn) return;
  btn.innerHTML = state.playing ? ICON_PAUSE : ICON_PLAY;
  btn.title = state.playing ? "一時停止" : "再生";
}

// ---- 描画ループ ----
function drawStage() {
  renderFrame(sctx, project, state.time, resources);
  const ratio = project.duration > 0 ? state.time / project.duration : 0;
  const scr = $("scrubber");
  scr.value = Math.round(ratio * 1000);
  scr.style.setProperty("--fill", (ratio * 100).toFixed(1) + "%");
  $("timeLabel").innerHTML =
    `${state.time.toFixed(2)}<span class="sep">/</span>${project.duration.toFixed(2)}s`;
  updatePlayhead($("tlBody"), project, state.time);
  updateLiveReadout();
}

// 右パネルの「現在位置」ライブ表示を、再描画せず文字だけ更新する
function updateLiveReadout() {
  const live = document.getElementById("mpLive");
  if (!live) return;
  const l = selectedLayer();
  if (!l) return;
  const inRange = state.time >= l.start && state.time <= l.end;
  const dur = Math.max(1e-6, l.end - l.start);
  const local = Math.min(1, Math.max(0, (state.time - l.start) / dur));
  const sec = state.time - l.start;
  live.textContent = inRange
    ? `再生位置 ${state.time.toFixed(2)}s ／ アイテム内 ${sec.toFixed(2)}s（${Math.round(local * 100)}%）`
    : `再生位置 ${state.time.toFixed(2)}s（このアイテムの範囲外）`;
}

let lastTs = 0;
function loop(ts) {
  if (state.playing) {
    if (!lastTs) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    state.time += dt;
    // 最後まで到達したら末尾で停止(ループしない)
    if (state.time >= project.duration) {
      state.time = project.duration;
      state.playing = false;
      updatePlayButton();
    }
    drawStage();
  } else {
    lastTs = 0;
  }
  requestAnimationFrame(loop);
}

// 再生ヘッドを秒で設定(範囲clamp + 再描画)
function seekTo(sec) {
  state.time = Math.min(project.duration, Math.max(0, sec));
  drawStage();
}

// 入力欄にフォーカスがある間はショートカットを無効化する
function typingInField() {
  const a = document.activeElement;
  if (!a) return false;
  const tag = a.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || a.isContentEditable;
}

// 入力系の「確定」で履歴を1件記録する。
// range/number/color/select/textarea は change が確定時(ドラッグ終了/blur/選択)に1回だけ発火 → 1操作=1 Undo。
function wireHistory() {
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (!t || !t.tagName) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
      // ステージ設定(幅/高さ/FPS/尺/背景)やライブラリは別途 commit するので、
      // ここでは右パネル(インスペクタ)内の編集だけを拾う
      if (t.closest && t.closest("#inspectorBody")) commitHistory();
    }
  });
}

// 数値/テキスト入力にフォーカスした瞬間、中身を全選択する(334→0 などを打ちやすく)
function wireAutoSelect() {
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (t && t.tagName === "INPUT" && (t.type === "number" || t.type === "text")) {
      // 直後に select(click で選択が解除されないよう次フレーム)
      setTimeout(() => { try { t.select(); } catch (_) {} }, 0);
    }
  });
}

// ---- キーボードショートカット ----
function wireKeyboard() {
  document.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;

    // Undo/Redo は入力欄にフォーカスがあっても効かせる(ブラウザ既定の取り消しを上書き)
    if (ctrl && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      if (e.shiftKey) doRedo(); else doUndo();
      return;
    }
    if (ctrl && (e.key === "y" || e.key === "Y")) { // Ctrl+Y もやり直しに
      e.preventDefault(); doRedo(); return;
    }

    // Ctrl + ←/→: 全アイテムの端(始点/終点)のうち最寄りへ再生位置を移動
    if (ctrl && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      state.playing = false; updatePlayButton();
      seekTo(nearestEdge(state.time, e.key === "ArrowRight" ? 1 : -1));
      return;
    }

    if (typingInField()) return;
    const frame = 1 / project.fps;
    switch (e.key) {
      case " ": // スペース: 再生/停止
        e.preventDefault();
        if (!state.playing && state.time >= project.duration - 1e-6) state.time = 0;
        state.playing = !state.playing;
        updatePlayButton();
        break;
      case "ArrowRight": // 1フレーム進む
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(state.time + frame);
        break;
      case "ArrowLeft": // 1フレーム戻る
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(state.time - frame);
        break;
      case "Home":
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(0);
        break;
      case "End":
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(project.duration);
        break;
      case "Delete":
      case "Backspace": // 選択中アイテムを削除
        if (state.selectedId) {
          e.preventDefault();
          deleteLayer(state.selectedId);
        }
        break;
    }
  });
}

// 全アイテムの端(start/end)+ 0 と尺末 の集合から、dir 方向で現在位置に最も近いものを返す
function nearestEdge(time, dir) {
  const edges = new Set([0, project.duration]);
  for (const l of project.layers) { edges.add(l.start); edges.add(l.end); }
  const sorted = [...edges].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const eps = 1e-4;
  if (dir > 0) {
    for (const v of sorted) if (v > time + eps) return v;
    return project.duration;
  } else {
    for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i] < time - eps) return sorted[i];
    return 0;
  }
}

// レイヤー削除(キーボード/ボタン共通)
function deleteLayer(id) {
  project.layers = project.layers.filter((l) => l.id !== id);
  state.activePresetParams = state.activePresetParams.filter((p) => p.layer !== id);
  if (state.selectedId === id) state.selectedId = project.layers[0]?.id || null;
  fitDuration();
  toast("アイテムを削除しました");
  commitHistory();
  refresh();
}

// ---- トップバー配線 ----
function wireTop() {
  $("btnApplyStage").onclick = () => { applyStage(); refresh(); toast("ステージ設定を適用"); };
  $("btnExportPng").onclick = exportPngSequence;
  $("btnExportGif").onclick = exportGif;
  window.addEventListener("resize", () => { fitStage(); });

  // AI生成の差し込み口(将来対応)
  const key = $("apiKey");
  const gen = $("btnGenerate");
  key.addEventListener("input", () => { gen.disabled = key.value.trim().length < 8; });
  gen.onclick = () =>
    toast("生成APIは未接続です。キーと差し込み口のみ用意しています。");
}

// ---- 再生操作 ----
function wireTransport() {
  $("btnPlay").onclick = () => {
    // 末尾で止まっている状態で再生を押したら先頭から
    if (!state.playing && state.time >= project.duration - 1e-6) state.time = 0;
    state.playing = !state.playing;
    updatePlayButton();
    drawStage();
  };
  $("btnStop").onclick = () => { state.playing = false; state.time = 0; updatePlayButton(); drawStage(); };
  $("scrubber").addEventListener("input", (e) => {
    state.playing = false;
    updatePlayButton();
    state.time = (e.target.value / 1000) * project.duration;
    drawStage();
  });
  updatePlayButton();
}

// ---- 画像読み込み ----
let imageCbCounter = 0;
function requestImage(cb) {
  const input = $("imageInput");
  input.value = "";
  const handler = () => {
    const file = input.files[0];
    input.removeEventListener("change", handler);
    if (!file) return;
    const key = `img_${++imageCbCounter}`;
    const img = new Image();
    img.onload = () => { resources.images[key] = img; cb(key); toast("画像を読み込みました"); };
    img.src = URL.createObjectURL(file);
    resources.images[key] = img;
  };
  input.addEventListener("change", handler);
  input.click();
}

// ---- エクスポート: 連番PNG(ZIP) ----
async function exportPngSequence() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const zip = new ZipBuilder();
  const pad = String(totalFrames).length;

  toast(`連番PNGを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    const blob = await new Promise((res) => stage.toBlob(res, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    const name = `frame_${String(i + 1).padStart(pad, "0")}.png`;
    zip.addFile(name, buf);
    if (i % 5 === 0) toast(`連番PNGを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0)); // UIを固めない
  }
  const out = zip.build();
  downloadBlob(out, `animation_png_${project.width}x${project.height}.zip`);
  toast(`連番PNG(${totalFrames}枚)をダウンロードしました`);
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

// ---- エクスポート: GIF ----
async function exportGif() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const delay = 1000 / project.fps;
  const enc = new GIFEncoder(project.width, project.height);
  enc.setRepeat(0);
  enc.setDelay(delay);
  enc.setQuality(10);
  enc.start();

  toast(`GIFを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    enc.addFrame(sctx);
    if (i % 3 === 0) toast(`GIFを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  const bytes = enc.finish();
  const blob = new Blob([bytes], { type: "image/gif" });
  downloadBlob(blob, `animation_${project.width}x${project.height}.gif`);
  toast("GIFをダウンロードしました");
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
}

// ---- トースト ----
let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

init();

})();
