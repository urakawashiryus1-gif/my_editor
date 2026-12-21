// presets.js — プリセット素材ライブラリ(常設ステータス対応版)。
//
// 各プリセットは「中身(type) + 常設ステータス(status) + 素材固有props/tracks」の組。
// 常設ステータス X/Y は「画面中心からのオフセット」で表す(0,0 = 中央)。
//
// 分類(category): composed / effect / transition / motion / style

import { STATUS_KEYS, INTERPOLATIONS } from "./status.js";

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

export const PRESETS = [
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

export const CATEGORIES = {
  basic: "基本素材",
  composed: "合成/演出",
  effect: "エフェクト",
  transition: "トランジション",
  motion: "モーション",
  style: "質感/スタイル",
};

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id);
}
