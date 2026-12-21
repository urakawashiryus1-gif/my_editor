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

import { applyEasing, lerp } from "./easing.js";
import { evalStatus, localProgress } from "./status.js";
import { applyEffects, hasPixelEffects, collectMotion } from "./effects.js";

// 素材固有プロパティ(tracks=従来キーフレーム)の評価。常設ステータスとは別系統。
export function evalProp(layer, prop, time) {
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

export function layerProgress(layer, time) {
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

export function renderFrame(ctx, project, time, resources) {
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

export { drawers };
