// presets.js — プリセット素材ライブラリ。
// 各プリセットは「複数レイヤー + キーフレーム + 編集可能パラメータ」の組。
// category でライブラリ内を分類する。
//   build(cx, cy) -> { layers:[...], params:[...] }
//   params は右パネルに出す調整可能値の定義。
//
// 分類(category)の違いを確認できるよう、異なる系統を複数収録:
//   - composed(合成/分離可能): 複数レイヤーに時間差アニメ(枠→テキスト など)
//   - effect(エフェクト系): 燃える紙など、単体素材に複合エフェクト
//   - transition(トランジション): 十字ワイプ
//   - motion(モーション): ブランコ/回転移動
//   - style(質感/スタイル): 金属板の光沢

let uid = 0;
const nid = () => `L${++uid}_${Math.random().toString(36).slice(2, 6)}`;

function layer(type, name, start, end, props, tracks = []) {
  return { id: nid(), type, name, start, end, props, tracks, hidden: false };
}

export const PRESETS = [
  // 1) 合成/分離可能: 枠が回転しながら出現 → その後テキスト出現
  {
    id: "rotate-frame-text",
    name: "回転枠＋テキスト出現",
    category: "composed",
    desc: "枠が時計回りに回転しながら現れ、その後に文字が出現。枠とテキストは分離編集可能。",
    build(cx, cy) {
      const frame = layer("rect", "枠", 0, 3, {
        x: cx, y: cy, w: 420, h: 220, radius: 16,
        fill: false, strokeWidth: 4, strokeColor: "#4fd1c5",
        rotation: 0, opacity: 0,
      }, [
        { prop: "rotation", keys: [
          { t: 0, v: -90, ease: "linear" },
          { t: 0.4, v: 0, ease: "easeOutCubic" },
        ]},
        { prop: "opacity", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 0.2, v: 1, ease: "easeOutQuad" },
        ]},
        { prop: "w", keys: [
          { t: 0, v: 40, ease: "linear" },
          { t: 0.4, v: 420, ease: "easeOutBack" },
        ]},
      ]);
      const txt = layer("text", "テキスト", 0, 3, {
        x: cx, y: cy, fontSize: 30, color: "#ffffff", align: "center",
        bold: true, text: "今回の目標\n① 構成を固める\n② 実装して公開", opacity: 1,
      }, [
        { prop: "reveal", keys: [
          { t: 0.45, v: 0, ease: "linear" },
          { t: 0.9, v: 1, ease: "linear" },
        ]},
        { prop: "opacity", keys: [
          { t: 0.44, v: 0, ease: "linear" },
          { t: 0.46, v: 1, ease: "linear" },
        ]},
      ]);
      return {
        layers: [frame, txt],
        params: [
          { layer: frame.id, prop: "strokeColor", label: "枠の色", type: "color", static: true },
          { layer: txt.id, prop: "text", label: "本文", type: "textarea", static: true },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 120, static: true },
          { layer: txt.id, prop: "color", label: "文字色", type: "color", static: true },
        ],
      };
    },
  },

  // 2) エフェクト系: 燃える紙(焦げ+炎の時間を揃えると一緒に燃える)
  {
    id: "burning-paper",
    name: "炎上する紙",
    category: "effect",
    desc: "上部からランダムに焦げるエフェクト+周囲の炎。焦げと炎の時間を揃えて一緒に燃える。",
    build(cx, cy) {
      const paper = layer("burningPaper", "燃える紙", 0, 4, {
        x: cx, y: cy, w: 300, h: 380, color: "#f5f0e1",
        text: "", seed: 11, burn: 0, fire: 0, opacity: 1,
      }, [
        // 焦げと炎の時間を揃える(どちらも 0.1→0.95 で進行)
        { prop: "burn", keys: [
          { t: 0.1, v: 0, ease: "linear" },
          { t: 0.95, v: 1.1, ease: "easeInQuad" },
        ]},
        { prop: "fire", keys: [
          { t: 0.1, v: 0, ease: "linear" },
          { t: 0.5, v: 1, ease: "easeOutQuad" },
          { t: 0.95, v: 0.2, ease: "easeInQuad" },
        ]},
      ]);
      return {
        layers: [paper],
        params: [
          { layer: paper.id, prop: "text", label: "紙の文字", type: "text", static: true },
          { layer: paper.id, prop: "seed", label: "焦げパターン", type: "number", min: 1, max: 999, static: true },
          { layer: paper.id, prop: "color", label: "紙の色", type: "color", static: true },
          { layer: paper.id, prop: "burn", label: "焦げ(キーフレーム)", type: "track", static: false },
          { layer: paper.id, prop: "fire", label: "炎(キーフレーム)", type: "track", static: false },
        ],
      };
    },
  },

  // 3) トランジション: 回転する十字の半直線ワイプで別素材が登場
  {
    id: "cross-wipe",
    name: "十字回転ワイプ",
    category: "transition",
    desc: "画面端まで伸びる十字が回転し、通過領域から別素材(画像/動画)が登場。",
    build(cx, cy) {
      const wipe = layer("crossWipe", "十字ワイプ", 0, 2.5, {
        x: cx, y: cy, color: "#ffd166", lineWidth: 4,
        revealSrc: "", rotation: 0, extend: 0, opacity: 1,
      }, [
        { prop: "extend", keys: [
          { t: 0, v: 0, ease: "easeOutCubic" },
          { t: 0.5, v: 1, ease: "easeOutCubic" },
        ]},
        { prop: "rotation", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 1, v: 360, ease: "easeInOutCubic" },
        ]},
      ]);
      return {
        layers: [wipe],
        params: [
          { layer: wipe.id, prop: "color", label: "線の色", type: "color", static: true },
          { layer: wipe.id, prop: "lineWidth", label: "線の太さ", type: "number", min: 1, max: 20, static: true },
          { layer: wipe.id, prop: "revealSrc", label: "登場素材", type: "image", static: true },
        ],
      };
    },
  },

  // 4) モーション: ブランコ(減衰振り子)
  {
    id: "swing",
    name: "ブランコ",
    category: "motion",
    desc: "吊り下げた素材が減衰しながら揺れる振り子運動。",
    build(cx, cy) {
      const sw = layer("swing", "ブランコ", 0, 4, {
        x: cx, y: cy - 150, length: 200, amplitude: 35,
        w: 160, h: 24, color: "#b5651d", ropeColor: "#8a7a5c",
        damping: 1.2, cycles: 4, opacity: 1,
      }, []);
      return {
        layers: [sw],
        params: [
          { layer: sw.id, prop: "amplitude", label: "振れ幅(度)", type: "number", min: 0, max: 90, static: true },
          { layer: sw.id, prop: "length", label: "ロープ長", type: "number", min: 20, max: 500, static: true },
          { layer: sw.id, prop: "damping", label: "減衰", type: "number", min: 0, max: 5, step: 0.1, static: true },
          { layer: sw.id, prop: "cycles", label: "揺れ回数", type: "number", min: 1, max: 12, static: true },
          { layer: sw.id, prop: "color", label: "座面の色", type: "color", static: true },
        ],
      };
    },
  },

  // 5) スタイル: 金属板の斜め光沢スイープ
  {
    id: "metal-sheen",
    name: "金属板の光沢",
    category: "style",
    desc: "角丸の金属板に、斜めの光沢が一瞬スイープして入る。",
    build(cx, cy) {
      const plate = layer("metalPlate", "金属板", 0, 2.5, {
        x: cx, y: cy, w: 460, h: 160, radius: 24, sweep: -0.3, opacity: 1,
      }, [
        { prop: "sweep", keys: [
          { t: 0.25, v: -0.3, ease: "linear" },
          { t: 0.55, v: 1.3, ease: "easeInOutQuad" },
        ]},
      ]);
      return {
        layers: [plate],
        params: [
          { layer: plate.id, prop: "w", label: "幅", type: "number", min: 40, max: 2000, static: true },
          { layer: plate.id, prop: "h", label: "高さ", type: "number", min: 40, max: 2000, static: true },
          { layer: plate.id, prop: "radius", label: "角丸", type: "number", min: 0, max: 200, static: true },
          { layer: plate.id, prop: "sweep", label: "光沢位置(キーフレーム)", type: "track", static: false },
        ],
      };
    },
  },

  // 6) 合成/モーション: 回転しながら左へ移動し、軌跡からテキスト出現
  {
    id: "spin-move-trail-text",
    name: "回転移動＋軌跡テキスト",
    category: "composed",
    desc: "四角形が回転しながら左へ移動し、移動後の軌跡から文字が出現。",
    build(cx, cy) {
      const box = layer("rect", "四角形", 0, 3, {
        x: cx + 250, y: cy, w: 90, h: 90, radius: 10,
        fill: true, color: "#f472b6", strokeWidth: 0, rotation: 0, opacity: 1,
      }, [
        { prop: "x", keys: [
          { t: 0, v: cx + 250, ease: "easeInOutCubic" },
          { t: 0.5, v: cx - 250, ease: "easeInOutCubic" },
        ]},
        { prop: "rotation", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 0.5, v: 540, ease: "easeOutCubic" },
        ]},
      ]);
      const txt = layer("text", "軌跡テキスト", 0, 3, {
        x: cx, y: cy, fontSize: 48, color: "#ffffff", bold: true,
        align: "center", text: "APPEAR", opacity: 1,
      }, [
        { prop: "reveal", keys: [
          { t: 0.5, v: 0, ease: "linear" },
          { t: 0.85, v: 1, ease: "linear" },
        ]},
        { prop: "opacity", keys: [
          { t: 0.49, v: 0, ease: "linear" },
          { t: 0.51, v: 1, ease: "linear" },
        ]},
      ]);
      return {
        layers: [box, txt],
        params: [
          { layer: box.id, prop: "color", label: "四角形の色", type: "color", static: true },
          { layer: txt.id, prop: "text", label: "出現テキスト", type: "text", static: true },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 160, static: true },
          { layer: txt.id, prop: "color", label: "文字色", type: "color", static: true },
        ],
      };
    },
  },
];

export const CATEGORIES = {
  composed: "合成(分離可)",
  effect: "エフェクト",
  transition: "トランジション",
  motion: "モーション",
  style: "質感/スタイル",
};

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id);
}
