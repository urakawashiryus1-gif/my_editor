// timeline.js — タイムラインUI。レイヤーをバーで表示、選択/尺調整/移動に対応。
export function renderTimeline(body, project, state, ctx) {
  // ctx: { onSelect(id), onChange(), onToggleHidden(id) }
  body.innerHTML = "";
  const dur = project.duration;

  for (const layer of project.layers) {
    const row = document.createElement("div");
    row.className = "tl-row";

    const label = document.createElement("div");
    label.className = "tl-label";
    const eye = document.createElement("span");
    eye.className = "eye";
    eye.textContent = layer.hidden ? "🙈" : "👁";
    eye.onclick = (e) => { e.stopPropagation(); ctx.onToggleHidden(layer.id); };
    const name = document.createElement("span");
    name.textContent = layer.name;
    label.append(eye, name);
    label.onclick = () => ctx.onSelect(layer.id);

    const track = document.createElement("div");
    track.className = "tl-track";

    const bar = document.createElement("div");
    bar.className = "tl-bar" + (state.selectedId === layer.id ? " selected" : "");
    const left = (layer.start / dur) * 100;
    const width = ((layer.end - layer.start) / dur) * 100;
    bar.style.left = left + "%";
    bar.style.width = width + "%";
    bar.textContent = layer.name;
    bar.onclick = () => ctx.onSelect(layer.id);

    const hL = document.createElement("div"); hL.className = "tl-handle left";
    const hR = document.createElement("div"); hR.className = "tl-handle right";
    bar.append(hL, hR);

    setupDrag(bar, hL, hR, track, layer, project, ctx);

    track.appendChild(bar);
    row.append(label, track);
    body.appendChild(row);
  }

  // プレイヘッド
  const head = document.createElement("div");
  head.className = "tl-playhead";
  head.id = "tlPlayhead";
  body.appendChild(head);
  updatePlayhead(body, project, state.time);
}

export function updatePlayhead(body, project, time) {
  const head = body.querySelector("#tlPlayhead");
  if (!head) return;
  const firstTrack = body.querySelector(".tl-track");
  if (!firstTrack) return;
  const rowRect = firstTrack.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const offsetLeft = rowRect.left - bodyRect.left + body.scrollLeft;
  const px = offsetLeft + (time / project.duration) * rowRect.width;
  head.style.left = px + "px";
}

function setupDrag(bar, hL, hR, track, layer, project, ctx) {
  let mode = null, startX = 0, origStart = 0, origEnd = 0;
  const dur = project.duration;

  const down = (m) => (e) => {
    e.preventDefault(); e.stopPropagation();
    mode = m; startX = e.clientX;
    origStart = layer.start; origEnd = layer.end;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const move = (e) => {
    const rect = track.getBoundingClientRect();
    const deltaSec = ((e.clientX - startX) / rect.width) * dur;
    if (mode === "move") {
      const len = origEnd - origStart;
      let ns = origStart + deltaSec;
      ns = Math.max(0, Math.min(dur - len, ns));
      layer.start = ns; layer.end = ns + len;
    } else if (mode === "left") {
      layer.start = Math.max(0, Math.min(layer.end - 0.1, origStart + deltaSec));
    } else if (mode === "right") {
      layer.end = Math.min(dur, Math.max(layer.start + 0.1, origEnd + deltaSec));
    }
    ctx.onChange();
  };
  const up = () => {
    mode = null;
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
  };
  bar.addEventListener("mousedown", down("move"));
  hL.addEventListener("mousedown", down("left"));
  hR.addEventListener("mousedown", down("right"));
}
