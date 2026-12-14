// inspector.js — 右側の詳細設定パネル。選択レイヤーのプロパティ編集を描画する。
import { EASING_NAMES } from "./easing.js";

export function renderInspector(container, layer, ctx) {
  // ctx: { onChange(), onDelete(layerId), requestImage(cb), preset }
  container.innerHTML = "";
  if (!layer) {
    container.innerHTML = '<p class="placeholder">素材を選択すると詳細がここに表示されます。</p>';
    return;
  }

  const sec = document.createElement("div");
  sec.className = "insp-section";
  const h = document.createElement("h4");
  h.textContent = `${layer.name}（${layer.type}）`;
  sec.appendChild(h);

  // 共通: 位置/不透明度/尺
  addNumber(sec, "開始(秒)", layer, "start", { min: 0, step: 0.1, top: true }, ctx);
  addNumber(sec, "終了(秒)", layer, "end", { min: 0.1, step: 0.1, top: true }, ctx);
  if ("x" in layer.props) addNumber(sec, "X位置", layer.props, "x", { step: 1 }, ctx);
  if ("y" in layer.props) addNumber(sec, "Y位置", layer.props, "y", { step: 1 }, ctx);
  if ("opacity" in layer.props)
    addNumber(sec, "不透明度(基本値)", layer.props, "opacity", { min: 0, max: 1, step: 0.05 }, ctx);

  container.appendChild(sec);

  // プリセット定義のパラメータ(あれば優先表示)
  const params = (ctx.preset && ctx.preset.params) || [];
  const mine = params.filter((p) => p.layer === layer.id);
  if (mine.length) {
    const ps = document.createElement("div");
    ps.className = "insp-section";
    const ph = document.createElement("h4");
    ph.textContent = "プリセット調整";
    ps.appendChild(ph);
    for (const p of mine) renderParam(ps, layer, p, ctx);
    container.appendChild(ps);
  }

  // その他の静的プロパティ(色/文字など)
  const other = document.createElement("div");
  other.className = "insp-section";
  const oh = document.createElement("h4");
  oh.textContent = "プロパティ";
  other.appendChild(oh);
  const shown = new Set(["x", "y", "opacity"]);
  mine.forEach((p) => shown.add(p.prop));
  let any = false;
  for (const key of Object.keys(layer.props)) {
    if (shown.has(key)) continue;
    any = true;
    addPropAuto(other, layer, key, ctx);
  }
  if (any) container.appendChild(other);

  // 操作
  const act = document.createElement("div");
  act.className = "insp-actions";
  const del = document.createElement("button");
  del.className = "btn btn-del btn-xs";
  del.textContent = "このレイヤーを削除";
  del.onclick = () => ctx.onDelete(layer.id);
  act.appendChild(del);
  container.appendChild(act);
}

function renderParam(parent, layer, p, ctx) {
  if (p.type === "track") {
    renderTrackEditor(parent, layer, p.prop, p.label, ctx);
    return;
  }
  if (p.type === "image") {
    const row = rowWrap(parent, p.label);
    const btn = document.createElement("button");
    btn.className = "btn btn-xs";
    btn.textContent = layer.props[p.prop] ? "画像を変更" : "画像を選択";
    btn.onclick = () =>
      ctx.requestImage((key) => { layer.props[p.prop] = key; ctx.onChange(); });
    row.appendChild(btn);
    return;
  }
  const target = p.prop in layer.props ? layer.props : layer;
  if (p.type === "textarea") addTextarea(parent, p.label, target, p.prop, ctx);
  else if (p.type === "text") addText(parent, p.label, target, p.prop, ctx);
  else if (p.type === "color") addColor(parent, p.label, target, p.prop, ctx);
  else if (p.type === "number")
    addNumber(parent, p.label, target, p.prop, { min: p.min, max: p.max, step: p.step || 1 }, ctx);
}

function addPropAuto(parent, layer, key, ctx) {
  const v = layer.props[key];
  if (typeof v === "boolean") {
    const row = rowWrap(parent, key);
    const inp = document.createElement("input");
    inp.type = "checkbox"; inp.checked = v;
    inp.onchange = () => { layer.props[key] = inp.checked; ctx.onChange(); };
    row.appendChild(inp);
  } else if (typeof v === "number") {
    addNumber(parent, key, layer.props, key, { step: 1 }, ctx);
  } else if (typeof v === "string" && /^#?[0-9a-fA-F]{3,8}$/.test(v) && (key.toLowerCase().includes("color") )) {
    addColor(parent, key, layer.props, key, ctx);
  } else if (typeof v === "string") {
    if (key === "text") addTextarea(parent, key, layer.props, key, ctx);
    else addText(parent, key, layer.props, key, ctx);
  }
}

// ---- 入力ヘルパ ----
function rowWrap(parent, label) {
  const row = document.createElement("div");
  row.className = "insp-row";
  const l = document.createElement("label");
  l.textContent = label;
  row.appendChild(l);
  parent.appendChild(row);
  return row;
}
function addNumber(parent, label, obj, key, opt, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "number";
  if (opt.min != null) inp.min = opt.min;
  if (opt.max != null) inp.max = opt.max;
  inp.step = opt.step != null ? opt.step : 1;
  inp.value = obj[key];
  inp.oninput = () => { obj[key] = parseFloat(inp.value); ctx.onChange(); };
  row.appendChild(inp);
}
function addText(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "text"; inp.value = obj[key] || "";
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function addTextarea(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("textarea");
  inp.value = obj[key] || "";
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function addColor(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "color"; inp.value = normColor(obj[key]);
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function normColor(c) {
  if (!c) return "#ffffff";
  if (c[0] !== "#") return "#ffffff";
  if (c.length === 4) return "#" + c.slice(1).split("").map((x) => x + x).join("");
  return c.slice(0, 7);
}

// ---- キーフレームトラック編集 ----
function renderTrackEditor(parent, layer, prop, label, ctx) {
  const row = rowWrap(parent, label + "（時間t=0〜1, 値, イージング）");
  const box = document.createElement("div");
  box.className = "track-editor";
  let track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track) { track = { prop, keys: [] }; layer.tracks = layer.tracks || []; layer.tracks.push(track); }

  function redraw() {
    box.innerHTML = "";
    track.keys.forEach((k, i) => {
      const kr = document.createElement("div");
      kr.className = "track-key";
      const tIn = document.createElement("input");
      tIn.type = "number"; tIn.step = 0.05; tIn.min = 0; tIn.max = 1; tIn.value = k.t;
      tIn.title = "時間(0〜1)";
      tIn.oninput = () => { k.t = parseFloat(tIn.value); ctx.onChange(); };
      const vIn = document.createElement("input");
      vIn.type = "number"; vIn.step = 0.05; vIn.value = k.v;
      vIn.title = "値";
      vIn.oninput = () => { k.v = parseFloat(vIn.value); ctx.onChange(); };
      const eSel = document.createElement("select");
      EASING_NAMES.forEach((name) => {
        const o = document.createElement("option");
        o.value = name; o.textContent = name;
        if ((k.ease || "linear") === name) o.selected = true;
        eSel.appendChild(o);
      });
      eSel.onchange = () => { k.ease = eSel.value; ctx.onChange(); };
      const del = document.createElement("button");
      del.className = "btn btn-xs btn-del"; del.textContent = "×";
      del.onclick = () => { track.keys.splice(i, 1); redraw(); ctx.onChange(); };
      kr.append(tIn, vIn, eSel, del);
      box.appendChild(kr);
    });
    const add = document.createElement("button");
    add.className = "btn btn-xs"; add.textContent = "+ キー追加";
    add.onclick = () => {
      const last = track.keys[track.keys.length - 1];
      track.keys.push({ t: last ? Math.min(1, last.t + 0.2) : 0, v: last ? last.v : 0, ease: "linear" });
      redraw(); ctx.onChange();
    };
    box.appendChild(add);
  }
  redraw();
  row.appendChild(box);
}
