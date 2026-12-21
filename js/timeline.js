// timeline.js — タイムラインUI。
//  - レイヤーを row(層)順に表示、アイテム色でバー描画
//  - バー本体ドラッグ=移動 / 端ドラッグ=尺変更(ロック時は不可)
//  - バー右クリック=その位置にアイテム共通の中間点を追加

export function renderTimeline(body, project, state, ctx) {
  // ctx: { onSelect(id), onChange(), onToggleHidden(id), onAddPoint(id, local) }
  body.innerHTML = "";
  const dur = project.duration;

  const ordered = [...project.layers].sort((a, b) => (a.row || 0) - (b.row || 0));

  for (const layer of ordered) {
    const row = tlEl("div", { class: "tl-row" });

    const label = tlEl("div", { class: "tl-label" });
    const eye = tlEl("span", { class: "eye" });
    eye.textContent = layer.hidden ? "🙈" : "👁";
    eye.title = "表示/非表示";
    eye.onclick = (e) => { e.stopPropagation(); ctx.onToggleHidden(layer.id); };
    const lock = tlEl("span", { class: "eye" });
    lock.textContent = layer.locked ? "🔒" : "🔓";
    lock.title = "ロック";
    lock.onclick = (e) => { e.stopPropagation(); layer.locked = !layer.locked; ctx.onChange(); };
    const dot = tlEl("span", { class: "row-dot" }); dot.style.background = layer.color || "#5570e8";
    const name = document.createElement("span"); name.textContent = `${layer.row ?? 0}: ${layer.name}`;
    label.append(eye, lock, dot, name);
    label.onclick = () => ctx.onSelect(layer.id);

    const track = tlEl("div", { class: "tl-track" });
    const bar = tlEl("div", { class: "tl-bar" + (state.selectedId === layer.id ? " selected" : "") });
    bar.style.left = (layer.start / dur) * 100 + "%";
    bar.style.width = ((layer.end - layer.start) / dur) * 100 + "%";
    bar.style.background = barGradient(layer.color || "#5570e8");
    bar.textContent = layer.name;
    // 選択は mousedown(setupDrag内)で行う。click は再描画でノードが差し替わり取りこぼすため使わない。

    // 中間点マーカー(共通中間点を菱形で表示)
    renderPointMarkers(bar, layer);

    const hL = tlEl("div", { class: "tl-handle left" });
    const hR = tlEl("div", { class: "tl-handle right" });
    bar.append(hL, hR);
    setupDrag(bar, hL, hR, track, layer, project, ctx);

    // 右クリックで中間点を追加(その位置にアイテム共通の中間点を1つ)
    bar.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // 位置計算は再描画の前に行う(onSelectがDOMを作り直すと rect が無効化されるため)
      const rect = track.getBoundingClientRect();
      const px = e.clientX, py = e.clientY;
      const globalSec = rect.width > 0 ? ((px - rect.left) / rect.width) * dur : layer.start;
      const local = tlClamp01((globalSec - layer.start) / Math.max(1e-6, layer.end - layer.start));
      ctx.onSelectLight ? ctx.onSelectLight(layer.id) : ctx.onSelect(layer.id);
      openPointMenu(px, py, layer, local, ctx);
    });

    track.appendChild(bar);
    row.append(label, track);
    body.appendChild(row);
  }

  const head = tlEl("div", { class: "tl-playhead" }); head.id = "tlPlayhead";
  body.appendChild(head);
  updatePlayhead(body, project, state.time);

  // アイテム以外(トラックの空き/body背景)をクリックで、その位置に再生ヘッドを移動
  const seekFromEvent = (e) => {
    // バー・ハンドル・ラベル上は無視(それぞれの操作が優先)
    if (e.target.closest && e.target.closest(".tl-bar, .tl-label, .tl-handle")) return;
    const trackEl = body.querySelector(".tl-track");
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    if (ratio < 0 || ratio > 1) return;
    ctx.onSeek && ctx.onSeek(ratio * project.duration);
  };
  body.addEventListener("mousedown", seekFromEvent);
}

function renderPointMarkers(bar, layer) {
  const mp = layer.midpoints || [];
  if (mp.length < 2) return; // 中間点が実質ある場合のみ表示
  for (const t of mp) {
    const m = tlEl("div", { class: "pt-marker" });
    m.style.left = (t * 100) + "%";
    m.title = `中間点 @ ${Math.round(t * 100)}%`;
    bar.appendChild(m);
  }
}

// 右クリックメニュー(中間点を追加)
function openPointMenu(x, y, layer, local, ctx) {
  closePointMenu();
  const menu = tlEl("div", { class: "ctx-menu" });
  menu.id = "ctxMenu";
  const title = tlEl("div", { class: "ctx-title" });
  title.textContent = "中間点";
  menu.appendChild(title);

  const addHere = tlEl("div", { class: "ctx-item" });
  addHere.textContent = `この位置(${Math.round(local * 100)}%)に中間点を追加`;
  addHere.onclick = () => { ctx.onAddPoint(layer.id, local); closePointMenu(); };
  menu.appendChild(addHere);

  // この位置に近い中間点があれば「削除」を出す
  const mp = layer.midpoints || [];
  let nearIdx = -1, nd = Infinity;
  mp.forEach((t, i) => { const d = Math.abs(t - local); if (d < nd) { nd = d; nearIdx = i; } });
  if (mp.length > 1 && nearIdx >= 0 && nd <= 0.03) {
    const delHere = tlEl("div", { class: "ctx-item ctx-del" });
    delHere.textContent = `この中間点(${Math.round(mp[nearIdx] * 100)}%)を削除`;
    delHere.onclick = () => { ctx.onDeletePoint(layer.id, nearIdx); closePointMenu(); };
    menu.appendChild(delHere);
  }

  menu.appendChild(menuHint("※ 追加後、右パネルで各ステータスの値と補間を編集"));

  document.body.appendChild(menu);
  const vw = window.innerWidth, vh = window.innerHeight;
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, vw - rect.width - 8) + "px";
  menu.style.top = Math.min(y, vh - rect.height - 8) + "px";
  setTimeout(() => document.addEventListener("mousedown", onDocDown, { once: true }), 0);
}
function menuHint(text) { const h = tlEl("div", { class: "ctx-hint" }); h.textContent = text; return h; }
function onDocDown(e) { if (!e.target.closest || !e.target.closest("#ctxMenu")) closePointMenu(); }
function closePointMenu() { const m = document.getElementById("ctxMenu"); if (m) m.remove(); }

export function updatePlayhead(body, project, time) {
  const head = body.querySelector("#tlPlayhead");
  if (!head) return;
  const firstTrack = body.querySelector(".tl-track");
  if (!firstTrack) return;
  const rowRect = firstTrack.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const offsetLeft = rowRect.left - bodyRect.left + body.scrollLeft;
  head.style.left = offsetLeft + (time / project.duration) * rowRect.width + "px";
}

function setupDrag(bar, hL, hR, track, layer, project, ctx) {
  let mode = null, startX = 0, origStart = 0, origEnd = 0, moved = false;

  const down = (m) => (e) => {
    if (layer.locked) return;
    if (e.button !== 0) return; // 左クリックのみ
    e.preventDefault(); e.stopPropagation();
    // 選択は「軽い」方で(タイムラインのDOMを作り直さない=ドラッグ対象ノードを壊さない)
    ctx.onSelectLight ? ctx.onSelectLight(layer.id) : ctx.onSelect(layer.id);
    mode = m; startX = e.clientX; moved = false;
    origStart = layer.start; origEnd = layer.end;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const move = (e) => {
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dur = Math.max(1e-6, project.duration);     // ドラッグ中は常に最新の尺を参照
    const delta = ((e.clientX - startX) / rect.width) * dur;
    if (Math.abs(e.clientX - startX) > 2) moved = true;
    // 上限: 尺の2倍まで(暴走防止)
    const cap = dur * 2;
    if (mode === "move") {
      const len = origEnd - origStart;
      let ns = Math.max(0, Math.min(cap - len, origStart + delta));
      layer.start = ns; layer.end = ns + len;
    } else if (mode === "left") {
      layer.start = Math.max(0, Math.min(layer.end - 0.1, origStart + delta));
    } else if (mode === "right") {
      layer.end = Math.max(layer.start + 0.1, Math.min(cap, origEnd + delta));
    }
    // ドラッグ中はタイムラインを作り直さず、この1本のバーの見た目だけ更新(ノード差し替え回避)
    bar.style.left = (layer.start / dur) * 100 + "%";
    bar.style.width = ((layer.end - layer.start) / dur) * 100 + "%";
    ctx.onDrag ? ctx.onDrag() : ctx.onChange();
  };
  const up = () => {
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
    const didMove = moved && mode;
    mode = null; moved = false;
    // 動かしたら確定(尺再計算+全再描画)。単なるクリックは選択ハイライトだけ更新。
    if (didMove) ctx.onCommit && ctx.onCommit();
    else ctx.onSelectRefresh && ctx.onSelectRefresh();
  };
  bar.addEventListener("mousedown", down("move"));
  hL.addEventListener("mousedown", down("left"));
  hR.addEventListener("mousedown", down("right"));
}

function barGradient(hex) {
  return `linear-gradient(180deg, ${lighten(hex, 18)}, ${hex})`;
}
function lighten(hex, amt) {
  const c = hex.replace("#", "");
  const n = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
  let r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  r = Math.min(255, r + amt); g = Math.min(255, g + amt); b = Math.min(255, b + amt);
  return `rgb(${r},${g},${b})`;
}
function tlClamp01(v) { return Math.min(1, Math.max(0, isNaN(v) ? 0 : v)); }
function tlEl(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs && attrs.class) e.className = attrs.class;
  if (attrs && attrs.id) e.id = attrs.id;
  return e;
}
