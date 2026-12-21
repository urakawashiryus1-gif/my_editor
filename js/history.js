// history.js — Undo/Redo(スナップショット方式)。
// 編集内容(レイヤー/中間点/エフェクト/プリセットパラメータ定義/尺/選択)を丸ごと記録する。
// 再生位置(state.time)は編集内容ではないので記録対象外(YMM4同様 Ctrl+Z の対象外)。

export class History {
  constructor(limit = 60) {
    this.limit = limit;
    this.stack = [];   // スナップショット列
    this.index = -1;   // 現在位置
  }

  // 現在状態を snapshotFn() で取得し、記録する。直前と同一なら無視。
  commit(snapshotFn) {
    const snap = snapshotFn();
    const json = JSON.stringify(snap);
    if (this.index >= 0 && this.stack[this.index] === json) return; // 変化なし
    // 現在位置より先(やり直し分)を捨てる
    this.stack.length = this.index + 1;
    this.stack.push(json);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  canUndo() { return this.index > 0; }
  canRedo() { return this.index < this.stack.length - 1; }

  // 1つ戻す。復元すべきスナップショット(オブジェクト)を返す。戻せなければ null。
  undo() {
    if (!this.canUndo()) return null;
    this.index--;
    return JSON.parse(this.stack[this.index]);
  }

  // 1つ進める。復元オブジェクトを返す。進めなければ null。
  redo() {
    if (!this.canRedo()) return null;
    this.index++;
    return JSON.parse(this.stack[this.index]);
  }

  reset() { this.stack = []; this.index = -1; }
}
