import { validateCellSize } from './utils.js';

export function initSidebar(app) {
  _setupGrid(app);
  _setupCellSize(app);
  _setupView(app);
  _setupFillMode(app);
  _setupActions(app);
  _setupToolPanel(app);
}

function _setupGrid(app) {
  const colsInput = document.getElementById('grid-cols');
  const rowsInput = document.getElementById('grid-rows');

  function applyGridSize() {
    const cols = parseInt(colsInput.value, 10);
    const rows = parseInt(rowsInput.value, 10);
    if (!Number.isFinite(cols) || !Number.isFinite(rows)) return;
    const c = Math.max(4, Math.min(20, cols));
    const r = Math.max(3, Math.min(14, rows));
    colsInput.value = c;
    rowsInput.value = r;
    if (app.grid.cells.size > 0) {
      if (!confirm(`Resize grid to ${c}×${r}? Cells outside bounds will be removed.`)) {
        colsInput.value = app.grid.cols;
        rowsInput.value = app.grid.rows;
        return;
      }
    }
    app.resizeGrid(c, r);
  }

  colsInput.addEventListener('change', applyGridSize);
  rowsInput.addEventListener('change', applyGridSize);
}

function _setupCellSize(app) {
  const preset  = document.getElementById('cell-size-preset');
  const custom  = document.getElementById('cell-size-custom');
  const errorEl = document.getElementById('cell-size-error');
  let lastValid = app.grid.cellSize;

  function applySize(n) {
    errorEl.textContent = '';
    custom.classList.remove('error');
    lastValid = n;
    custom.value = n;
    preset.value = [16, 24, 32, 40, 48].includes(n) ? String(n) : 'custom';
    app.setCellSize(n);
  }

  preset.addEventListener('change', () => {
    if (preset.value === 'custom') { custom.focus(); return; }
    applySize(parseInt(preset.value, 10));
  });

  custom.addEventListener('blur', () => {
    const n = validateCellSize(custom.value);
    if (n === null) {
      errorEl.textContent = 'Must be a multiple of 8 (8–96)';
      custom.classList.add('error');
      custom.value = lastValid;
    } else {
      applySize(n);
    }
  });

  custom.addEventListener('keydown', e => { if (e.key === 'Enter') custom.blur(); });
}

function _setupView(app) {
  document.getElementById('view-btns').addEventListener('click', e => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    document.querySelectorAll('#view-btns .seg').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.setViewMode(btn.dataset.view);
    document.getElementById('status-mode').textContent = btn.dataset.view.toUpperCase();
  });

  const bgInput = document.getElementById('bg-color');
  const bgHex   = document.getElementById('bg-color-hex');
  bgInput.addEventListener('input', () => {
    bgHex.textContent = bgInput.value;
    app.scene.setBackground(bgInput.value);
  });
}

function _setupFillMode(app) {
  const toggle  = document.getElementById('fill-toggle');
  const options = document.getElementById('fill-options');
  const slider  = document.getElementById('opacity-slider');
  const valEl   = document.getElementById('opacity-val');

  toggle.addEventListener('change', () => {
    options.style.display       = toggle.checked ? 'flex' : 'none';
    options.style.flexDirection = 'column';
    options.style.gap           = '5px';
    app.scene.setFillMode(toggle.checked, parseInt(slider.value, 10));
  });

  slider.addEventListener('input', () => {
    valEl.textContent = slider.value;
    app.scene.setFillMode(toggle.checked, parseInt(slider.value, 10));
  });
}

function _setupActions(app) {
  document.getElementById('clear-all-btn').addEventListener('click', () => {
    if (confirm('Clear all cells?')) app.clearAll();
  });
}

function _setupToolPanel(app) {
  document.getElementById('tool-height-btns').addEventListener('click', e => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    document.querySelectorAll('#tool-height-btns .h-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.setToolProp('h', parseInt(btn.dataset.level, 10));
  });

  const toolColor    = document.getElementById('tool-color');
  const toolColorHex = document.getElementById('tool-color-hex');
  toolColor.addEventListener('input', () => {
    toolColorHex.textContent = toolColor.value;
    app.setToolProp('color', toolColor.value);
    app.pm.trackColor(toolColor.value);
    updateColorHistory(app);
  });

  document.getElementById('tool-shape-toggle').addEventListener('click', e => {
    const btn = e.target.closest('[data-shape]');
    if (!btn) return;
    document.querySelectorAll('#tool-shape-toggle .seg').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.setToolProp('shape', btn.dataset.shape);
  });
}

// ─── CELL EDITOR ─────────────────────────────────────────────────────────────

export function updateCellEditor(app) {
  const selectedKeys = app.scene.selectedKeys;
  const editor       = document.getElementById('cell-editor');
  const toolSection  = document.getElementById('tool-section');

  if (selectedKeys.length === 0) {
    editor.style.display      = 'none';
    toolSection.style.display = '';
    return;
  }

  editor.style.display      = '';
  toolSection.style.display = 'none';

  if (selectedKeys.length === 1) {
    const [col, row] = selectedKeys[0].split(',').map(Number);
    const data = app.grid.get(col, row);
    document.getElementById('cell-coord').textContent = `(${col}, ${row})`;

    if (data) {
      document.querySelectorAll('#height-btns .h-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.level) === data.h);
      });
      document.getElementById('cell-color').value          = data.color;
      document.getElementById('cell-color-hex').textContent = data.color;
      document.querySelectorAll('#shape-toggle .seg').forEach(b => {
        b.classList.toggle('active', b.dataset.shape === data.shape);
      });
    }
  } else {
    document.getElementById('cell-coord').textContent = `${selectedKeys.length} cells`;
  }

  _bindCellEditor(app);
}

let _cellEditorBound = false;
function _bindCellEditor(app) {
  if (_cellEditorBound) return;
  _cellEditorBound = true;

  document.getElementById('height-btns').addEventListener('click', e => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    document.querySelectorAll('#height-btns .h-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.applyToSelected({ h: parseInt(btn.dataset.level, 10) });
  });

  const cellColor    = document.getElementById('cell-color');
  const cellColorHex = document.getElementById('cell-color-hex');
  cellColor.addEventListener('input', () => {
    cellColorHex.textContent = cellColor.value;
    app.applyToSelected({ color: cellColor.value });
    app.pm.trackColor(cellColor.value);
    updateColorHistory(app);
  });

  document.getElementById('shape-toggle').addEventListener('click', e => {
    const btn = e.target.closest('[data-shape]');
    if (!btn) return;
    document.querySelectorAll('#shape-toggle .seg').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.applyToSelected({ shape: btn.dataset.shape });
  });

  document.getElementById('delete-cell-btn').addEventListener('click', () => {
    for (const key of app.scene.selectedKeys) {
      const [col, row] = key.split(',').map(Number);
      app.grid.delete(col, row);
    }
    app.scene.clearSelection();
    app.scene.rebuildCells();
    updateCellEditor(app);
  });
}

// ─── COLOR SECTION (history + palettes) ──────────────────────────────────────

let _colorTab = 'history';

export function initColorSection(app) {
  const pm = app.pm;

  // Tab switching
  document.getElementById('color-mode-btns').addEventListener('click', e => {
    const btn = e.target.closest('[data-ctab]');
    if (!btn) return;
    _colorTab = btn.dataset.ctab;
    document.querySelectorAll('#color-mode-btns .seg').forEach(b =>
      b.classList.toggle('active', b.dataset.ctab === _colorTab));
    document.getElementById('color-history-panel').style.display =
      _colorTab === 'history' ? '' : 'none';
    document.getElementById('color-palette-panel').style.display =
      _colorTab === 'palette' ? '' : 'none';
  });

  // History: click to use
  document.getElementById('color-history-dots').addEventListener('click', e => {
    const dot = e.target.closest('.swatch-dot');
    if (!dot) return;
    _applyColor(app, dot.title);
  });

  // Palette select
  document.getElementById('palette-select').addEventListener('change', e => {
    pm.setActive(e.target.value);
    updatePalettePanel(app);
  });

  // Palette name rename
  const nameInput = document.getElementById('palette-name');
  nameInput.addEventListener('change', () => {
    pm.renamePalette(nameInput.value);
    _syncPaletteSelect(pm);
  });

  // New palette
  document.getElementById('palette-new-btn').addEventListener('click', () => {
    pm.newPalette(`Palette ${pm.palettes.length + 1}`);
    _syncPaletteSelect(pm);
    updatePalettePanel(app);
  });

  // Delete palette
  document.getElementById('palette-del-btn').addEventListener('click', () => {
    if (pm.palettes.length <= 1) return;
    if (confirm(`Delete "${pm.active.name}"?`)) {
      pm.deletePalette();
      _syncPaletteSelect(pm);
      updatePalettePanel(app);
    }
  });

  // Add current tool color to palette
  document.getElementById('palette-add-color').addEventListener('click', () => {
    pm.addColor(app.tool.color);
    updatePalettePanel(app);
  });

  // Palette color dots: click = use, right-click = remove
  document.getElementById('palette-color-dots').addEventListener('click', e => {
    const dot = e.target.closest('.swatch-dot');
    if (!dot) return;
    _applyColor(app, dot.title);
  });
  document.getElementById('palette-color-dots').addEventListener('contextmenu', e => {
    e.preventDefault();
    const dot = e.target.closest('.swatch-dot');
    if (!dot) return;
    pm.removeColor(dot.title);
    updatePalettePanel(app);
  });

  // Initial render
  _syncPaletteSelect(pm);
  updateColorHistory(app);
  updatePalettePanel(app);
}

function _applyColor(app, hex) {
  app.setToolProp('color', hex);
  document.getElementById('tool-color').value          = hex;
  document.getElementById('tool-color-hex').textContent = hex;
  app.pm.trackColor(hex);
  updateColorHistory(app);
}

function _syncPaletteSelect(pm) {
  const sel = document.getElementById('palette-select');
  sel.innerHTML = '';
  pm.palettes.forEach(p => {
    const opt = document.createElement('option');
    opt.value    = p.id;
    opt.textContent = p.name;
    opt.selected = p.id === pm.activeId;
    sel.appendChild(opt);
  });
}

export function updateColorHistory(app) {
  const container = document.getElementById('color-history-dots');
  container.innerHTML = '';
  if (app.pm.history.length === 0) {
    container.innerHTML = '<span class="color-empty-hint">No colors yet</span>';
    return;
  }
  app.pm.history.forEach(hex => {
    const d = document.createElement('div');
    d.className     = 'swatch-dot';
    d.style.background = hex;
    d.title         = hex;
    container.appendChild(d);
  });
}

export function updatePalettePanel(app) {
  const pm = app.pm;
  const p  = pm.active;
  document.getElementById('palette-name').value            = p?.name ?? '';
  document.getElementById('palette-del-btn').disabled      = pm.palettes.length <= 1;

  const container = document.getElementById('palette-color-dots');
  container.innerHTML = '';
  if (!p || p.colors.length === 0) {
    container.innerHTML = '<span class="color-empty-hint">Empty · right-click to remove</span>';
    return;
  }
  p.colors.forEach(hex => {
    const d = document.createElement('div');
    d.className        = 'swatch-dot';
    d.style.background = hex;
    d.title            = hex;
    container.appendChild(d);
  });
}
