// app.js — 状態管理・プレビュー再生・エクスポート・UI配線。
import { renderFrame } from "./renderer.js";
import { PRESETS, CATEGORIES, getPreset } from "./presets.js";
import { renderInspector } from "./inspector.js";
import { renderTimeline, updatePlayhead } from "./timeline.js";
import { addMidpoint, removeMidpoint } from "./status.js";
import { History } from "./history.js";
import { GIFEncoder } from "./gif-encoder.js";
import { ZipBuilder } from "./zip.js";

// ---- プロジェクト状態 ----
const project = {
  width: 1280, height: 720, fps: 30, duration: 4, bg: "#0d1117",
  layers: [],
};
const resources = { images: {} };    // key -> HTMLImageElement
const state = { time: 0, playing: false, selectedId: null, activePresetParams: [], filter: "all" };

// ---- Undo/Redo ----
const history = new History(60);
// 編集内容のスナップショット(再生位置 state.time は含めない)
function snapshot() {
  return {
    layers: project.layers,
    duration: project.duration,
    activePresetParams: state.activePresetParams,
    selectedId: state.selectedId,
  };
}
// 編集を履歴に記録(構造変化や入力確定時に呼ぶ)
function commitHistory() { history.commit(snapshot); }
// スナップショットをプロジェクトへ復元
function restoreSnapshot(s) {
  project.layers = s.layers;
  project.duration = s.duration;
  state.activePresetParams = s.activePresetParams;
  state.selectedId = s.selectedId;
  const inp = $("duration"); if (inp) inp.value = project.duration;
  if (state.time > project.duration) state.time = project.duration;
  refresh();
}
function doUndo() {
  const s = history.undo();
  if (!s) { toast("これ以上戻せません"); return; }
  restoreSnapshot(s); toast("元に戻しました");
}
function doRedo() {
  const s = history.redo();
  if (!s) { toast("やり直せる操作がありません"); return; }
  restoreSnapshot(s); toast("やり直しました");
}

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const sctx = stage.getContext("2d");

// ---- 初期化 ----
function init() {
  applyStage();
  buildLibrary();
  wireTop();
  wireTransport();
  wireKeyboard();
  wireAutoSelect();
  wireHistory();
  // 初期プリセットを1つ置いておく
  addPreset("rotate-frame-text");
  commitHistory(); // 初期状態を履歴の起点に
  refresh();
  loop();
}

function applyStage() {
  project.width = clampInt($("canvasW").value, 16, 4096, 1280);
  project.height = clampInt($("canvasH").value, 16, 4096, 720);
  project.fps = clampInt($("fps").value, 1, 60, 30);
  project.duration = Math.max(0.5, parseFloat($("duration").value) || 4);
  project.bg = $("bgColor").value;
  stage.width = project.width;
  stage.height = project.height;
  fitStage();
}

function fitStage() {
  // プレビュー領域に収まるよう CSS で縮小表示(内部解像度は維持)
  const wrap = document.querySelector(".preview-wrap");
  const maxW = wrap.clientWidth - 24;
  const maxH = wrap.clientHeight - 24;
  const scale = Math.min(maxW / project.width, maxH / project.height, 1);
  stage.style.width = project.width * scale + "px";
  stage.style.height = project.height * scale + "px";
}

function clampInt(v, min, max, def) {
  let n = parseInt(v, 10);
  if (isNaN(n)) n = def;
  return Math.max(min, Math.min(max, n));
}

// プロジェクト尺を、最も長いレイヤーの終端に自動で合わせる
function fitDuration() {
  if (project.layers.length === 0) return;
  let maxEnd = 0;
  for (const l of project.layers) {
    if (Number.isFinite(l.end) && l.end > maxEnd) maxEnd = l.end;
  }
  if (!Number.isFinite(maxEnd) || maxEnd <= 0) return;
  const d = Math.max(0.5, Math.min(600, Math.round(maxEnd * 100) / 100)); // 上限10分
  if (Math.abs(d - project.duration) < 1e-6) return;
  project.duration = d;
  const inp = $("duration");
  if (inp) inp.value = d;
  if (state.time > d) state.time = d;
}

// ---- 左: ライブラリ ----
function buildLibrary() {
  const filter = $("libFilter");
  filter.innerHTML = "";
  const cats = ["all", ...Object.keys(CATEGORIES)];
  for (const c of cats) {
    const b = document.createElement("button");
    b.textContent = c === "all" ? "すべて" : CATEGORIES[c];
    b.className = state.filter === c ? "active" : "";
    b.onclick = () => { state.filter = c; buildLibrary(); };
    filter.appendChild(b);
  }
  const list = $("libList");
  list.innerHTML = "";
  for (const p of PRESETS) {
    if (state.filter !== "all" && p.category !== state.filter) continue;
    const card = document.createElement("div");
    card.className = "lib-card";
    card.innerHTML = `
      <span class="cat">${CATEGORIES[p.category] || p.category}</span>
      <div class="name">${p.name}</div>
      <div class="desc">${p.desc}</div>`;
    card.onclick = () => addPreset(p.id);
    list.appendChild(card);
  }
}

function addPreset(id) {
  const preset = getPreset(id);
  if (!preset) return;
  const built = preset.build();
  // 既存レイヤーと重ならないよう row(層) をずらして積む
  const baseRow = project.layers.reduce((m, l) => Math.max(m, l.row || 0), -1) + 1;
  for (const l of built.layers) {
    l.row = (l.row || 0) + baseRow;
    project.layers.push(l);
  }
  state.activePresetParams.push(...built.params.map((p) => ({ ...p, presetId: id })));
  state.selectedId = built.layers[0].id;
  fitDuration();
  toast(`「${preset.name}」を追加しました`);
  commitHistory();
  refresh();
}

// ---- 選択レイヤー ----
function selectedLayer() {
  return project.layers.find((l) => l.id === state.selectedId) || null;
}

function presetContextFor(layer) {
  // このレイヤーに関係するパラメータ定義をまとめた擬似プリセットを返す
  const params = state.activePresetParams.filter((p) => p.layer === layer.id);
  return { params };
}

// タイムライン用コールバック(共通)
function timelineCtx() {
  return {
    onSelect: (id) => { state.selectedId = id; refresh(); },
    // 軽い選択: 右パネルだけ作り直し、タイムラインDOMは触らない(ドラッグ対象ノードを壊さない)
    onSelectLight: (id) => { state.selectedId = id; drawInspectorAndStage(); },
    // クリック(ドラッグ無し)後に、選択ハイライトを反映するための全再描画
    onSelectRefresh: () => refresh(),
    onChange: () => { drawStage(); updateBarsLight(); },
    // ドラッグ中(高頻度): canvasだけ再描画。タイムライン/インスペクタは作り直さない。
    onDrag: () => { drawStage(); },
    // ドラッグ確定時: 尺を最長レイヤーに合わせ直してから全再描画+履歴
    onCommit: () => { fitDuration(); commitHistory(); refresh(); },
    onToggleHidden: (id) => {
      const l = project.layers.find((x) => x.id === id);
      if (l) { l.hidden = !l.hidden; commitHistory(); refresh(); }
    },
    onAddPoint: (id, local) => {
      const l = project.layers.find((x) => x.id === id);
      if (!l) return;
      const idx = addMidpoint(l, local);
      if (idx < 0) { toast(`その位置(${Math.round(local * 100)}%)には既に中間点があります`); return; }
      toast("中間点を追加しました");
      commitHistory();
      refresh();
    },
    onDeletePoint: (id, index) => {
      const l = project.layers.find((x) => x.id === id);
      if (!l || l.midpoints.length <= 1) return;
      removeMidpoint(l, index);
      toast("中間点を削除しました");
      commitHistory();
      refresh();
    },
    onSeek: (sec) => {
      state.playing = false;
      updatePlayButton();
      // 右パネルの作り直しはせず、canvas と再生位置表示だけ更新(クリックのラグ解消)
      seekTo(sec);
    },
  };
}

// ---- 全体リフレッシュ ----
function refresh() {
  renderTimeline($("tlBody"), project, state, timelineCtx());
  drawInspectorAndStage();
}

function drawInspectorAndStage() {
  const layer = selectedLayer();
  renderInspector($("inspectorBody"), layer, {
    preset: layer ? presetContextFor(layer) : null,
    project, state,
    // 値編集(スライダー/数値)は高頻度。canvas だけ再描画し、重いタイムライン再構築はしない。
    onChange: () => { drawStage(); },
    // パネルの行数が変わる構造的操作(中間点の増減/エフェクト追加削除並べ替え/アニメ有効無効)。履歴に記録。
    onRebuild: () => { commitHistory(); refresh(); },
    toast: (m) => toast(m),
    onDelete: (id) => deleteLayer(id),
    onDuplicate: (id) => duplicateLayer(id),
    requestImage: (cb) => requestImage(cb),
  });
  drawStage();
}

// レイヤー複製(ステータス/tracksを深くコピー)
function duplicateLayer(id) {
  const src = project.layers.find((l) => l.id === id);
  if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  copy.name = src.name + " (複製)";
  copy.row = project.layers.reduce((m, l) => Math.max(m, l.row || 0), 0) + 1;
  project.layers.push(copy);
  // プリセットパラメータ定義も複製(新IDに付け替え)
  const dupParams = state.activePresetParams
    .filter((p) => p.layer === id)
    .map((p) => ({ ...p, layer: copy.id }));
  state.activePresetParams.push(...dupParams);
  state.selectedId = copy.id;
  toast("レイヤーを複製しました");
  commitHistory();
  refresh();
}

// タイムラインのバー位置だけ軽く更新(尺変更時)
function updateBarsLight() {
  renderTimeline($("tlBody"), project, state, timelineCtx());
}

// ---- 再生/一時停止アイコン ----
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';

function updatePlayButton() {
  const btn = $("btnPlay");
  if (!btn) return;
  btn.innerHTML = state.playing ? ICON_PAUSE : ICON_PLAY;
  btn.title = state.playing ? "一時停止" : "再生";
}

// ---- 描画ループ ----
function drawStage() {
  renderFrame(sctx, project, state.time, resources);
  const ratio = project.duration > 0 ? state.time / project.duration : 0;
  const scr = $("scrubber");
  scr.value = Math.round(ratio * 1000);
  scr.style.setProperty("--fill", (ratio * 100).toFixed(1) + "%");
  $("timeLabel").innerHTML =
    `${state.time.toFixed(2)}<span class="sep">/</span>${project.duration.toFixed(2)}s`;
  updatePlayhead($("tlBody"), project, state.time);
  updateLiveReadout();
}

// 右パネルの「現在位置」ライブ表示を、再描画せず文字だけ更新する
function updateLiveReadout() {
  const live = document.getElementById("mpLive");
  if (!live) return;
  const l = selectedLayer();
  if (!l) return;
  const inRange = state.time >= l.start && state.time <= l.end;
  const dur = Math.max(1e-6, l.end - l.start);
  const local = Math.min(1, Math.max(0, (state.time - l.start) / dur));
  const sec = state.time - l.start;
  live.textContent = inRange
    ? `再生位置 ${state.time.toFixed(2)}s ／ アイテム内 ${sec.toFixed(2)}s（${Math.round(local * 100)}%）`
    : `再生位置 ${state.time.toFixed(2)}s（このアイテムの範囲外）`;
}

let lastTs = 0;
function loop(ts) {
  if (state.playing) {
    if (!lastTs) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    state.time += dt;
    // 最後まで到達したら末尾で停止(ループしない)
    if (state.time >= project.duration) {
      state.time = project.duration;
      state.playing = false;
      updatePlayButton();
    }
    drawStage();
  } else {
    lastTs = 0;
  }
  requestAnimationFrame(loop);
}

// 再生ヘッドを秒で設定(範囲clamp + 再描画)
function seekTo(sec) {
  state.time = Math.min(project.duration, Math.max(0, sec));
  drawStage();
}

// 入力欄にフォーカスがある間はショートカットを無効化する
function typingInField() {
  const a = document.activeElement;
  if (!a) return false;
  const tag = a.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || a.isContentEditable;
}

// 入力系の「確定」で履歴を1件記録する。
// range/number/color/select/textarea は change が確定時(ドラッグ終了/blur/選択)に1回だけ発火 → 1操作=1 Undo。
function wireHistory() {
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (!t || !t.tagName) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
      // ステージ設定(幅/高さ/FPS/尺/背景)やライブラリは別途 commit するので、
      // ここでは右パネル(インスペクタ)内の編集だけを拾う
      if (t.closest && t.closest("#inspectorBody")) commitHistory();
    }
  });
}

// 数値/テキスト入力にフォーカスした瞬間、中身を全選択する(334→0 などを打ちやすく)
function wireAutoSelect() {
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (t && t.tagName === "INPUT" && (t.type === "number" || t.type === "text")) {
      // 直後に select(click で選択が解除されないよう次フレーム)
      setTimeout(() => { try { t.select(); } catch (_) {} }, 0);
    }
  });
}

// ---- キーボードショートカット ----
function wireKeyboard() {
  document.addEventListener("keydown", (e) => {
    const ctrl = e.ctrlKey || e.metaKey;

    // Undo/Redo は入力欄にフォーカスがあっても効かせる(ブラウザ既定の取り消しを上書き)
    if (ctrl && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      if (e.shiftKey) doRedo(); else doUndo();
      return;
    }
    if (ctrl && (e.key === "y" || e.key === "Y")) { // Ctrl+Y もやり直しに
      e.preventDefault(); doRedo(); return;
    }

    // Ctrl + ←/→: 全アイテムの端(始点/終点)のうち最寄りへ再生位置を移動
    if (ctrl && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      state.playing = false; updatePlayButton();
      seekTo(nearestEdge(state.time, e.key === "ArrowRight" ? 1 : -1));
      return;
    }

    if (typingInField()) return;
    const frame = 1 / project.fps;
    switch (e.key) {
      case " ": // スペース: 再生/停止
        e.preventDefault();
        if (!state.playing && state.time >= project.duration - 1e-6) state.time = 0;
        state.playing = !state.playing;
        updatePlayButton();
        break;
      case "ArrowRight": // 1フレーム進む
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(state.time + frame);
        break;
      case "ArrowLeft": // 1フレーム戻る
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(state.time - frame);
        break;
      case "Home":
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(0);
        break;
      case "End":
        e.preventDefault();
        state.playing = false; updatePlayButton();
        seekTo(project.duration);
        break;
      case "Delete":
      case "Backspace": // 選択中アイテムを削除
        if (state.selectedId) {
          e.preventDefault();
          deleteLayer(state.selectedId);
        }
        break;
    }
  });
}

// 全アイテムの端(start/end)+ 0 と尺末 の集合から、dir 方向で現在位置に最も近いものを返す
function nearestEdge(time, dir) {
  const edges = new Set([0, project.duration]);
  for (const l of project.layers) { edges.add(l.start); edges.add(l.end); }
  const sorted = [...edges].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const eps = 1e-4;
  if (dir > 0) {
    for (const v of sorted) if (v > time + eps) return v;
    return project.duration;
  } else {
    for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i] < time - eps) return sorted[i];
    return 0;
  }
}

// レイヤー削除(キーボード/ボタン共通)
function deleteLayer(id) {
  project.layers = project.layers.filter((l) => l.id !== id);
  state.activePresetParams = state.activePresetParams.filter((p) => p.layer !== id);
  if (state.selectedId === id) state.selectedId = project.layers[0]?.id || null;
  fitDuration();
  toast("アイテムを削除しました");
  commitHistory();
  refresh();
}

// ---- トップバー配線 ----
function wireTop() {
  $("btnApplyStage").onclick = () => { applyStage(); refresh(); toast("ステージ設定を適用"); };
  $("btnExportPng").onclick = exportPngSequence;
  $("btnExportGif").onclick = exportGif;
  window.addEventListener("resize", () => { fitStage(); });

  // AI生成の差し込み口(将来対応)
  const key = $("apiKey");
  const gen = $("btnGenerate");
  key.addEventListener("input", () => { gen.disabled = key.value.trim().length < 8; });
  gen.onclick = () =>
    toast("生成APIは未接続です。キーと差し込み口のみ用意しています。");
}

// ---- 再生操作 ----
function wireTransport() {
  $("btnPlay").onclick = () => {
    // 末尾で止まっている状態で再生を押したら先頭から
    if (!state.playing && state.time >= project.duration - 1e-6) state.time = 0;
    state.playing = !state.playing;
    updatePlayButton();
    drawStage();
  };
  $("btnStop").onclick = () => { state.playing = false; state.time = 0; updatePlayButton(); drawStage(); };
  $("scrubber").addEventListener("input", (e) => {
    state.playing = false;
    updatePlayButton();
    state.time = (e.target.value / 1000) * project.duration;
    drawStage();
  });
  updatePlayButton();
}

// ---- 画像読み込み ----
let imageCbCounter = 0;
function requestImage(cb) {
  const input = $("imageInput");
  input.value = "";
  const handler = () => {
    const file = input.files[0];
    input.removeEventListener("change", handler);
    if (!file) return;
    const key = `img_${++imageCbCounter}`;
    const img = new Image();
    img.onload = () => { resources.images[key] = img; cb(key); toast("画像を読み込みました"); };
    img.src = URL.createObjectURL(file);
    resources.images[key] = img;
  };
  input.addEventListener("change", handler);
  input.click();
}

// ---- エクスポート: 連番PNG(ZIP) ----
async function exportPngSequence() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const zip = new ZipBuilder();
  const pad = String(totalFrames).length;

  toast(`連番PNGを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    const blob = await new Promise((res) => stage.toBlob(res, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    const name = `frame_${String(i + 1).padStart(pad, "0")}.png`;
    zip.addFile(name, buf);
    if (i % 5 === 0) toast(`連番PNGを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0)); // UIを固めない
  }
  const out = zip.build();
  downloadBlob(out, `animation_png_${project.width}x${project.height}.zip`);
  toast(`連番PNG(${totalFrames}枚)をダウンロードしました`);
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

// ---- エクスポート: GIF ----
async function exportGif() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const delay = 1000 / project.fps;
  const enc = new GIFEncoder(project.width, project.height);
  enc.setRepeat(0);
  enc.setDelay(delay);
  enc.setQuality(10);
  enc.start();

  toast(`GIFを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    enc.addFrame(sctx);
    if (i % 3 === 0) toast(`GIFを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  const bytes = enc.finish();
  const blob = new Blob([bytes], { type: "image/gif" });
  downloadBlob(blob, `animation_${project.width}x${project.height}.gif`);
  toast("GIFをダウンロードしました");
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
}

// ---- トースト ----
let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

init();
