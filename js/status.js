// status.js — YMM4風の常設ステータスと中間点システム。
//
// データモデル(新):
//   layer = {
//     id, name, kind,            // kind: "shape"|"image"|"text"|"preset" 等(中身の種別)
//     type,                      // 旧: drawer の種類(rect/text/image/metalPlate/...)
//     start(sec), end(sec),      // タイムライン上の配置と尺
//     row,                       // レイヤー(何層目か) = 重なり順。小さいほど奥。
//     color,                     // タイムラインのバー色(スクリーン上の色ではない)
//     note,                      // 備考
//     locked, hidden,            // ロック / 非表示
//     status: {                  // 常設ステータス。各値は "中間点列"。
//       x:    [{t, v, interp}], // t は 0..1(レイヤー内ローカル時間), v は値, interp は補間方法
//       y:    [...], z: [...],
//       opacity: [...],          // 0..100 (%)
//       scale:   [...],          // 拡大率 % (100=等倍)
//       aspect:  [...],          // 縦横比補正 % (100=無補正。>100 で横伸び)
//       angle:   [...],          // 回転角(度)
//     },
//     fadeIn, fadeOut,           // 秒数(中間点なし)
//     flipH,                     // 左右反転
//     props: { ... },            // 素材固有プロパティ(焦げ/光沢等)
//     tracks: [ ... ],           // 素材固有プロパティのキーフレーム(従来方式)
//     effects: [ ... ],          // 映像エフェクト(第2弾)。今は空配列。
//   }
//
// 補間方法(interp)。区間[a,b]の進捗p(0..1)を整形して返す。
//   線形/加速/減速/加減速/瞬間/バウンド/弾性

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

// 常設ステータスの初期値(中間点1つ=一定値)
export function defaultStatus(x, y) {
  const one = (v) => [{ t: 0, v, interp: "linear" }];
  return {
    x: one(x), y: one(y), z: one(0),
    opacity: one(100), scale: one(100), aspect: one(100), angle: one(0),
  };
}

// 中間点列 points を、レイヤーローカル進捗 local(0..1) で評価
export function evalPoints(points, local) {
  if (!points || points.length === 0) return 0;
  if (points.length === 1) return points[0].v;
  const pts = points; // t昇順である前提(編集時にソート)
  if (local <= pts[0].t) return pts[0].v;
  if (local >= pts[pts.length - 1].t) return pts[pts.length - 1].v;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (local >= a.t && local <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const raw = (local - a.t) / span;
      const fn = (INTERPOLATIONS[b.interp] || INTERPOLATIONS.linear).fn;
      return a.v + (b.v - a.v) * fn(raw);
    }
  }
  return pts[pts.length - 1].v;
}

// レイヤーのローカル進捗(0..1)
export function localProgress(layer, time) {
  const dur = Math.max(1e-6, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
}

// 常設ステータスを time(グローバル秒)で評価してまとめて返す
export function evalStatus(layer, time) {
  const s = layer.status || defaultStatus(0, 0);
  const local = localProgress(layer, time);
  const get = (name, def) => (s[name] ? evalPoints(s[name], local) : def);

  // フェードによる不透明度の追加減衰(秒数指定)
  let fade = 1;
  const inSec = layer.fadeIn || 0;
  const outSec = layer.fadeOut || 0;
  const t = time - layer.start;
  const dur = layer.end - layer.start;
  if (inSec > 0 && t < inSec) fade *= Math.max(0, t / inSec);
  if (outSec > 0 && t > dur - outSec) fade *= Math.max(0, (dur - t) / outSec);

  return {
    x: get("x", 0),
    y: get("y", 0),
    z: get("z", 0),
    opacity: (get("opacity", 100) / 100) * fade,
    scale: get("scale", 100) / 100,
    aspect: get("aspect", 100) / 100,
    angle: (get("angle", 0) * Math.PI) / 180,
    flipH: !!layer.flipH,
  };
}

// 中間点を追加(local 時刻に、その時点の補間値を初期値として挿入)
export function addPoint(points, local, interp = "linear") {
  const v = evalPoints(points, local);
  points.push({ t: Math.min(1, Math.max(0, local)), v, interp });
  points.sort((a, b) => a.t - b.t);
  return points;
}
