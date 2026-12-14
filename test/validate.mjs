// test/validate.mjs — Node 上でエンコーダ群を検証する(ブラウザ非依存部分)。
// 実際に GIF と ZIP のバイト列を生成し、マジックナンバー/構造を検証する。
import { GIFEncoder } from "../js/gif-encoder.js";
import { ZipBuilder } from "../js/zip.js";
import { applyEasing, lerp, EASING_NAMES } from "../js/easing.js";
import { evalProp, layerProgress } from "../js/renderer.js";
import { PRESETS, getPreset, CATEGORIES } from "../js/presets.js";
import { writeFileSync } from "node:fs";

let fail = 0;
const ok = (c, m) => { if (c) console.log("  ✓", m); else { console.log("  ✗", m); fail++; } };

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
