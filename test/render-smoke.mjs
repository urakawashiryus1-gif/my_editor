// test/render-smoke.mjs — renderFrame が常設ステータスを適用して実際に描画することを、
// 最小の Canvas2D スタブで「変換呼び出しの記録」を使って検証する。
import { renderFrame } from "../js/renderer.js";
import { getPreset } from "../js/presets.js";

let fail = 0;
const ok = (c, m) => { if (c) console.log("  ✓", m); else { console.log("  ✗", m); fail++; } };

// 変換呼び出しを記録するスタブ
function makeCtx() {
  const log = [];
  const noop = () => {};
  const self = {
    _log: log,
    save: () => log.push(["save"]),
    restore: () => log.push(["restore"]),
    translate: (x, y) => log.push(["translate", x, y]),
    rotate: (a) => log.push(["rotate", a]),
    scale: (x, y) => log.push(["scale", x, y]),
    clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, moveTo: noop, lineTo: noop, arc: noop, arcTo: noop,
    quadraticCurveTo: noop, closePath: noop, fill: noop, stroke: noop, clip: noop,
    fillText: noop, strokeText: noop, drawImage: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    set globalAlpha(v) { log.push(["alpha", v]); },
    get globalAlpha() { return 1; },
    set globalCompositeOperation(v) { log.push(["blend", v]); },
    get globalCompositeOperation() { return "source-over"; },
    set fillStyle(v) {}, get fillStyle() { return "#000"; },
    set strokeStyle(v) {}, get strokeStyle() { return "#000"; },
    set lineWidth(v) {}, get lineWidth() { return 1; },
    set font(v) {}, get font() { return ""; },
    set textAlign(v) {}, get textAlign() { return "center"; },
    set textBaseline(v) {}, get textBaseline() { return "middle"; },
    set shadowColor(v) {}, set shadowBlur(v) {},
  };
  return self;
}

const project = { width: 1280, height: 720, fps: 30, duration: 4, bg: "#000", layers: [] };
const built = getPreset("spin-move-trail-text").build();
built.layers.forEach((l, i) => { l.row = i; project.layers.push(l); });

// 動く四角形(x: 250 -> -250 を accelDecel)の描画。先頭/中間/末尾で translate のXが変わるはず。
function firstLayerTranslateX(ctx) {
  // drawLayer は save → alpha → blend → translate(centerX+x, ...) の順
  const e = ctx._log.find((x) => x[0] === "translate");
  return e ? e[1] : null;
}

const c0 = makeCtx(); renderFrame(c0, project, 0.0, {});
const c1 = makeCtx(); renderFrame(c1, project, 1.5, {}); // 四角形 end=3 のローカル0.5
const c2 = makeCtx(); renderFrame(c2, project, 3.0, {});

const x0 = firstLayerTranslateX(c0);
const x1 = firstLayerTranslateX(c1);
const x2 = firstLayerTranslateX(c2);

ok(x0 != null, "フレーム0で描画(translate呼び出しあり)");
// センターは 640。x: 250->(-250)。先頭は 640+250=890 付近(row昇順で最初に描くのはrow0=テキスト)
// → row0 はテキスト(x中間点なし=0)なので 640。四角形(row1)が動く。
// 全translateを集めて「動いているレイヤーがいる」ことを確認する。
function allTranslateXs(ctx) { return ctx._log.filter((x) => x[0] === "translate").map((x) => x[1]); }
const set0 = allTranslateXs(c0), set2 = allTranslateXs(c2);
const moved = set0.some((v, i) => set2[i] != null && Math.abs(v - set2[i]) > 50);
ok(moved, "常設ステータスのXアニメで translate が変化(素材が移動)");

// 回転も適用されるか(rotate 呼び出しが存在)
const hasRotate = c1._log.some((x) => x[0] === "rotate");
ok(hasRotate, "回転角ステータスで rotate が呼ばれる");

// scale(拡大率×縦横比×反転) が各レイヤーで呼ばれる
const hasScale = c1._log.some((x) => x[0] === "scale");
ok(hasScale, "拡大率ステータスで scale が呼ばれる");

// row 順で描画されること: save の回数 = 背景除く可視レイヤー数ぶん drawLayer が走る
const saves = c1._log.filter((x) => x[0] === "save").length;
ok(saves >= project.layers.length, `drawLayer が全可視レイヤーで実行(save>=${project.layers.length})`);

console.log(fail === 0 ? "\nRENDER OK" : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
