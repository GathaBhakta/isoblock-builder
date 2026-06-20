import { Grid } from './grid.js';
import { IsoScene } from './scene.js';
import { StampManager } from './stamps.js';
import { Timeline } from './timeline.js';
import { PaletteManager } from './palette.js';
import {
  initSidebar, updateCellEditor,
  initColorSection, updateColorHistory,
} from './sidebar.js';
import { initScrollSidebar, updateScrollStampPanel, updateScrollCellEditor } from './scrollTab.js';

class App {
  constructor() {
    this.grid      = new Grid(10, 7, 32);
    this.tool      = { h: 0, color: '#9A8AB0', shape: 'cube' };
    this.activeTab = 'editor';
    this.pm        = new PaletteManager();

    // Phase 2 state
    this.sm           = new StampManager();
    this.scrubPct     = 0;
    this.renderStamp  = this.sm.getAtPercent(0);  // stamp currently previewed
    this._clickedKeys = new Set();                 // click-lift session state

    const container = document.getElementById('canvas-wrap');
    this.scene = new IsoScene(container, this.grid);

    // Shared cell interact handler (routes by tab)
    this.scene.onCellInteract = (col, row, action, isShift, fromMesh) => {
      if (this.activeTab === 'editor') {
        this._editorInteract(col, row, action, isShift, fromMesh);
      } else {
        this._scrollInteract(col, row, action, isShift, fromMesh);
      }
    };

    this.scene.onHover = hit => this._onHover(hit);
    this.scene.onMiniViewClick = mode => this.setViewMode(mode);

    // Init timeline (hidden until scroll tab)
    const strip = document.getElementById('timeline-strip');
    this.timeline = new Timeline(strip, this.sm, {
      onSelect: id => this._onStampSelect(id),
      onScrub:  pct => this._onScrub(pct),
    });

    // Init sidebars
    initSidebar(this);
    initColorSection(this);
    initScrollSidebar(this);

    // Tab switching
    document.getElementById('tab-bar').addEventListener('click', e => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      this.switchTab(btn.dataset.tab);
    });

    // Shared view buttons in scroll sidebar
    document.getElementById('view-btns-scroll').addEventListener('click', e => {
      const btn = e.target.closest('[data-view]');
      if (!btn) return;
      document.querySelectorAll('#view-btns-scroll .seg').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this.setViewMode(btn.dataset.view);
    });
  }

  // ─── TAB SWITCHING ───────────────────────────────────────────────────────────

  switchTab(tab) {
    if (tab === this.activeTab) return;
    this.activeTab = tab;

    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.getElementById('sb-editor').style.display  = tab === 'editor' ? '' : 'none';
    document.getElementById('sb-scroll').style.display  = tab === 'scroll' ? '' : 'none';
    document.getElementById('timeline-strip').style.display = tab === 'scroll' ? '' : 'none';

    this.scene.clearSelection();

    if (tab === 'scroll') {
      // Render from active stamp initially (scrubber at 0)
      this.loadActiveStamp();
      updateScrollStampPanel(this);
      updateScrollCellEditor(this);
    } else {
      // Return to editor grid
      this.scene.hoverLiftConfig = null;
      this.scene.clickLiftConfig = null;
      this.scene.clearClickLifts();
      this.scene.rebuildCells();
      updateCellEditor(this);
    }
  }

  // ─── EDITOR TAB INTERACTIONS ─────────────────────────────────────────────────

  _editorInteract(col, row, action, isShift, fromMesh) {
    if (action === 'delete') {
      this.grid.delete(col, row);
      this.scene.clearSelection();
      this.scene.rebuildCells();
      updateCellEditor(this);
      this._setStatus(`Removed (${col}, ${row})`);
      return;
    }
    const existing = this.grid.get(col, row);
    if (fromMesh && existing) {
      this.scene.selectCell(col, row, isShift);
      updateCellEditor(this);
      this._setStatus(`(${col}, ${row}) · h${existing.h} · ${existing.shape}`);
    } else {
      this.grid.set(col, row, { h: this.tool.h, color: this.tool.color, shape: this.tool.shape });
      this.pm.trackColor(this.tool.color);
      updateColorHistory(this);
      this.scene.selectCell(col, row, isShift);
      this.scene.rebuildCells();
      updateCellEditor(this);
      this._setStatus(`Placed (${col}, ${row})`);
    }
  }

  // ─── SCROLL TAB INTERACTIONS ──────────────────────────────────────────────────

  _scrollInteract(col, row, action, isShift, fromMesh) {
    const stamp = this.sm.active;
    const key   = `${col},${row}`;

    // In preview (scrubber not at active stamp): click toggles click-lift
    if (this.renderStamp?.id !== stamp.id) {
      const rs = this.renderStamp;
      if (rs?.clickEnabled && action !== 'delete') {
        this.scene.toggleClickLift(col, row);
        this._setStatus(`Click lift toggled (${col}, ${row})`);
      }
      return;
    }

    if (action === 'delete') {
      stamp.cells.delete(key);
      this.scene.clearSelection();
      this.scene.renderFromMap(stamp.cells);
      updateScrollCellEditor(this);
      this._setStatus(`Removed (${col}, ${row}) from ${stamp.label}`);
      return;
    }

    const existing = stamp.cells.get(key);
    if (fromMesh && existing) {
      this.scene.selectCell(col, row, isShift);
      updateScrollCellEditor(this);
      this._setStatus(`(${col}, ${row}) · h${existing.h} · ${existing.shape}`);
    } else {
      stamp.cells.set(key, { h: this.tool.h, color: this.tool.color, shape: this.tool.shape });
      this.scene.selectCell(col, row, isShift);
      this.scene.renderFromMap(stamp.cells);
      updateScrollCellEditor(this);
      this._setStatus(`Placed (${col}, ${row}) in ${stamp.label}`);
    }
  }

  // ─── HOVER ───────────────────────────────────────────────────────────────────

  _onHover(hit) {
    if (!hit) {
      if (this.activeTab === 'editor') {
        this._setStatus('Click to place · Right-click to remove · Shift+click multi-select');
      } else {
        this._setStatus(`Viewing ${this.renderStamp?.label ?? 'S1'} at ${this.scrubPct}%`);
      }
      return;
    }

    if (this.activeTab === 'scroll') {
      const data = this.renderStamp?.cells.get(`${hit.col},${hit.row}`);
      this._setStatus(data
        ? `(${hit.col}, ${hit.row}) · h${data.h} · ${data.shape} · ${this.renderStamp.label}`
        : `(${hit.col}, ${hit.row}) · empty`);
    } else {
      const cell = this.grid.get(hit.col, hit.row);
      this._setStatus(cell
        ? `(${hit.col}, ${hit.row}) · h${cell.h} · ${cell.shape}`
        : `(${hit.col}, ${hit.row}) · empty`);
    }
  }

  // ─── STAMP / SCRUBBER ─────────────────────────────────────────────────────────

  _onStampSelect(id) {
    this.sm.setActive(id);
    this.loadActiveStamp();
    updateScrollStampPanel(this);
    updateScrollCellEditor(this);
    this.timeline.render();
  }

  _onScrub(pct) {
    this.scrubPct    = pct;
    this.renderStamp = this.sm.getAtPercent(pct);

    // Snap render — no tween
    this.scene.renderFromMap(this.renderStamp.cells);
    this.scene.clearClickLifts();
    this._clickedKeys.clear();

    // Push hover/click config for this render stamp
    this.syncHoverLiftConfig();
    this.syncClickLiftConfig();

    this._setStatus(`${this.renderStamp.label} @ ${pct}%`);
  }

  loadActiveStamp() {
    const stamp = this.sm.active;
    this.renderStamp = stamp;
    this.scrubPct    = stamp.scrollPercent;
    this.timeline.scrubPct = stamp.scrollPercent;
    this.timeline.render();
    this.scene.renderFromMap(stamp.cells);
    this.scene.clearClickLifts();
    this._clickedKeys.clear();
    this.syncHoverLiftConfig();
    this.syncClickLiftConfig();
  }

  syncHoverLiftConfig() {
    const stamp = this.renderStamp;
    if (stamp?.hoverEnabled) {
      this.scene.hoverLiftConfig = { lift: stamp.hoverLift, cells: stamp.cells };
    } else {
      this.scene.hoverLiftConfig = null;
    }
  }

  syncClickLiftConfig() {
    const stamp = this.renderStamp;
    if (stamp?.clickEnabled) {
      this.scene.clickLiftConfig = { lift: stamp.clickLift, cells: stamp.cells };
    } else {
      this.scene.clickLiftConfig = null;
    }
  }

  // ─── TOOL ─────────────────────────────────────────────────────────────────────

  setToolProp(key, val) {
    this.tool[key] = val;
  }

  // ─── CELL EDIT (editor tab) ──────────────────────────────────────────────────

  applyToSelected(patch) {
    for (const key of this.scene.selectedKeys) {
      const [col, row] = key.split(',').map(Number);
      this.grid.set(col, row, patch);
    }
    this.scene.rebuildCells();
    updateCellEditor(this);
  }

  // ─── CELL EDIT (scroll tab) ──────────────────────────────────────────────────

  applyToActiveStamp(patch) {
    const stamp = this.sm.active;
    for (const key of this.scene.selectedKeys) {
      const existing = stamp.cells.get(key) ?? { h: 0, color: '#9A8AB0', shape: 'cube' };
      stamp.cells.set(key, { ...existing, ...patch });
    }
    this.scene.renderFromMap(stamp.cells);
    updateScrollCellEditor(this);
  }

  // ─── GRID OPS ─────────────────────────────────────────────────────────────────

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

  // ─── VIEW ─────────────────────────────────────────────────────────────────────

  setViewMode(mode) {
    this.scene.setViewMode(mode);
    // Sync both view button groups
    document.querySelectorAll('#view-btns .seg, #view-btns-scroll .seg').forEach(b => {
      b.classList.toggle('active', b.dataset.view === mode);
    });
    document.getElementById('status-mode').textContent = mode.toUpperCase();
    if (mode === '3d') {
      this._setStatus('Orbit mode · drag to rotate · scroll to zoom');
    }
  }

  // ─── STATUS ───────────────────────────────────────────────────────────────────

  _setStatus(msg) {
    document.getElementById('status-text').textContent = msg;
  }
}

const app = new App();
window.__isoApp = app;
