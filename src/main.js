import { Grid } from './grid.js';
import { IsoScene } from './scene.js';
import { initSidebar, updateCellEditor } from './sidebar.js';

class App {
  constructor() {
    this.grid = new Grid(10, 7, 32);

    this.tool = {
      h: 0,
      color: '#9A8AB0',
      shape: 'cube',
    };

    const container = document.getElementById('canvas-wrap');
    this.scene = new IsoScene(container, this.grid);

    this.scene.onCellInteract = (col, row, action, isShift, fromMesh) => {
      if (action === 'delete') {
        this.grid.delete(col, row);
        this.scene.clearSelection();
        this.scene.rebuildCells();
        updateCellEditor(this);
        this._setStatus(`Removed (${col}, ${row})`);
        return;
      }

      const existingCell = this.grid.get(col, row);

      if (fromMesh && existingCell) {
        // Clicking an existing cell: select only, don't overwrite
        this.scene.selectCell(col, row, isShift);
        updateCellEditor(this);
        this._setStatus(`(${col}, ${row}) · h${existingCell.h} · ${existingCell.shape} · ${existingCell.color}`);
      } else {
        // Clicking empty ground: place new cell with current tool
        this.grid.set(col, row, {
          h: this.tool.h,
          color: this.tool.color,
          shape: this.tool.shape,
        });
        this.scene.selectCell(col, row, isShift);
        this.scene.rebuildCells();
        updateCellEditor(this);
        const cell = this.grid.get(col, row);
        this._setStatus(`Placed (${col}, ${row}) · h${cell.h} · ${cell.shape}`);
      }
    };

    this.scene.onHover = (hit) => {
      if (!hit) {
        this._setStatus('Click to place · Right-click to remove · Shift+click multi-select');
        return;
      }
      const cell = this.grid.get(hit.col, hit.row);
      if (cell) {
        this._setStatus(`(${hit.col}, ${hit.row}) · h${cell.h} · ${cell.shape} · ${cell.color}`);
      } else {
        this._setStatus(`(${hit.col}, ${hit.row}) · empty`);
      }
    };

    initSidebar(this);
  }

  // ─── TOOL ──────────────────────────────────────────────────────────────────

  setToolProp(key, val) {
    this.tool[key] = val;
  }

  // ─── SELECTED CELL EDITS ────────────────────────────────────────────────────

  applyToSelected(patch) {
    for (const key of this.scene.selectedKeys) {
      const [col, row] = key.split(',').map(Number);
      this.grid.set(col, row, patch);
    }
    this.scene.rebuildCells();
    updateCellEditor(this);
  }

  // ─── GRID OPS ───────────────────────────────────────────────────────────────

  resizeGrid(cols, rows) {
    this.grid.resize(cols, rows);
    this.scene.clearSelection();
    this.scene.rebuildForGridChange();
    updateCellEditor(this);
    this._setStatus(`Grid resized to ${cols}×${rows}`);
  }

  setCellSize(size) {
    this.grid.cellSize = size;
    this.scene.clearSelection();
    this.scene.rebuildForGridChange();
    this._setStatus(`Cell size: ${size}px`);
  }

  clearAll() {
    this.grid.clear();
    this.scene.clearSelection();
    this.scene.rebuildCells();
    updateCellEditor(this);
    this._setStatus('All cells cleared');
  }

  // ─── VIEW ───────────────────────────────────────────────────────────────────

  setViewMode(mode) {
    this.scene.setViewMode(mode);
    // cursor hint
    if (mode === '3d') {
      this._setStatus('Orbit mode · scroll to zoom · drag to rotate');
    } else {
      this._setStatus('Click to place · Right-click to remove · Shift+click multi-select');
    }
  }

  // ─── STATUS ─────────────────────────────────────────────────────────────────

  _setStatus(msg) {
    document.getElementById('status-text').textContent = msg;
  }
}

const app = new App();
window.__isoApp = app; // expose for debugging
