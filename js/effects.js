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

import { evalStatusValue } from "./status.js";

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
export const EFFECTS = {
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

export const EFFECT_TYPES = Object.keys(EFFECTS);

// エフェクト追加用の初期オブジェクト(paramsはdefaultで初期化, animは空)
export function createEffect(type) {
  const def = EFFECTS[type];
  if (!def) return null;
  const params = {};
  for (const pr of def.params) params[pr.key] = pr.default;
  return { type, params, anim: {} };
}

// time における、あるエフェクトの実効パラメータ(中間点があれば評価)
export function evalEffectParams(effect, layer, time) {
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
export function applyEffects(srcCanvas, layer, time, g) {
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
export function hasPixelEffects(layer) {
  return (layer.effects || []).some((e) => EFFECTS[e.type] && EFFECTS[e.type].apply);
}

// モーション系(transform)を集計して、ステータスへのオフセットを返す。
// 戻り値: { dx, dy, dAngle(rad), scaleMul, opacityMul, pivotX, pivotY, charCount|null }
export function collectMotion(layer, time, g, st) {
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
