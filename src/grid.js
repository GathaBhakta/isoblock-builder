import { cellKey, parseKey } from './utils.js';

export class Grid {
  constructor(cols = 10, rows = 7, cellSize = 32) {
    this.cols = cols;
    this.rows = rows;
    this.cellSize = cellSize;
    this.cells = new Map(); // "col,row" → { h, color, shape }
  }

  defaultCell() {
    return { h: 0, color: '#9A8AB0', shape: 'cube' };
  }

  set(col, row, patch) {
    if (!this.inBounds(col, row)) return;
    const existing = this.cells.get(cellKey(col, row)) ?? this.defaultCell();
    this.cells.set(cellKey(col, row), { ...existing, ...patch });
  }

  get(col, row) {
    return this.cells.get(cellKey(col, row)) ?? null;
  }

  delete(col, row) {
    this.cells.delete(cellKey(col, row));
  }

  clear() {
    this.cells.clear();
  }

  inBounds(col, row) {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  resize(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    for (const k of this.cells.keys()) {
      const [c, r] = parseKey(k);
      if (c >= cols || r >= rows) this.cells.delete(k);
    }
  }

  *entries() {
    for (const [k, v] of this.cells) {
      const [col, row] = parseKey(k);
      yield { col, row, ...v };
    }
  }

  get width() { return this.cols * this.cellSize; }
  get depth() { return this.rows * this.cellSize; }
  get center() {
    return { x: this.width / 2, z: this.depth / 2 };
  }
}
