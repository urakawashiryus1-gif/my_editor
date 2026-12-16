// test/bundle-smoke.mjs — 束ねた app.bundle.js を最小 DOM スタブ上で実行し、
// モジュール連結で参照エラーが出ないこと、ライブラリDOMが構築されることを確認する。
import { readFileSync } from "node:fs";
import vm from "node:vm";

const bundle = readFileSync(new URL("../app.bundle.js", import.meta.url), "utf8");

// 最小 DOM スタブ
function makeEl(id) {
  const children = [];
  const el = {
    id, value: "", textContent: "", innerHTML: "", className: "",
    style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => "" },
    children, files: [],
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild(c) { children.push(c); return c; },
    append(...cs) { children.push(...cs); },
    addEventListener() {}, removeEventListener() {},
    setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 150 }),
    querySelector: () => null, querySelectorAll: () => [],
    getContext: () => ctx2d(),
    toBlob(cb) { cb(new Blob([new Uint8Array(4)])); },
    onclick: null, oninput: null, onchange: null,
    set width(v) {}, set height(v) {}, get clientWidth() { return 800; }, get clientHeight() { return 400; },
  };
  return el;
}
function ctx2d() {
  const noop = () => {};
  return new Proxy({ getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createLinearGradient: () => ({ addColorStop: noop }),
    canvas: { width: 10, height: 10 } },
    { get: (t, p) => (p in t ? t[p] : noop), set: () => true });
}

const ids = ["canvasW","canvasH","fps","duration","bgColor","btnApplyStage","btnExportPng",
  "btnExportGif","libFilter","libList","apiKey","genPrompt","btnGenerate","stage","stageScroll",
  "btnPlay","btnStop","scrubber","timeLabel","timeline","tlBody","inspectorBody","imageInput","toast"];
const store = {};
for (const id of ids) store[id] = makeEl(id);
store.canvasW.value = "1280"; store.canvasH.value = "720";
store.fps.value = "30"; store.duration.value = "4"; store.bgColor.value = "#0d1117";

const document = {
  getElementById: (id) => store[id] || makeEl(id),
  querySelector: (sel) => {
    if (sel === ".preview-wrap") return makeEl("pw");
    return makeEl("q");
  },
  createElement: (tag) => makeEl(tag),
  body: makeEl("body"),
  addEventListener() {},
};
const windowStub = { addEventListener() {}, requestAnimationFrame: () => 0 };

const sandbox = {
  document, window: windowStub,
  requestAnimationFrame: () => 0,
  URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
  Image: function () { this.onload = null; },
  Blob: globalThis.Blob,
  setTimeout: () => 0, clearTimeout: () => {}, console,
  Math, Object, Array, JSON, String, Number, Date, parseInt, parseFloat, isNaN,
  Uint8Array, Uint8ClampedArray, Int32Array, Float64Array, DataView, ArrayBuffer, Proxy,
};
sandbox.globalThis = sandbox;

try {
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox, { filename: "app.bundle.js" });
  // ライブラリが構築され、カードが生成されたか(= PRESETS 件数ぶん append された)
  const cards = store.libList.children.length;
  if (cards >= 6) {
    console.log(`✓ バンドル実行 OK: ライブラリに ${cards} 枚のカードを構築`);
    process.exit(0);
  } else {
    console.log(`✗ ライブラリのカードが不足: ${cards}`);
    process.exit(1);
  }
} catch (e) {
  console.log("✗ バンドル実行で例外:", e.message);
  console.log(e.stack.split("\n").slice(0, 4).join("\n"));
  process.exit(1);
}
