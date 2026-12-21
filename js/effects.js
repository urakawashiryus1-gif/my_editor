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
};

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

// レイヤー描画結果 srcCanvas にエフェクトスタックを順に適用し、最終canvasを返す
export function applyEffects(srcCanvas, layer, time, g) {
  let cur = srcCanvas;
  for (const eff of (layer.effects || [])) {
    const def = EFFECTS[eff.type];
    if (!def) continue;
    const p = evalEffectParams(eff, layer, time);
    cur = def.apply(cur, p, g);
  }
  return cur;
}
