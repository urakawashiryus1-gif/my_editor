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
    quadraticCurveTo: noop, closePath: noop, fill: noop, stroke: noop, clip: noop, rect: noop,
    ellipse: noop,
    fillText: noop, strokeText: noop, drawImage: noop,
    measureText: (s) => ({ width: (s ? s.length : 0) * 10 }),
    setTransform: noop, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createLinearGradient: () => ({ addColorStop: noop }),
    set imageSmoothingEnabled(v) {}, get imageSmoothingEnabled() { return true; },
    set filter(v) {}, get filter() { return "none"; },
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

// ---- エフェクトパイプラインが例外無く走るか(オフスクリーン経由) ----
// Node 用に最小の canvas ファクトリを document に生やす
globalThis.document = {
  createElement: (tag) => {
    if (tag !== "canvas") return {};
    return { width: 0, height: 0, getContext: () => makeCtx() };
  },
};
try {
  const built2 = getPreset("basic-rect").build();
  const layer = built2.layers[0];
  layer.row = 0;
  layer.effects = [
    { type: "outline", params: { color: "#fff", size: 4 }, anim: {} },
    { type: "shadow", params: { color: "#000", angle: 135, distance: 10, blur: 6, opacity: 70 }, anim: {} },
  ];
  const proj2 = { width: 640, height: 360, fps: 30, duration: 4, bg: "#000", layers: [layer] };
  const cf = makeCtx();
  renderFrame(cf, proj2, 1.0, {});
  ok(true, "エフェクト付きレイヤーの描画が例外無く完了");
} catch (e) {
  ok(false, "エフェクト描画で例外: " + e.message);
}

// モーション(反復移動)が translate を動かすこと
try {
  const b3 = getPreset("basic-rect").build();
  const lay = b3.layers[0]; lay.row = 0;
  lay.effects = [{ type: "repeatMove", params: { angle: 0, amp: 100, period: 1, method: "sine" }, anim: {} }];
  const proj3 = { width: 640, height: 360, fps: 30, duration: 4, bg: "#000", layers: [lay] };
  const ca = makeCtx(); renderFrame(ca, proj3, 0.0, {});   // 変位0
  const cb = makeCtx(); renderFrame(cb, proj3, 0.25, {});  // +X最大付近
  const xa = ca._log.find((x) => x[0] === "translate")[1];
  const xb = cb._log.find((x) => x[0] === "translate")[1];
  ok(Math.abs(xb - xa - 100) < 2, "反復移動エフェクトで translate が+100px動く");
} catch (e) {
  ok(false, "モーション描画で例外: " + e.message);
}

console.log(fail === 0 ? "\nRENDER OK" : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
