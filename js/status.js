// status.js — YMM4風の常設ステータスと「アイテム共通の中間点」システム。
//
// 設計(YMM4準拠):
//   - 中間点はアイテムに対して1セット(midpoints)。先頭=0, 末尾=1 を含む昇順の時刻列。
//   - 各常設ステータスは midpoints と同じ長さの values を持ち、各点での値を保持。
//   - 補間方法(interp)はステータスごとに区間ごとに持つ(=YMM4標準の「い」)。
//     interps[i] は「点 i-1 → 点 i」の区間の補間方法(i>=1)。interps[0] は未使用。
//
//   layer = {
//     ...
//     midpoints: [0, 0.4, 1],              // アイテム共通。常に [0,...,1]。
//     status: {
//       x:     { values:[v0,v1,v2], interps:[null,"accel","instant"] },
//       y:     { values:[...],      interps:[...] },
//       z, opacity, scale, aspect, angle: 同様
//     },
//     fadeIn, fadeOut, flipH, blend,
//   }

export const INTERPOLATIONS = {
  linear:   { label: "直線移動",   fn: (p) => p },
  accel:    { label: "加速移動",   fn: (p) => p * p },
  decel:    { label: "減速移動",   fn: (p) => p * (2 - p) },
  accelDecel:{label: "加減速移動", fn: (p) => (p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p) },
  instant:  { label: "瞬間移動",   fn: (p) => (p >= 1 ? 1 : 0) },
  bounce:   { label: "バウンド",   fn: (p) => bounceOut(p) },
  elastic:  { label: "弾性",       fn: (p) => elasticOut(p) },
};
export const INTERP_KEYS = Object.keys(INTERPOLATIONS);

function bounceOut(t) {
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}
function elasticOut(t) {
  const c4 = (2 * Math.PI) / 3;
  if (t === 0) return 0;
  if (t === 1) return 1;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}

export const STATUS_KEYS = ["x", "y", "z", "opacity", "scale", "aspect", "angle"];

// 1ステータス分の初期化(値一定、アニメ無効)
// enabled=false のとき、そのステータスは常に values[0] の一定値(中間点を無視)。
// enabled=true で初めて midpoints に沿った段階変化が有効になる(=その行だけ中間点表示)。
function oneStatus(v) { return { values: [v], interps: [null], enabled: false }; }

const STATUS_BASE = { x: 0, y: 0, z: 0, opacity: 100, scale: 100, aspect: 100, angle: 0 };

// 常設ステータスの初期値。midpoints は呼び出し側で [0] を持つ。
export function defaultStatus(x, y) {
  return {
    x: oneStatus(x), y: oneStatus(y), z: oneStatus(0),
    opacity: oneStatus(100), scale: oneStatus(100),
    aspect: oneStatus(100), angle: oneStatus(0),
  };
}

// レイヤーに midpoints/status が無い/壊れている場合に補う(旧データ互換も兼ねる)
export function ensureStatus(layer) {
  if (!layer.midpoints || !Array.isArray(layer.midpoints) || layer.midpoints.length === 0) {
    layer.midpoints = [0];
  }
  if (!layer.status) layer.status = defaultStatus(0, 0);
  const n = layer.midpoints.length;
  for (const key of STATUS_KEYS) {
    let st = layer.status[key];
    if (!st || !Array.isArray(st.values)) st = layer.status[key] = oneStatus(STATUS_BASE[key]);
    if (typeof st.enabled !== "boolean") {
      // 旧データ: 複数値を持っていればアニメ有効とみなす
      st.enabled = Array.isArray(st.values) && st.values.length > 1;
    }
    // values を midpoints 長に合わせる(不足は直近値で埋め、超過は切り詰め)
    while (st.values.length < n) st.values.push(st.values[st.values.length - 1] ?? STATUS_BASE[key]);
    st.values.length = n;
    if (!Array.isArray(st.interps)) st.interps = [];
    while (st.interps.length < n) st.interps.push(st.interps.length === 0 ? null : "linear");
    st.interps.length = n;
    st.interps[0] = null;
  }
  return layer;
}

// midpoints と1ステータス(values/interps)から、ローカル進捗 local の値を評価
export function evalStatusValue(midpoints, st, local) {
  const vals = st.values;
  // アニメ無効 or 中間点1つ → 常に単一値
  if (!st.enabled || !midpoints || midpoints.length <= 1) return vals[0];
  const mp = midpoints;
  if (local <= mp[0]) return vals[0];
  if (local >= mp[mp.length - 1]) return vals[vals.length - 1];
  for (let i = 0; i < mp.length - 1; i++) {
    const a = mp[i], b = mp[i + 1];
    if (local >= a && local <= b) {
      const span = Math.max(1e-6, b - a);
      const raw = (local - a) / span;
      const interp = st.interps[i + 1] || "linear"; // 区間 i→i+1 の補間
      const fn = (INTERPOLATIONS[interp] || INTERPOLATIONS.linear).fn;
      return vals[i] + (vals[i + 1] - vals[i]) * fn(raw);
    }
  }
  return vals[vals.length - 1];
}

// あるステータスのアニメを有効化し、現在位置 local に中間点を確保する。
// (イ方式: 中間点はアイテム共通。既存の点があればそれを使い、無ければ全ステータスに追加。)
// 戻り値: 有効化した時点で中間点が2つ以上になったら true。
export function enableStatusAnimation(layer, key, local) {
  ensureStatus(layer);
  const st = layer.status[key];
  st.enabled = true;
  // 現在位置に中間点が無ければ共通中間点として追加
  const exists = layer.midpoints.some((m) => Math.abs(m - local) < 1e-4);
  if (!exists) addMidpoint(layer, local);
  // それでも中間点が1つ(例: local が端)なら、反対端にもう1点用意して段階変化できるようにする
  if (layer.midpoints.length === 1) {
    addMidpoint(layer, local < 0.5 ? 1 : 0);
  }
  return layer.midpoints.length >= 2;
}

// ステータスのアニメを無効化(単一値に戻す)。値は先頭中間点の値を採用。
export function disableStatusAnimation(layer, key) {
  ensureStatus(layer);
  layer.status[key].enabled = false;
}

// レイヤーのローカル進捗(0..1)
export function localProgress(layer, time) {
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
}

// 常設ステータスを time(グローバル秒)で評価してまとめて返す
export function evalStatus(layer, time) {
  ensureStatus(layer);
  const mp = layer.midpoints;
  const local = localProgress(layer, time);
  const get = (name) => evalStatusValue(mp, layer.status[name], local);

  // フェード(秒数指定)
  let fade = 1;
  const inSec = layer.fadeIn || 0, outSec = layer.fadeOut || 0;
  const t = time - layer.start, dur = layer.end - layer.start;
  if (inSec > 0 && t < inSec) fade *= Math.max(0, t / inSec);
  if (outSec > 0 && t > dur - outSec) fade *= Math.max(0, (dur - t) / outSec);

  return {
    x: get("x"), y: get("y"), z: get("z"),
    opacity: (get("opacity") / 100) * fade,
    scale: get("scale") / 100,
    aspect: get("aspect") / 100,
    angle: (get("angle") * Math.PI) / 180,
    flipH: !!layer.flipH,
  };
}

// 中間点を local(0..1) に1つ追加。全ステータスの values/interps にも一斉に点を挿入する。
// 挿入点の値は、その時点の補間値(現在の見た目)を初期値にする。
export function addMidpoint(layer, local) {
  ensureStatus(layer);
  local = Math.min(1, Math.max(0, local));
  const mp = layer.midpoints;
  // 既存の点に非常に近ければ追加しない
  if (mp.some((m) => Math.abs(m - local) < 1e-4)) return -1;

  // 挿入位置(ソート済みを保つ)
  let idx = mp.findIndex((m) => m > local);
  if (idx === -1) idx = mp.length;

  // 各ステータスの現在値(挿入前の補間値)を先に計算
  const insertValues = {};
  for (const key of STATUS_KEYS) {
    insertValues[key] = evalStatusValue(mp, layer.status[key], local);
  }

  mp.splice(idx, 0, local);
  for (const key of STATUS_KEYS) {
    const st = layer.status[key];
    st.values.splice(idx, 0, insertValues[key]);
    // 新しい区間の補間方法: 右隣(あれば)の補間を引き継ぐ、無ければ linear
    const inheritedInterp = st.interps[idx] || "linear";
    st.interps.splice(idx, 0, idx === 0 ? null : inheritedInterp);
    // 先頭が入れ替わった場合、interps[0] は null に、元先頭区間は linear 相当に整える
    if (idx === 0) st.interps[1] = st.interps[1] || "linear";
  }
  return idx;
}

// 中間点 index を削除(先頭/末尾も含め削除可だが、最低1点は残す)
export function removeMidpoint(layer, index) {
  ensureStatus(layer);
  if (layer.midpoints.length <= 1) return;
  layer.midpoints.splice(index, 1);
  for (const key of STATUS_KEYS) {
    layer.status[key].values.splice(index, 1);
    layer.status[key].interps.splice(index, 1);
  }
  // interps[0] は常に null
  for (const key of STATUS_KEYS) if (layer.status[key].interps.length) layer.status[key].interps[0] = null;
}

// 中間点の時刻を移動(先頭0/末尾1は固定しない=自由移動。ソートは呼び出し側で保証)
export function moveMidpoint(layer, index, newLocal) {
  const mp = layer.midpoints;
  const lo = index > 0 ? mp[index - 1] + 1e-3 : 0;
  const hi = index < mp.length - 1 ? mp[index + 1] - 1e-3 : 1;
  mp[index] = Math.min(hi, Math.max(lo, newLocal));
}
