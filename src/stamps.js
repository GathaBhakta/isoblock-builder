export class StampManager {
  constructor() {
    this._counter = 1;
    this.stamps = [this._makeStamp(0, true)];
    this.activeId = this.stamps[0].id;
  }

  _makeStamp(scrollPercent, isBase = false) {
    const id = `S${this._counter++}`;
    return {
      id,
      scrollPercent,
      label: id,
      isBase,
      cells: new Map(),   // "col,row" → { h, color, shape }
      hoverEnabled: false,
      hoverLift: 1,
      clickEnabled: false,
      clickLift: 1,
    };
  }

  get active() {
    return this.stamps.find(s => s.id === this.activeId) ?? this.stamps[0];
  }

  get sorted() {
    return [...this.stamps].sort((a, b) => a.scrollPercent - b.scrollPercent);
  }

  setActive(id) {
    if (this.stamps.some(s => s.id === id)) this.activeId = id;
  }

  add() {
    if (this.stamps.length >= 8) return null;
    const sorted = this.sorted;
    const last = sorted[sorted.length - 1];

    let percent;
    if (last.scrollPercent < 100) {
      percent = 100;
    } else {
      const prev = sorted[sorted.length - 2];
      percent = Math.round((prev.scrollPercent + last.scrollPercent) / 2);
    }

    // Deep-clone last stamp's cells
    const cells = new Map();
    for (const [k, v] of last.cells) cells.set(k, { ...v });

    const stamp = this._makeStamp(percent);
    stamp.cells = cells;
    this.stamps.push(stamp);
    return stamp;
  }

  delete(id) {
    const stamp = this.stamps.find(s => s.id === id);
    if (!stamp || stamp.isBase) return false;
    this.stamps = this.stamps.filter(s => s.id !== id);
    if (this.activeId === id) this.activeId = this.stamps[0].id;
    return true;
  }

  updatePercent(id, rawPercent) {
    const stamp = this.stamps.find(s => s.id === id);
    if (!stamp || stamp.isBase) return;
    const sorted = this.sorted;
    const idx = sorted.findIndex(s => s.id === id);
    const minP = idx > 0 ? sorted[idx - 1].scrollPercent + 1 : 1;
    const maxP = idx < sorted.length - 1 ? sorted[idx + 1].scrollPercent - 1 : 100;
    stamp.scrollPercent = Math.max(minP, Math.min(maxP, Math.round(rawPercent)));
  }

  // Snap logic: find the last stamp whose scrollPercent ≤ percent
  getAtPercent(percent) {
    const sorted = this.sorted;
    let result = sorted[0];
    for (const s of sorted) {
      if (s.scrollPercent <= percent) result = s;
      else break;
    }
    return result;
  }
}
