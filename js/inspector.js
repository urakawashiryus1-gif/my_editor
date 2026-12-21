// inspector.js — 右の詳細設定パネル(YMM4風: 全般 + 常設ステータス + 共通中間点 + 固有設定)。
// 中間点はアイテム共通(layer.midpoints)。各ステータスは midpoints に沿った値と、
// 区間ごとの補間方法(interps)をステータス別に持つ(= YMM4標準の「い」)。
import { INTERPOLATIONS, INTERP_KEYS, STATUS_KEYS, evalStatusValue,
  ensureStatus, disableStatusAnimation,
  addMidpoint, removeMidpoint } from "./status.js";
import { EFFECTS, EFFECT_TYPES, createEffect, evalEffectParams } from "./effects.js";
import { EASING_NAMES } from "./easing.js";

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
  // ctx: { onChange(), onDelete(id), onDuplicate(id), requestImage(cb), preset, project, state }
  container.innerHTML = "";
  if (!layer) {
    container.innerHTML = '<p class="placeholder">素材を選択すると詳細がここに表示されます。</p>';
    return;
  }
  ensureStatus(layer);

  // ===== 全般 =====
  const gen = section("全般");
  rowText(gen, "名前", layer, "name", ctx);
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

  // ===== 中間点(アイテム共通) =====
  const mpSec = section("中間点");
  renderMidpointBar(mpSec, layer, ctx);
  container.appendChild(mpSec);

  // ===== 描画(常設ステータス) =====
  const draw = section("描画 / 常設ステータス");
  const local = currentLocal(layer, ctx);
  for (const def of STATUS_DEFS) renderStatusRow(draw, layer, def, local, ctx);
  rowNumber(draw, "フェードイン(秒)", layer, "fadeIn", { min: 0, step: 0.1 }, ctx);
  rowNumber(draw, "フェードアウト(秒)", layer, "fadeOut", { min: 0, step: 0.1 }, ctx);
  container.appendChild(draw);

  // ===== この素材の設定(素材固有) =====
  const params = (ctx.preset && ctx.preset.params) || [];
  const mine = params.filter((p) => p.layer === layer.id);
  if (mine.length) {
    const ps = section("この素材の設定");
    for (const p of mine) renderParam(ps, layer, p, ctx);
    container.appendChild(ps);
  }

  // ===== 映像エフェクト(スタック) =====
  const fx = section("映像エフェクト");
  renderEffects(fx, layer, local, ctx);
  container.appendChild(fx);

  // ===== 操作 =====
  const act = el("div", { class: "insp-actions" });
  const dup = el("button", { class: "btn btn-xs" }); dup.textContent = "複製";
  dup.onclick = () => ctx.onDuplicate && ctx.onDuplicate(layer.id);
  const del = el("button", { class: "btn btn-del btn-xs" }); del.textContent = "このレイヤーを削除";
  del.onclick = () => ctx.onDelete(layer.id);
  act.append(dup, del);
  container.appendChild(act);
}

function currentLocal(layer, ctx) {
  const t = ctx.state ? ctx.state.time : layer.start;
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (t - layer.start) / dur));
}

// ---- 中間点の管理(アイテム共通): 現在位置の表示 + 追加/削除 ----
function renderMidpointBar(parent, layer, ctx) {
  const local = currentLocal(layer, ctx);
  const dur = Math.max(1e-6, layer.end - layer.start);

  // 現在位置のライブ表示(再生ヘッドがこのアイテム内のどこか)
  const live = el("div", { class: "mp-live", id: "mpLive" });
  live.textContent = livePosText(layer, ctx);
  parent.appendChild(live);

  const enabledCount = STATUS_KEYS.filter((k) => layer.status[k] && layer.status[k].enabled).length;
  const info = el("div", { class: "mp-info" });
  info.textContent = enabledCount === 0
    ? "中間点を足して各ステータスの「◇」を押すと段階変化します。中間点の追加/削除はここで行います。"
    : `中間点 ${layer.midpoints.length} 個 / アニメ有効 ${enabledCount} 項目`;
  parent.appendChild(info);

  // 中間点チップ一覧(位置% + 削除)
  const bar = el("div", { class: "mp-bar" });
  layer.midpoints.forEach((t, i) => {
    const chip = el("div", { class: "mp-chip" + (Math.abs(t - local) < 0.01 ? " near" : "") });
    chip.textContent = `${Math.round(t * 100)}%`;
    chip.title = `中間点 ${i + 1}（${(t * dur).toFixed(2)}s）`;
    if (layer.midpoints.length > 1) {
      const x = el("span", { class: "mp-chip-x", title: "この中間点を削除" });
      x.textContent = "×";
      x.onclick = (e) => {
        e.stopPropagation();
        removeMidpoint(layer, i);
        ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
      };
      chip.appendChild(x);
    }
    bar.appendChild(chip);
  });
  parent.appendChild(bar);

  // 追加/削除ボタン
  const actions = el("div", { class: "mp-actions" });
  const add = el("button", { class: "btn btn-xs" });
  add.textContent = "＋ 現在位置に中間点を追加";
  add.onclick = () => {
    const l2 = currentLocal(layer, ctx); // クリック時点で取り直し(再生位置移動後も正しい)
    const idx = addMidpoint(layer, l2);
    if (idx < 0) { ctx.toast && ctx.toast(`現在位置(${Math.round(l2 * 100)}%)には既に中間点があります`); return; }
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };
  actions.appendChild(add);

  // 現在位置に最も近い中間点を削除
  const delNear = el("button", { class: "btn btn-xs btn-del" });
  delNear.textContent = "現在位置の中間点を削除";
  delNear.onclick = () => {
    if (layer.midpoints.length <= 1) { ctx.toast && ctx.toast("中間点は1つ以上必要です"); return; }
    const l2 = currentLocal(layer, ctx);
    let best = 0, bd = Infinity;
    layer.midpoints.forEach((t, i) => { const d = Math.abs(t - l2); if (d < bd) { bd = d; best = i; } });
    if (bd > 0.02) { ctx.toast && ctx.toast("現在位置の近くに中間点がありません"); return; }
    removeMidpoint(layer, best);
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };
  actions.appendChild(delNear);
  parent.appendChild(actions);
}

// 現在の再生ヘッド位置を、このアイテム基準で言語化
function livePosText(layer, ctx) {
  const time = ctx.state ? ctx.state.time : 0;
  const inRange = time >= layer.start && time <= layer.end;
  const local = currentLocal(layer, ctx);
  const sec = (time - layer.start);
  if (!inRange) return `再生位置 ${time.toFixed(2)}s（このアイテムの範囲外）`;
  return `再生位置 ${time.toFixed(2)}s ／ アイテム内 ${sec.toFixed(2)}s（${Math.round(local * 100)}%）`;
}

// ---- 映像エフェクト(順序ありスタック) ----
function renderEffects(parent, layer, local, ctx) {
  if (!Array.isArray(layer.effects)) layer.effects = [];

  // 追加UI
  const addRow = el("div", { class: "fx-add" });
  const sel = el("select", { class: "fx-add-sel" });
  sel.appendChild(opt("", "＋ エフェクトを追加…"));
  for (const t of EFFECT_TYPES) {
    const def = EFFECTS[t];
    if (def.textOnly && layer.type !== "text") continue; // テキスト専用はテキストにだけ出す
    sel.appendChild(opt(t, def.label));
  }
  sel.onchange = () => {
    if (!sel.value) return;
    const eff = createEffect(sel.value);
    if (eff) { layer.effects.push(eff); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); }
    sel.value = "";
  };
  addRow.appendChild(sel);
  parent.appendChild(addRow);

  if (layer.effects.length === 0) {
    const hint = el("div", { class: "mp-info" });
    hint.textContent = "エフェクトなし。上から順に適用されます（順番で見え方が変わります）。";
    parent.appendChild(hint);
    return;
  }

  layer.effects.forEach((eff, i) => {
    const def = EFFECTS[eff.type];
    if (!def) return;
    const card = el("div", { class: "fx-card" });

    // ヘッダ: 名前 + 並べ替え + 削除
    const head = el("div", { class: "fx-head" });
    const name = el("span", { class: "fx-name" });
    name.textContent = `${i + 1}. ${def.label}`;
    head.appendChild(name);
    const up = el("button", { class: "btn btn-xs", title: "上へ(先に適用)" }); up.textContent = "↑";
    up.disabled = i === 0;
    up.onclick = () => { swap(layer.effects, i, i - 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    const down = el("button", { class: "btn btn-xs", title: "下へ(後に適用)" }); down.textContent = "↓";
    down.disabled = i === layer.effects.length - 1;
    down.onclick = () => { swap(layer.effects, i, i + 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    const del = el("button", { class: "btn btn-xs btn-del", title: "削除" }); del.textContent = "×";
    del.onclick = () => { layer.effects.splice(i, 1); ctx.onRebuild ? ctx.onRebuild() : ctx.onChange(); };
    head.append(up, down, del);
    card.appendChild(head);

    // 各パラメータ
    for (const pr of def.params) renderEffectParam(card, layer, eff, pr, local, ctx);
    parent.appendChild(card);
  });
}

function renderEffectParam(parent, layer, eff, pr, local, ctx) {
  const row = el("div", { class: "fx-param" });
  const head = el("div", { class: "status-head" });
  const title = el("span", { class: "status-title" });
  title.textContent = pr.label + (pr.unit ? `（${pr.unit}）` : "");
  head.appendChild(title);

  if (pr.type === "color") {
    const inp = el("input", { type: "color", value: normColor(eff.params[pr.key]) });
    inp.oninput = () => { eff.params[pr.key] = inp.value; ctx.onChange(); };
    head.appendChild(inp);
    row.appendChild(head);
    parent.appendChild(row);
    return;
  }

  if (pr.type === "select") {
    const s = el("select");
    for (const [v, l] of (pr.options || [])) { const o = opt(v, l); if ((eff.params[pr.key] ?? (pr.options[0] && pr.options[0][0])) === v) o.selected = true; s.appendChild(o); }
    s.onchange = () => { eff.params[pr.key] = s.value; ctx.onChange(); };
    head.appendChild(s);
    row.appendChild(head);
    parent.appendChild(row);
    return;
  }

  // number / angle: アニメトグル(中間点対応) + 数値+スライダー
  const anim = eff.anim[pr.key];
  const animOn = !!(anim && anim.enabled);
  if (pr.animatable) {
    const cur = el("span", { class: "status-readout" });
    const effVal = evalEffectParams(eff, layer, ctx.state ? ctx.state.time : layer.start)[pr.key];
    cur.textContent = round2(effVal);
    head.appendChild(cur);
    const tg = el("button", { class: "btn btn-xs anim-toggle" + (animOn ? " on" : ""),
      title: animOn ? "アニメ有効(押すと一定値に)" : "このエフェクト値をアニメ有効に" });
    tg.textContent = animOn ? "◆" : "◇";
    tg.onclick = () => {
      if (animOn) { eff.anim[pr.key].enabled = false; }
      else {
        // 中間点に沿った values 配列を用意(現在の固定値で全点を埋める)
        const n = layer.midpoints.length;
        const base = eff.params[pr.key];
        eff.anim[pr.key] = { values: Array(n).fill(base), interps: Array(n).fill("linear"), enabled: true };
        eff.anim[pr.key].interps[0] = null;
        if (n < 2) ctx.toast && ctx.toast("中間点を追加すると段階変化します（上の「中間点」）");
      }
      ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
    };
    head.appendChild(tg);
  }
  row.appendChild(head);

  const defRange = { min: pr.min, max: pr.max, step: pr.step || 1 };
  if (animOn) {
    // 中間点ごとに値+補間
    ensureEffectAnimLength(eff.anim[pr.key], layer.midpoints.length);
    const list = el("div", { class: "kv-list" });
    layer.midpoints.forEach((t, i) => {
      const r = el("div", { class: "kv-point" });
      const top = el("div", { class: "kv-row" });
      const lab = el("span", { class: "kv-t" + (Math.abs(t - local) < 0.02 ? " near" : "") });
      lab.textContent = `${Math.round(t * 100)}%`;
      top.appendChild(lab);
      if (i === 0) { const s = el("span", { class: "kv-start" }); s.textContent = "始点"; top.appendChild(s); }
      else {
        const isel = el("select", { class: "kv-interp" });
        for (const k of INTERP_KEYS) { const o = opt(k, INTERPOLATIONS[k].label); if ((eff.anim[pr.key].interps[i] || "linear") === k) o.selected = true; isel.appendChild(o); }
        isel.onchange = () => { eff.anim[pr.key].interps[i] = isel.value; ctx.onChange(); };
        top.appendChild(isel);
      }
      r.appendChild(top);
      r.appendChild(sliderNumberRow(defRange2(pr), defRange, eff.anim[pr.key].values[i],
        (v) => { eff.anim[pr.key].values[i] = v; ctx.onChange(); }));
      list.appendChild(r);
    });
    row.appendChild(list);
  } else {
    row.appendChild(sliderNumberRow(defRange2(pr), defRange, eff.params[pr.key],
      (v) => { eff.params[pr.key] = v; ctx.onChange(); }));
  }
  parent.appendChild(row);
}

// sliderNumberRow 用に def 形(step/min/max)を作る
function defRange2(pr) { return { step: pr.step || 1, min: pr.min, max: pr.max }; }
// エフェクトanimのvalues/interps長をmidpointsに合わせる
function ensureEffectAnimLength(a, n) {
  while (a.values.length < n) a.values.push(a.values[a.values.length - 1] ?? 0);
  a.values.length = n;
  while (a.interps.length < n) a.interps.push(a.interps.length === 0 ? null : "linear");
  a.interps.length = n;
  a.interps[0] = null;
}
function swap(arr, i, j) { const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

// スライダーの範囲(ステータス別)
function sliderRange(def, project) {
  const w = project ? project.width : 1920, h = project ? project.height : 1080;
  switch (def.key) {
    case "x": return { min: -w, max: w };
    case "y": return { min: -h, max: h };
    case "z": return { min: -1000, max: 1000 };
    case "opacity": return { min: 0, max: 100 };
    case "scale": return { min: 0, max: 400 };
    case "aspect": return { min: 10, max: 400 };
    case "angle": return { min: -360, max: 360 };
    default: return { min: -1000, max: 1000 };
  }
}

// ---- 常設ステータス1項目 ----
// enabled=false: 単一値(数値+スライダー) + 「◆」ボタン(現在位置に中間点を打ってアニメ有効化)。
// enabled=true : 各中間点ごとに [値(数値+スライダー) / 区間の補間] + 「無効化」ボタン。
function renderStatusRow(parent, layer, def, local, ctx) {
  const st = layer.status[def.key];
  const mp = layer.midpoints;
  const range = sliderRange(def, ctx.project);
  const box = el("div", { class: "status-item" });

  const head = el("div", { class: "status-head" });
  const title = el("span", { class: "status-title" });
  title.textContent = def.label + (def.unit ? `（${def.unit}）` : "");
  head.appendChild(title);

  // アニメ有効/無効のトグル(◇=無効, ◆=有効)。中間点は増やさない(追加は「中間点」セクション)。
  const toggle = el("button", {
    class: "btn btn-xs anim-toggle" + (st.enabled ? " on" : ""),
    title: st.enabled ? "アニメ有効(押すと一定値に戻す)" : "このステータスをアニメ有効にする",
  });
  toggle.textContent = st.enabled ? "◆" : "◇";
  toggle.onclick = () => {
    if (st.enabled) {
      disableStatusAnimation(layer, def.key);
    } else {
      st.enabled = true;
      if (layer.midpoints.length < 2) {
        ctx.toast && ctx.toast("中間点が1つだけです。上の「中間点」で点を追加すると段階変化します。");
      }
    }
    ctx.onRebuild ? ctx.onRebuild() : ctx.onChange();
  };

  if (!st.enabled) {
    const cur = el("span", { class: "status-readout" }); cur.textContent = round2(st.values[0]);
    head.appendChild(cur);
    head.appendChild(toggle);
    box.appendChild(head);

    const row = sliderNumberRow(def, range, st.values[0], (v) => {
      st.values[0] = clampDef(v, def);
      // enabled=false のときは全中間点の値を揃える(一定値を保つ)
      for (let i = 0; i < st.values.length; i++) st.values[i] = st.values[0];
      ctx.onChange();
    });
    box.appendChild(row);
  } else {
    const cur = el("span", { class: "status-readout" });
    cur.textContent = round2(evalStatusValue(mp, st, local));
    head.appendChild(cur);
    head.appendChild(toggle);
    box.appendChild(head);

    const list = el("div", { class: "kv-list" });
    mp.forEach((t, i) => {
      const r = el("div", { class: "kv-point" });
      const topline = el("div", { class: "kv-row" });
      const label = el("span", { class: "kv-t" + (Math.abs(t - local) < 0.02 ? " near" : "") });
      label.textContent = `${Math.round(t * 100)}%`;
      topline.appendChild(label);
      if (i === 0) {
        const s = el("span", { class: "kv-start" }); s.textContent = "始点";
        topline.appendChild(s);
      } else {
        const sel = el("select", { class: "kv-interp", title: "ひとつ前の点からの補間方法" });
        for (const k of INTERP_KEYS) {
          const o = opt(k, INTERPOLATIONS[k].label);
          if ((st.interps[i] || "linear") === k) o.selected = true;
          sel.appendChild(o);
        }
        sel.onchange = () => { st.interps[i] = sel.value; ctx.onChange(); };
        topline.appendChild(sel);
      }
      r.appendChild(topline);
      // 値(数値+スライダー)
      r.appendChild(sliderNumberRow(def, range, st.values[i], (v) => { st.values[i] = clampDef(v, def); ctx.onChange(); }));
      list.appendChild(r);
    });
    box.appendChild(list);
  }
  parent.appendChild(box);
}

// 数値入力 + スライダーの行。双方向同期。onInput(value) を呼ぶ。
function sliderNumberRow(def, range, value, onInput) {
  const row = el("div", { class: "slider-row" });
  const num = el("input", { type: "number", step: def.step, value: round2(value), class: "slider-num" });
  if (def.min != null) num.min = def.min; if (def.max != null) num.max = def.max;
  const sld = el("input", { type: "range", min: range.min, max: range.max, step: def.step, value, class: "val-slider" });
  num.oninput = () => { const v = parseFloat(num.value); if (!isNaN(v)) { sld.value = v; onInput(v); } };
  sld.oninput = () => { const v = parseFloat(sld.value); num.value = round2(v); onInput(v); };
  row.append(sld, num);
  return row;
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
  else if (p.type === "select") rowSelect(parent, p.label, target, p.prop, p.options, ctx);
  else if (p.type === "checkbox") { const r = rowWrap(parent, ""); r.appendChild(checkbox(p.label, target, p.prop, ctx)); }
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

// ---- DOMヘルパ ----
function el(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === "class") e.className = attrs[k];
    else if (k === "value") continue;
    else e.setAttribute(k, attrs[k]);
  }
  if (attrs && "value" in attrs) e.value = attrs.value;
  return e;
}
function opt(v, label) { const o = document.createElement("option"); o.value = v; o.textContent = label; return o; }
function section(title) { const s = el("div", { class: "insp-section" }); const h = document.createElement("h4"); h.textContent = title; s.appendChild(h); return s; }
function rowWrap(parent, label) { const r = el("div", { class: "insp-row" }); if (label) { const l = document.createElement("label"); l.textContent = label; r.appendChild(l); } parent.appendChild(r); return r; }
function rowNumber(parent, label, obj, key, o, ctx) {
  const r = rowWrap(parent, label);
  const i = el("input", { type: "number", step: o.step ?? 1, value: obj[key] });
  if (o.min != null) i.min = o.min; if (o.max != null) i.max = o.max;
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
  for (const [v, l] of options) { const o = opt(v, l); if ((obj[key] ?? options[0][0]) === v) o.selected = true; s.appendChild(o); }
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
function clampDef(v, def) {
  if (isNaN(v)) return 0;
  if (def.min != null) v = Math.max(def.min, v);
  if (def.max != null) v = Math.min(def.max, v);
  return v;
}
