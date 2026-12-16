// presets.js — プリセット素材ライブラリ(常設ステータス対応版)。
//
// 各プリセットは「中身(type) + 常設ステータス(status) + 素材固有props/tracks」の組。
// 常設ステータス X/Y は「画面中心からのオフセット」で表す(0,0 = 中央)。
//
// 分類(category): composed / effect / transition / motion / style

import { defaultStatus } from "./status.js";

let uid = 0;
const nid = () => `L${++uid}_${Math.random().toString(36).slice(2, 6)}`;

// 中間点ユーティリティ: 値一定 / 2点アニメ
const hold = (v) => [{ t: 0, v, interp: "linear" }];
const anim = (v0, v1, interp = "linear", t0 = 0, t1 = 1) => [
  { t: t0, v: v0, interp: "linear" },
  { t: t1, v: v1, interp },
];

function layer(opts) {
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
    status: Object.assign(defaultStatus(0, 0), opts.status || {}),
    props: opts.props || {},
    tracks: opts.tracks || [],
    effects: [],
  };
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
        props: { fontSize: 30, color: "#ffffff", align: "center", bold: true,
          text: "今回の目標\n① 構成を固める\n② 実装して公開" },
        tracks: [
          { prop: "reveal", keys: [{ t: 0.45, v: 0 }, { t: 0.9, v: 1 }] },
        ],
      });
      return {
        layers: [frame, txt],
        params: [
          { layer: frame.id, prop: "strokeColor", label: "枠の色", type: "color" },
          { layer: txt.id, prop: "text", label: "本文", type: "textarea" },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 120 },
          { layer: txt.id, prop: "color", label: "文字色", type: "color" },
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
        props: { fontSize: 48, color: "#ffffff", bold: true, align: "center", text: "APPEAR" },
        tracks: [{ prop: "reveal", keys: [{ t: 0.5, v: 0 }, { t: 0.85, v: 1 }] }],
      });
      return {
        layers: [box, txt],
        params: [
          { layer: box.id, prop: "color", label: "四角形の色", type: "color" },
          { layer: txt.id, prop: "text", label: "出現テキスト", type: "text" },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 160 },
          { layer: txt.id, prop: "color", label: "文字色", type: "color" },
        ],
      };
    },
  },

  // 7) 単体素材: 画像 / テキスト / 四角形(土台テスト用の素のパーツ)
  {
    id: "plain-text",
    name: "テキスト(単体)",
    category: "composed",
    desc: "常設ステータスだけで動かせる素のテキスト。中間点の練習に最適。",
    build() {
      const txt = layer({
        name: "テキスト", type: "text", start: 0, end: 4, row: 0, color: "#8aa0ff",
        props: { fontSize: 48, color: "#ffffff", bold: true, align: "center", text: "テキスト" },
      });
      return {
        layers: [txt],
        params: [
          { layer: txt.id, prop: "text", label: "本文", type: "textarea" },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 200 },
          { layer: txt.id, prop: "color", label: "文字色", type: "color" },
        ],
      };
    },
  },
  {
    id: "plain-image",
    name: "画像(単体)",
    category: "composed",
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
  composed: "合成/単体",
  effect: "エフェクト",
  transition: "トランジション",
  motion: "モーション",
  style: "質感/スタイル",
};

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id);
}
