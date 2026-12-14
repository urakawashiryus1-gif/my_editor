// renderer.js — レイヤー描画エンジン。
// データモデル:
//   project = { width, height, fps, duration(sec), bg, layers: [layer...] }
//   layer = {
//     id, name, type, start(sec), end(sec),
//     props: { ...静的プロパティ },
//     tracks: [ { prop, keys:[{t(0..1 ローカル), v, ease}] } ],  // ローカル=レイヤー内の相対時間
//   }
// 各レイヤー type に対応する描画関数を drawers に定義する。

import { applyEasing, lerp } from "./easing.js";

// レイヤーの指定プロパティの、グローバル秒 time における値を求める
export function evalProp(layer, prop, time) {
  const base = layer.props[prop];
  const track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track || track.keys.length === 0) return base;

  const dur = Math.max(0.0001, layer.end - layer.start);
  const local = (time - layer.start) / dur; // 0..1
  const keys = track.keys;

  if (local <= keys[0].t) return keys[0].v;
  if (local >= keys[keys.length - 1].t) return keys[keys.length - 1].v;

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (local >= a.t && local <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const p = applyEasing(b.ease || "linear", (local - a.t) / span);
      if (typeof a.v === "number") return lerp(a.v, b.v, p);
      return p < 1 ? a.v : b.v;
    }
  }
  return base;
}

// レイヤーのローカル進捗(0..1)。範囲外は clamp。
export function layerProgress(layer, time) {
  const dur = Math.max(0.0001, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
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

// 擬似乱数(シード固定) — 焦げ/炎のランダム性を再現可能にする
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
const drawers = {
  // 角丸矩形(枠/板)
  rect(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    const alpha = p("opacity");
    const radius = p("radius") || 0;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    if (p("fill")) { ctx.fillStyle = layer.props.color || "#4fd1c5"; ctx.fill(); }
    if (p("strokeWidth") > 0) {
      ctx.lineWidth = p("strokeWidth");
      ctx.strokeStyle = layer.props.strokeColor || "#ffffff";
      ctx.stroke();
    }
    ctx.restore();
  },

  // テキスト(行ごと/文字ごと出現に対応)
  text(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const cx = p("x"), cy = p("y");
    const alpha = p("opacity");
    const size = p("fontSize");
    const reveal = p("reveal"); // 0..1 表示割合
    const text = layer.props.text || "";
    const lines = text.split("\n");
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.font = `${layer.props.bold ? "bold " : ""}${size}px ${layer.props.font || "sans-serif"}`;
    ctx.fillStyle = layer.props.color || "#ffffff";
    ctx.textAlign = layer.props.align || "center";
    ctx.textBaseline = "middle";
    const lineH = size * 1.4;
    const totalChars = text.replace(/\n/g, "").length || 1;
    let shown = Math.round(totalChars * (reveal == null ? 1 : reveal));
    let count = 0;
    const startY = -((lines.length - 1) * lineH) / 2;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      let out = "";
      for (const ch of line) {
        if (count < shown) { out += ch; count++; }
      }
      if (out) ctx.fillText(out, 0, startY + i * lineH);
    }
    ctx.restore();
  },

  // 画像(ユーザー読み込み/生成素材のプレースホルダ)
  image(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const img = g.images[layer.props.src];
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    if (img && img.complete) {
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      // プレースホルダ
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fillStyle = "#2b3245"; ctx.fill();
      ctx.strokeStyle = "#4a5578"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8892b0"; ctx.font = "14px sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.label || "画像", 0, 0);
    }
    ctx.restore();
  },

  // 金属板の斜め光沢スイープ
  metalPlate(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const radius = p("radius");
    const sweep = p("sweep"); // -0.3..1.3 で左から右へ
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(cx, cy);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    // ベースの金属グラデーション
    const base = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    base.addColorStop(0, "#9aa3b2");
    base.addColorStop(0.5, "#6b7280");
    base.addColorStop(0.5, "#5b616e");
    base.addColorStop(1, "#3c4250");
    ctx.fillStyle = base; ctx.fill();
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.clip();
    // 斜めの光沢ハイライト
    const sx = -w * 0.8 + sweep * w * 1.6;
    const grad = ctx.createLinearGradient(sx - w * 0.2, -h, sx + w * 0.2, h);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(-w, -h, 2 * w, 2 * h);
    ctx.restore();
    // 縁のハイライト
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.stroke();
    ctx.restore();
  },

  // 燃える紙(焦げ + 炎)。burn(0..1) で進行。
  burningPaper(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const burn = p("burn");          // 焦げ進行 0..1
    const fire = p("fire");          // 炎の強さ 0..1
    const seed = layer.props.seed || 7;
    const rnd = mulberry32(seed);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = p("opacity");
    // 紙
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fillStyle = layer.props.color || "#f5f0e1"; ctx.fill();
    // テキスト(任意)
    if (layer.props.text) {
      ctx.fillStyle = "#333"; ctx.font = "18px serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.text, 0, 0);
    }
    // 上部からの焦げ(ノイズ状のエッジ)
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4); ctx.clip();
    const burnH = h * burn;
    const cols = 40;
    const colW = w / cols;
    ctx.fillStyle = "#1a1410";
    for (let i = 0; i < cols; i++) {
      const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
      const colBurn = Math.max(0, burnH + jitter);
      ctx.fillRect(-w / 2 + i * colW, -h / 2, colW + 1, colBurn);
    }
    // 焦げの縁(オレンジの燃焼ライン)
    if (burn > 0.02 && burn < 0.99) {
      ctx.fillStyle = "rgba(255,120,20,0.8)";
      for (let i = 0; i < cols; i++) {
        const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
        const y = -h / 2 + Math.max(0, burnH + jitter);
        ctx.fillRect(-w / 2 + i * colW, y - 3, colW + 1, 4);
      }
    }
    ctx.restore();
    // 炎(紙の周囲)
    if (fire > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const flames = 60;
      for (let i = 0; i < flames; i++) {
        const t = i / flames;
        const edge = -w / 2 + t * w;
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
    ctx.restore();
  },

  // 回転する十字の半直線ワイプ。cross が回転し、通過領域に revealLayer を出す。
  crossWipe(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    const extend = p("extend"); // 線の伸び 0..1
    const W = g.width, H = g.height;
    const maxLen = Math.hypot(W, H);
    ctx.save();
    // 下地の被リビール素材(あれば)をワイプで出す
    const target = g.images[layer.props.revealSrc];
    if (target && target.complete) {
      ctx.save();
      // 回転角に沿った扇状のクリップで徐々に出現
      const reveal = Math.min(1, extend);
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const start = rot - Math.PI;
      ctx.arc(0, 0, maxLen, start, start + Math.PI * 2 * reveal);
      ctx.closePath();
      ctx.clip();
      ctx.rotate(0);
      ctx.drawImage(target, -W / 2, -H / 2, W, H);
      ctx.restore();
    }
    // 十字の線
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = p("opacity");
    ctx.strokeStyle = layer.props.color || "#ffffff";
    ctx.lineWidth = p("lineWidth") || 3;
    ctx.shadowColor = layer.props.color || "#ffffff";
    ctx.shadowBlur = 12;
    const len = maxLen * extend;
    for (let a = 0; a < 4; a++) {
      ctx.save();
      ctx.rotate((a * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  },

  // ブランコ(振り子運動する吊り素材)
  swing(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const pivotX = p("x"), pivotY = p("y");
    const len = p("length");
    const amp = p("amplitude"); // 度
    const prog = layerProgress(layer, time);
    const decay = Math.exp(-prog * (layer.props.damping || 1.5));
    const angle = (amp * decay * Math.sin(prog * Math.PI * 2 * (layer.props.cycles || 3))) * Math.PI / 180;
    const w = p("w"), h = p("h");
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(pivotX, pivotY);
    ctx.rotate(angle);
    // 吊りロープ
    ctx.strokeStyle = layer.props.ropeColor || "#8a7a5c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, 0); ctx.lineTo(-w / 2 + 6, len);
    ctx.moveTo(w / 2 - 6, 0); ctx.lineTo(w / 2 - 6, len);
    ctx.stroke();
    // 座面/板
    roundRectPath(ctx, -w / 2, len, w, h, 6);
    ctx.fillStyle = layer.props.color || "#b5651d"; ctx.fill();
    // ピボット点
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#555"; ctx.fill();
    ctx.restore();
  },
};

// プロジェクト全体を time(秒)でキャンバスに描画
export function renderFrame(ctx, project, time, resources) {
  const g = {
    width: project.width,
    height: project.height,
    images: (resources && resources.images) || {},
  };
  // 背景
  ctx.clearRect(0, 0, project.width, project.height);
  ctx.fillStyle = project.bg || "#0d1117";
  ctx.fillRect(0, 0, project.width, project.height);

  for (const layer of project.layers) {
    if (layer.hidden) continue;
    if (time < layer.start || time > layer.end) continue;
    const fn = drawers[layer.type];
    if (fn) fn(ctx, layer, time, g);
  }
}

export { drawers };
