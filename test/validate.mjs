// test/validate.mjs — Node 上でエンコーダ群を検証する(ブラウザ非依存部分)。
// 実際に GIF と ZIP のバイト列を生成し、マジックナンバー/構造を検証する。
import { GIFEncoder } from "../js/gif-encoder.js";
import { ZipBuilder } from "../js/zip.js";
import { applyEasing, lerp, EASING_NAMES } from "../js/easing.js";
import { evalProp, layerProgress } from "../js/renderer.js";
import { PRESETS, getPreset, CATEGORIES } from "../js/presets.js";
import { evalStatus, evalStatusValue, defaultStatus, ensureStatus, addMidpoint, removeMidpoint,
  enableStatusAnimation, disableStatusAnimation,
  INTERP_KEYS, INTERPOLATIONS, STATUS_KEYS } from "../js/status.js";
import { EFFECTS, EFFECT_TYPES, createEffect, evalEffectParams, collectMotion, hasPixelEffects } from "../js/effects.js";
import { History } from "../js/history.js";
import { writeFileSync } from "node:fs";

let fail = 0;
const ok = (c, m) => { if (c) console.log("  ✓", m); else { console.log("  ✗", m); fail++; } };

// ---- 共通中間点 + ステータス別の値/補間(enabled考慮) ----
console.log("status (共通中間点):");
const midpoints = [0, 0.5, 1];
const stX = { values: [-30, 60, 30], interps: [null, "linear", "linear"], enabled: true };
ok(evalStatusValue(midpoints, stX, 0) === -30, "t=0 -> -30");
ok(evalStatusValue(midpoints, stX, 0.5) === 60, "t=0.5 -> 60(中間点)");
ok(evalStatusValue(midpoints, stX, 1) === 30, "t=1 -> 30");
ok(Math.abs(evalStatusValue(midpoints, stX, 0.25) - 15) < 0.01, "t=0.25 -> 15(線形)");
ok(Math.abs(evalStatusValue(midpoints, stX, 0.75) - 45) < 0.01, "t=0.75 -> 45");
// enabled=false は中間点を無視して一定値(values[0])
const stOff = { values: [-30, 60, 30], interps: [null, "linear", "linear"], enabled: false };
ok(evalStatusValue(midpoints, stOff, 0.5) === -30, "enabled=false は常にvalues[0](一定)");
// 瞬間移動(区間ごとの補間)
const stInst = { values: [0, 100], interps: [null, "instant"], enabled: true };
ok(evalStatusValue([0, 1], stInst, 0.99) === 0, "瞬間移動: 直前は0");
ok(evalStatusValue([0, 1], stInst, 1) === 100, "瞬間移動: 到達で100");
ok(INTERP_KEYS.length >= 7, `補間方法 ${INTERP_KEYS.length} 種(>=7)`);
ok(!!INTERPOLATIONS.linear && !!INTERPOLATIONS.bounce && !!INTERPOLATIONS.elastic, "直線/バウンド/弾性 を含む");

// addMidpoint: 全ステータスに一斉挿入、現在値を初期値にする
console.log("status.addMidpoint:");
const mk = (a, b) => ({ values: [a, b], interps: [null, "linear"], enabled: true });
const Lm = { start: 0, end: 2, midpoints: [0, 1],
  status: { x: mk(0,100), y: mk(0,0), z: mk(0,0), opacity: mk(100,100),
            scale: mk(100,100), aspect: mk(100,100), angle: mk(0,0) } };
const idx = addMidpoint(Lm, 0.5);
ok(idx === 1, "0.5は中央に挿入(index=1)");
ok(Lm.midpoints.length === 3, "midpoints が3点に");
ok(STATUS_KEYS.every((k) => Lm.status[k].values.length === 3), "全ステータスの values が3点に揃う");
ok(Math.abs(Lm.status.x.values[1] - 50) < 0.01, "挿入点のX値は現在値50");
ok(addMidpoint(Lm, 0.5) === -1, "同位置への再追加は拒否(-1)");
removeMidpoint(Lm, 1);
ok(Lm.midpoints.length === 2 && Lm.status.x.values.length === 2, "removeMidpoint で全ステータス削除");

// enable/disable: ◆で有効化すると中間点が2点以上になり段階変化可能に
console.log("status.enable/disable:");
const Le = ensureStatus({ start: 0, end: 2, midpoints: [0], status: defaultStatus(0, 0) });
ok(Le.status.x.enabled === false, "初期はアニメ無効");
enableStatusAnimation(Le, "x", 0); // local=0(端)→反対端にも点を用意
ok(Le.status.x.enabled === true, "有効化でenabled=true");
ok(Le.midpoints.length >= 2, "端で有効化しても2点以上確保");
disableStatusAnimation(Le, "x");
ok(Le.status.x.enabled === false, "無効化でenabled=false");

// ---- evalStatus(統合評価) ----
console.log("status.evalStatus:");
const L = ensureStatus({
  start: 0, end: 2, flipH: false, fadeIn: 0, fadeOut: 0,
  midpoints: [0, 1],
  status: Object.assign(defaultStatus(0, 0), {
    x: { values: [0, 200], interps: [null, "linear"], enabled: true },
    opacity: { values: [0, 100], interps: [null, "linear"], enabled: true },
    angle: { values: [0, 180], interps: [null, "linear"], enabled: true },
  }),
});
const mid = evalStatus(L, 1); // ローカル0.5
ok(Math.abs(mid.x - 100) < 1, "x中間 ~100");
ok(Math.abs(mid.opacity - 0.5) < 0.02, "opacity中間 ~0.5");
ok(Math.abs(mid.angle - Math.PI / 2) < 0.02, "angle中間 ~90度(ラジアン)");
// フェードイン
const LF = ensureStatus({ start: 0, end: 2, midpoints: [0], status: defaultStatus(0, 0), fadeIn: 1, fadeOut: 0 });
ok(evalStatus(LF, 0).opacity === 0, "フェードイン開始は不透明度0");
ok(Math.abs(evalStatus(LF, 0.5).opacity - 0.5) < 0.02, "フェードイン途中 ~0.5");
ok(Math.abs(evalStatus(LF, 1).opacity - 1) < 0.02, "フェードイン完了 ~1");
// プリセットが共通中間点+ステータスを持つこと
for (const p of PRESETS) {
  const built = p.build();
  const allOk = built.layers.every((l) =>
    Array.isArray(l.midpoints) && l.status &&
    STATUS_KEYS.every((k) => l.status[k] && l.status[k].values.length === l.midpoints.length));
  ok(allOk, `共通中間点+整合: ${p.name}`);
}

// ---- 映像エフェクト ----
console.log("effects:");
ok(EFFECT_TYPES.length >= 6, `エフェクト ${EFFECT_TYPES.length} 種(>=6)`);
ok(["outline","shadow","colorAdjust","mosaic","blur","clip"].every((t) => EFFECTS[t]),
  "縁取り/影/色調補正/モザイク/ぼかし/クリッピングを含む");
// createEffect は default 値で params を初期化
const fx = createEffect("outline");
ok(fx && fx.type === "outline" && fx.params.size === 4 && fx.params.color === "#ffffff", "createEffect(outline) 既定値");
ok(fx.anim && typeof fx.anim === "object", "createEffect は anim を持つ");
ok(createEffect("shadow").params.distance === 12, "createEffect(shadow) 距離既定12");
// evalEffectParams: anim無しは固定値、anim有りは中間点評価
const L2 = ensureStatus({ start: 0, end: 2, midpoints: [0, 1], status: defaultStatus(0, 0) });
const e2 = createEffect("blur");
e2.params.amount = 5;
ok(evalEffectParams(e2, L2, 0).amount === 5, "anim無し: 固定値5");
e2.anim.amount = { values: [0, 20], interps: [null, "linear"], enabled: true };
ok(Math.abs(evalEffectParams(e2, L2, 1).amount - 10) < 0.01, "anim有り: ローカル0.5で中間値10");
ok(evalEffectParams(e2, L2, 0).amount === 0, "anim有り: 始点0");
ok(evalEffectParams(e2, L2, 2).amount === 20, "anim有り: 終点20");

// ---- モーション系エフェクト ----
console.log("effects (motion):");
const motionTypes = ["repeatMove","repeatRotate","randomMove","randomRotate","flyIn","flyOut","center","blink","zoomIn","charReveal"];
ok(motionTypes.every((t) => EFFECTS[t] && EFFECTS[t].motion && EFFECTS[t].transform), "モーション10種が transform を持つ");
ok(!EFFECTS.outline.motion && !!EFFECTS.outline.apply, "縁取りはピクセル系(apply)");
// 反復移動: 周期1秒・振幅60・単振動 → time=0.25で+X方向にほぼ最大
const LM = ensureStatus({ start: 0, end: 4, midpoints: [0], status: defaultStatus(0, 0),
  effects: [ { type: "repeatMove", params: { angle: 0, amp: 60, period: 1, method: "sine" }, anim: {} } ] });
const m025 = collectMotion(LM, 0.25, { width: 1280, height: 720 }, {});
ok(Math.abs(m025.dx - 60) < 1 && Math.abs(m025.dy) < 1, "反復移動: 1/4周期で+X最大付近");
const m0 = collectMotion(LM, 0.0, { width: 1280, height: 720 }, {});
ok(Math.abs(m0.dx) < 1, "反復移動: t=0で変位ほぼ0");
// hasPixelEffects: motionだけなら false
ok(hasPixelEffects(LM) === false, "モーションのみは hasPixelEffects=false(直描き)");
const LP = { effects: [ { type: "blur", params: { amount: 3 }, anim: {} } ] };
ok(hasPixelEffects(LP) === true, "ぼかしは hasPixelEffects=true");
// flyIn: 登場完了後(duration超)は変位0
const LF2 = { start: 0, end: 4, midpoints: [0], status: defaultStatus(0,0),
  effects: [ { type: "flyIn", params: { dir: "left", duration: 0.6, ease: "linear" }, anim: {} } ] };
ensureStatus(LF2);
const fin = collectMotion(LF2, 1.0, { width: 1280, height: 720 }, {});
ok(Math.abs(fin.dx) < 1, "画面外から登場: 完了後は定位置");
const mid2 = collectMotion(LF2, 0.0, { width: 1280, height: 720 }, {});
ok(mid2.dx < -100, "画面外から登場: t=0は左に大きくオフセット");
// charReveal: 時間で文字数が増える
const LC = { start: 0, end: 4, midpoints: [0], status: defaultStatus(0,0),
  effects: [ { type: "charReveal", params: { perChar: 0.1, start: 0 }, anim: {} } ] };
ensureStatus(LC);
ok(collectMotion(LC, 0.0, {width:100,height:100}, {}).charCount === 0, "一文字登場: t=0で0文字");
ok(Math.abs(collectMotion(LC, 0.5, {width:100,height:100}, {}).charCount - 5) < 0.5, "一文字登場: 0.5sで約5文字");

// ---- Undo/Redo ----
console.log("history:");
let model = { v: 0 };
const h = new History(10);
h.commit(() => ({ ...model }));           // 起点 v=0
model.v = 1; h.commit(() => ({ ...model })); // v=1
model.v = 2; h.commit(() => ({ ...model })); // v=2
ok(h.canUndo() && !h.canRedo(), "起点+2編集: undo可/redo不可");
ok(h.undo().v === 1, "undo -> v=1");
ok(h.undo().v === 0, "undo -> v=0(起点)");
ok(!h.canUndo(), "起点でこれ以上戻せない");
ok(h.redo().v === 1, "redo -> v=1");
ok(h.redo().v === 2, "redo -> v=2");
ok(!h.canRedo(), "先頭でこれ以上進めない");
// 途中でundoしてから新規編集するとredo分は破棄される
h.undo(); // v=1
model.v = 9; h.commit(() => ({ ...model }));
ok(!h.canRedo(), "undo後の新規編集でredoは破棄");
ok(h.undo().v === 1, "新規編集からundoでv=1");
// 変化なしのcommitは積まれない
const h2 = new History(10);
h2.commit(() => ({ a: 1 }));
h2.commit(() => ({ a: 1 }));
ok(!h2.canUndo(), "同一状態の連続commitは無視");

// ---- easing ----
console.log("easing:");
ok(applyEasing("linear", 0.5) === 0.5, "linear(0.5)=0.5");
ok(applyEasing("easeOutQuad", 1) === 1, "easeOutQuad(1)=1");
ok(applyEasing("easeInQuad", 0) === 0, "easeInQuad(0)=0");
ok(lerp(0, 10, 0.5) === 5, "lerp(0,10,.5)=5");
ok(EASING_NAMES.length >= 8, "イージング >=8 種");

// ---- renderer evalProp ----
console.log("renderer.evalProp:");
const layer = {
  start: 0, end: 2, props: { x: 100 },
  tracks: [{ prop: "x", keys: [{ t: 0, v: 0, ease: "linear" }, { t: 1, v: 200, ease: "linear" }] }],
};
ok(evalProp(layer, "x", 0) === 0, "t=0 -> 0");
ok(evalProp(layer, "x", 2) === 200, "t=end -> 200");
ok(Math.abs(evalProp(layer, "x", 1) - 100) < 1, "t=中間 -> ~100");
ok(layerProgress(layer, 1) === 0.5, "progress 0.5");
ok(evalProp({ start: 0, end: 1, props: { y: 42 }, tracks: [] }, "y", 0.5) === 42, "トラック無しは基本値");

// ---- presets ----
console.log("presets:");
ok(PRESETS.length >= 6, `プリセット ${PRESETS.length} 件 (>=6)`);
const cats = new Set(PRESETS.map((p) => p.category));
ok(cats.size >= 4, `分類の種類 ${cats.size} (>=4): ${[...cats].join(",")}`);
for (const p of PRESETS) {
  const built = p.build(640, 360);
  const good = Array.isArray(built.layers) && built.layers.length >= 1 && Array.isArray(built.params);
  ok(good, `build: ${p.name} -> layers=${built.layers.length}, params=${built.params.length}`);
}
ok(getPreset("burning-paper").category === "effect", "炎上する紙 = effect");
ok(getPreset("rotate-frame-text"), "枠→テキスト プリセット存在");

// ---- ZIP ----
console.log("zip:");
const zb = new ZipBuilder();
const payload = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]);
zb.addFile("frame_001.png", payload);
zb.addFile("frame_002.png", payload);
const blob = zb.build();
const zipBuf = Buffer.from(await blob.arrayBuffer());
ok(zipBuf[0] === 0x50 && zipBuf[1] === 0x4b, "ZIP シグネチャ PK");
// End-of-central-directory シグネチャ 0x06054b50 を末尾付近に含む
const hasEOCD = zipBuf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
ok(hasEOCD, "ZIP 終端レコードあり");
writeFileSync(new URL("./out.zip", import.meta.url), zipBuf);
ok(zipBuf.length > 50, `ZIP サイズ ${zipBuf.length} bytes`);

// ---- GIF ----
console.log("gif:");
// 最小限の 2D コンテキスト擬似: getImageData を返すだけ
const W = 32, H = 32;
function fakeCtx(r, g, b) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
  }
  return { getImageData: () => ({ data }) };
}
const enc = new GIFEncoder(W, H);
enc.setRepeat(0); enc.setDelay(100); enc.setQuality(10); enc.start();
enc.addFrame(fakeCtx(255, 0, 0));
enc.addFrame(fakeCtx(0, 128, 255));
enc.addFrame(fakeCtx(0, 200, 0));
const gif = enc.finish();
const gifBuf = Buffer.from(gif);
const header = Buffer.from(gifBuf.slice(0, 6)).toString("latin1");
ok(header === "GIF89a", `GIF ヘッダ ${header}`);
ok(gifBuf[gifBuf.length - 1] === 0x3b, "GIF トレーラ 0x3B");
// NETSCAPE ループ拡張を含む
ok(gifBuf.includes(Buffer.from("NETSCAPE2.0", "latin1")), "GIF ループ拡張あり");
writeFileSync(new URL("./out.gif", import.meta.url), gifBuf);
ok(gifBuf.length > 100, `GIF サイズ ${gifBuf.length} bytes`);

console.log(fail === 0 ? "\nALL PASS" : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
