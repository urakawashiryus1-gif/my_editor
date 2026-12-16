// inspector.js — 右の詳細設定パネル(YMM4風: 全般 + 常設ステータス + 中間点 + 固有設定)。
import { INTERPOLATIONS, INTERP_KEYS, evalPoints } from "./status.js";
import { EASING_NAMES } from "./easing.js";

// 常設ステータスの定義(表示順・ラベル・範囲・単位)
const STATUS_DEFS = [
  { key: "x", label: "X座標", step: 1, unit: "px" },
  { key: "y", label: "Y座標", step: 1, unit: "px" },
  { key: "z", label: "Z座標(奥行)", step: 1, unit: "" },
  { key: "opacity", label: "不透明度", step: 1, min: 0, max: 100, unit: "%" },
  { key: "scale", label: "拡大率", step: 1, min: 0, max: 1000, unit: "%" },
  { key: "aspect", label: "縦横比", step: 1, min: 1, max: 1000, unit: "%" },
  { key: "angle", label: "回転角", step: 1, unit: "°" },
];

export function renderInspector(container, layer, ctx) {
  // ctx: { onChange(), onDelete(id), requestImage(cb), preset, project, state }
  container.innerHTML = "";
  if (!layer) {
    container.innerHTML = '<p class="placeholder">素材を選択すると詳細がここに表示されます。</p>';
    return;
  }

  // ===== 全般 =====
  const gen = section("全般");
  rowText(gen, "名前", layer, "name", ctx);
  // 開始/長さ(秒 + フレーム表示)
  const fps = ctx.project ? ctx.project.fps : 30;
  rowNumber(gen, "開始(秒)", layer, "start", { min: 0, step: 0.1 }, ctx);
  const lenRow = rowWrap(gen, `長さ(秒) / ${Math.round((layer.end - layer.start) * fps)}フレーム`);
  const lenInp = el("input", { type: "number", min: 0.1, step: 0.1, value: +(layer.end - layer.start).toFixed(2) });
  lenInp.oninput = () => { layer.end = layer.start + Math.max(0.1, parseFloat(lenInp.value) || 0.1); ctx.onChange(); };
  lenRow.appendChild(lenInp);
  rowNumber(gen, "レイヤー(層)", layer, "row", { min: 0, max: 99, step: 1 }, ctx);
  rowColor(gen, "アイテムの色", layer, "color", ctx);
  rowSelect(gen, "合成モード", layer, "blend",
    [["normal","通常"],["add","加算"],["screen","スクリーン"],["multiply","乗算"],
     ["overlay","オーバーレイ"],["lighten","比較(明)"],["darken","比較(暗)"]], ctx);
  const flags = rowWrap(gen, "表示制御");
  flags.appendChild(checkbox("非表示", layer, "hidden", ctx));
  flags.appendChild(checkbox("ロック", layer, "locked", ctx));
  flags.appendChild(checkbox("左右反転", layer, "flipH", ctx));
  rowTextarea(gen, "備考", layer, "note", ctx);
  container.appendChild(gen);

  // ===== 描画(常設ステータス + 中間点) =====
  const draw = section("描画 / 常設ステータス");
  const local = currentLocal(layer, ctx);
  for (const def of STATUS_DEFS) {
    renderStatusRow(draw, layer, def, local, ctx);
  }
  // フェード(秒数のみ)
  rowNumber(draw, "フェードイン(秒)", layer, "fadeIn", { min: 0, step: 0.1 }, ctx);
  rowNumber(draw, "フェードアウト(秒)", layer, "fadeOut", { min: 0, step: 0.1 }, ctx);
  container.appendChild(draw);

  // ===== プリセット調整(素材固有パラメータ) =====
  const params = (ctx.preset && ctx.preset.params) || [];
  const mine = params.filter((p) => p.layer === layer.id);
  if (mine.length) {
    const ps = section("この素材の設定");
    for (const p of mine) renderParam(ps, layer, p, ctx);
    container.appendChild(ps);
  }

  // ===== 操作 =====
  const act = el("div", { class: "insp-actions" });
  const del = el("button", { class: "btn btn-del btn-xs" }); del.textContent = "このレイヤーを削除";
  del.onclick = () => ctx.onDelete(layer.id);
  const dup = el("button", { class: "btn btn-xs" }); dup.textContent = "複製";
  dup.onclick = () => ctx.onDuplicate && ctx.onDuplicate(layer.id);
  act.append(dup, del);
  container.appendChild(act);
}

// 現在の再生時刻を、このレイヤー内のローカル進捗(0..1)に変換
function currentLocal(layer, ctx) {
  const t = ctx.state ? ctx.state.time : layer.start;
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (t - layer.start) / dur));
}

// ---- 常設ステータス1項目(現在値 + 中間点一覧) ----
function renderStatusRow(parent, layer, def, local, ctx) {
  if (!layer.status[def.key]) layer.status[def.key] = [{ t: 0, v: 0, interp: "linear" }];
  const points = layer.status[def.key];

  const box = el("div", { class: "status-item" });
  const head = el("div", { class: "status-head" });
  const title = el("span", { class: "status-title" });
  title.textContent = def.label + (def.unit ? `（${def.unit}）` : "");
  const cur = el("input", { type: "number", step: def.step, class: "status-cur" });
  cur.value = round2(evalPoints(points, local));
  // 現在値の編集 = 「現在のローカル位置に最も近い中間点」を書き換える(単一点ならその点)
  cur.oninput = () => {
    const v = parseFloat(cur.value);
    if (isNaN(v)) return;
    const idx = nearestPointIndex(points, local);
    points[idx].v = clampDef(v, def);
    ctx.onChange();
  };
  const addBtn = el("button", { class: "btn btn-xs", title: "現在位置に中間点を追加" });
  addBtn.textContent = "◆+";
  addBtn.onclick = () => {
    const v = evalPoints(points, local);
    points.push({ t: round3(local), v, interp: "linear" });
    points.sort((a, b) => a.t - b.t);
    ctx.onChange();
  };
  head.append(title, cur, addBtn);
  box.appendChild(head);

  // 中間点が2つ以上あるときだけ一覧を出す
  if (points.length > 1) {
    const list = el("div", { class: "point-list" });
    points.forEach((pt, i) => {
      const r = el("div", { class: "point-row" });
      const tIn = el("input", { type: "number", step: 0.01, min: 0, max: 1, value: round3(pt.t), title: "位置(0〜1)" });
      tIn.oninput = () => { pt.t = clamp01(parseFloat(tIn.value)); ctx.onChange(); };
      const vIn = el("input", { type: "number", step: def.step, value: round2(pt.v), title: "値" });
      vIn.oninput = () => { pt.v = clampDef(parseFloat(vIn.value), def); ctx.onChange(); };
      // 補間方法(2点目以降=「この点に至る区間」の補間)
      const sel = el("select", { title: "この点までの補間方法" });
      if (i === 0) {
        sel.disabled = true;
        sel.appendChild(opt("start", "始点"));
      } else {
        for (const k of INTERP_KEYS) {
          const o = opt(k, INTERPOLATIONS[k].label);
          if ((pt.interp || "linear") === k) o.selected = true;
          sel.appendChild(o);
        }
        sel.onchange = () => { pt.interp = sel.value; ctx.onChange(); };
      }
      const del = el("button", { class: "btn btn-xs btn-del", title: "削除" });
      del.textContent = "×";
      del.onclick = () => {
        if (points.length <= 1) return;
        points.splice(i, 1); ctx.onChange();
      };
      r.append(tIn, vIn, sel, del);
      list.appendChild(r);
    });
    box.appendChild(list);
  }
  parent.appendChild(box);
}

function nearestPointIndex(points, local) {
  if (points.length === 1) return 0;
  let best = 0, bd = Infinity;
  points.forEach((p, i) => { const d = Math.abs(p.t - local); if (d < bd) { bd = d; best = i; } });
  return best;
}

// ---- 素材固有パラメータ ----
function renderParam(parent, layer, p, ctx) {
  if (p.type === "track") { renderTrackEditor(parent, layer, p.prop, p.label, ctx); return; }
  if (p.type === "image") {
    const row = rowWrap(parent, p.label);
    const btn = el("button", { class: "btn btn-xs" });
    btn.textContent = layer.props[p.prop] ? "画像を変更" : "画像を選択";
    btn.onclick = () => ctx.requestImage((key) => { layer.props[p.prop] = key; ctx.onChange(); });
    row.appendChild(btn);
    return;
  }
  const target = layer.props;
  if (p.type === "textarea") rowTextarea(parent, p.label, target, p.prop, ctx);
  else if (p.type === "text") rowText(parent, p.label, target, p.prop, ctx);
  else if (p.type === "color") rowColor(parent, p.label, target, p.prop, ctx);
  else if (p.type === "number") rowNumber(parent, p.label, target, p.prop, { min: p.min, max: p.max, step: p.step || 1 }, ctx);
}

function renderTrackEditor(parent, layer, prop, label, ctx) {
  const row = rowWrap(parent, label + "（t=0〜1, 値, イージング）");
  const box = el("div", { class: "track-editor" });
  let track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track) { track = { prop, keys: [] }; (layer.tracks ||= []).push(track); }
  function redraw() {
    box.innerHTML = "";
    track.keys.forEach((k, i) => {
      const kr = el("div", { class: "track-key" });
      const tIn = el("input", { type: "number", step: 0.05, min: 0, max: 1, value: k.t });
      tIn.oninput = () => { k.t = parseFloat(tIn.value); ctx.onChange(); };
      const vIn = el("input", { type: "number", step: 0.05, value: k.v });
      vIn.oninput = () => { k.v = parseFloat(vIn.value); ctx.onChange(); };
      const eSel = el("select");
      EASING_NAMES.forEach((name) => { const o = opt(name, name); if ((k.ease || "linear") === name) o.selected = true; eSel.appendChild(o); });
      eSel.onchange = () => { k.ease = eSel.value; ctx.onChange(); };
      const del = el("button", { class: "btn btn-xs btn-del" }); del.textContent = "×";
      del.onclick = () => { track.keys.splice(i, 1); redraw(); ctx.onChange(); };
      kr.append(tIn, vIn, eSel, del);
      box.appendChild(kr);
    });
    const add = el("button", { class: "btn btn-xs" }); add.textContent = "+ キー追加";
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

// ---- 低レベルDOMヘルパ ----
function el(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === "class") e.className = attrs[k];
    else e.setAttribute(k, attrs[k]);
  }
  if (attrs && "value" in attrs) e.value = attrs.value;
  return e;
}
function opt(v, label) { const o = document.createElement("option"); o.value = v; o.textContent = label; return o; }
function section(title) { const s = el("div", { class: "insp-section" }); const h = document.createElement("h4"); h.textContent = title; s.appendChild(h); return s; }
function rowWrap(parent, label) { const r = el("div", { class: "insp-row" }); const l = document.createElement("label"); l.textContent = label; r.appendChild(l); parent.appendChild(r); return r; }

function rowNumber(parent, label, obj, key, opt, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "number", step: opt.step ?? 1, value: obj[key] });
  if (opt.min != null) i.min = opt.min; if (opt.max != null) i.max = opt.max;
  i.oninput = () => { obj[key] = parseFloat(i.value); ctx.onChange(); };
  r.appendChild(i);
}
function rowText(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "text", value: obj[key] || "" });
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowTextarea(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = document.createElement("textarea"); i.value = obj[key] || "";
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowColor(parent, label, obj, key, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "color", value: normColor(obj[key]) });
  i.oninput = () => { obj[key] = i.value; ctx.onChange(); };
  r.appendChild(i);
}
function rowSelect(parent, label, obj, key, options, ctx) {
  const r = rowWrap(parent, label);
  const s = el("select");
  for (const [v, l] of options) { const o = opt(v, l); if ((obj[key] || options[0][0]) === v) o.selected = true; s.appendChild(o); }
  s.onchange = () => { obj[key] = s.value; ctx.onChange(); };
  r.appendChild(s);
}
function checkbox(label, obj, key, ctx) {
  const w = el("label", { class: "chk" });
  const i = el("input", { type: "checkbox" }); i.checked = !!obj[key];
  i.onchange = () => { obj[key] = i.checked; ctx.onChange(); };
  const span = document.createElement("span"); span.textContent = label;
  w.append(i, span); return w;
}

function normColor(c) {
  if (!c || c[0] !== "#") return "#ffffff";
  if (c.length === 4) return "#" + c.slice(1).split("").map((x) => x + x).join("");
  return c.slice(0, 7);
}
const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;
const clamp01 = (v) => Math.min(1, Math.max(0, isNaN(v) ? 0 : v));
function clampDef(v, def) {
  if (isNaN(v)) return 0;
  if (def.min != null) v = Math.max(def.min, v);
  if (def.max != null) v = Math.min(def.max, v);
  return v;
}
