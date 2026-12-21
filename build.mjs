// build.mjs — ES Modules を 1 本のクラシックスクリプトに束ねて index.html に埋め込む。
// file:// でダブルクリック起動しても CORS に阻まれず動くようにするためのビルド。
// 使い方: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("./", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8");

// import/export 行を除去して「素の JS」にする。
// 本プロジェクトのモジュールは副作用が無く、トップレベルの関数/定数宣言のみなので、
// 宣言から export を外して全モジュールを 1 スコープに並べれば参照が解決する。
function strip(src) {
  return src
    // `import { ... } from "...";`（複数行対応）を削除
    .replace(/^\s*import\s+[^;]*?;\s*$/gms, "")
    // `export const/function/class/let/var` の export だけ外す
    .replace(/^\s*export\s+(const|function|class|let|var)\b/gm, "$1")
    // `export { ... };` を削除
    .replace(/^\s*export\s*\{[^}]*\};?\s*$/gms, "")
    // `export default` → 無名は使っていないので素通し（保険）
    .replace(/^\s*export\s+default\s+/gm, "");
}

// 依存順に並べる（app.js は最後）
const order = [
  "js/easing.js",
  "js/status.js",
  "js/history.js",
  "js/effects.js",
  "js/gif-encoder.js",
  "js/zip.js",
  "js/renderer.js",
  "js/presets.js",
  "js/inspector.js",
  "js/timeline.js",
  "js/app.js",
];

const banner =
  "// === 自動生成ファイル: build.mjs が js/*.js を束ねたもの。直接編集しないこと。 ===\n" +
  "// 元ソースは js/ 以下のモジュール。再生成: node build.mjs\n";

const bundle =
  banner +
  "(function(){\n'use strict';\n" +
  order.map((f) => `\n/* ---- ${f} ---- */\n` + strip(read(f))).join("\n") +
  "\n})();\n";

writeFileSync(new URL("app.bundle.js", ROOT), bundle, "utf8");

// index.dev.html(モジュール版テンプレート)の <script type="module" ...> を、
// 束ねたスクリプトのインライン埋め込みに差し替えて index.html を生成する。
// → index.html は file:// ダブルクリックでそのまま動く自己完結版になる。
let html = read("index.dev.html");

// CSS も内蔵する(file:// で外部CSSが読めずレイアウトが崩れるのを防ぐ)
const css = read("css/style.css");
html = html.replace(
  /<link\s+rel="stylesheet"\s+href="css\/style\.css"\s*\/>/,
  `<style>\n${css}\n</style>`
);

// スクリプトをインライン埋め込みに差し替え
const inlineTag = `<script>\n${bundle}\n</script>`;
html = html.replace(
  /<script\s+type="module"\s+src="js\/app\.js"><\/script>/,
  inlineTag
);
// 自動生成の注記を <head> 直後に入れておく
html = html.replace(
  /<head>/,
  `<head>\n  <!-- このファイルは build.mjs による自動生成(自己完結版: CSS+JS内蔵)。編集は js/・css/・index.dev.html で行い、node build.mjs で再生成する。 -->`
);
writeFileSync(new URL("index.html", ROOT), html, "utf8");

console.log(`bundled ${order.length} modules + CSS -> index.html (self-contained, ${html.length} bytes)`);
