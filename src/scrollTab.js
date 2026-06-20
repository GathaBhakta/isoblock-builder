// Scroll States tab: sidebar wiring + cell editor scoped to active stamp

export function initScrollSidebar(app) {
  _bindStampPanel(app);
  _bindInteractionConfig(app);
  _bindScrollCellEditor(app);
}

// ─── STAMP PANEL ─────────────────────────────────────────────────────────────

function _bindStampPanel(app) {
  const labelInput   = document.getElementById('stamp-label');
  const percentInput = document.getElementById('stamp-percent');
  const deleteBtn    = document.getElementById('stamp-delete-btn');

  labelInput.addEventListener('change', () => {
    const stamp = app.sm.active;
    stamp.label = labelInput.value.trim() || stamp.id;
    labelInput.value = stamp.label;
    app.timeline.render();
  });

  percentInput.addEventListener('change', () => {
    const pct = parseInt(percentInput.value, 10);
    if (!Number.isFinite(pct)) return;
    app.sm.updatePercent(app.sm.activeId, pct);
    percentInput.value = app.sm.active.scrollPercent;
    app.timeline.render();
  });

  deleteBtn.addEventListener('click', () => {
    if (app.sm.active.isBase) return;
    if (confirm(`Delete ${app.sm.active.label}?`)) {
      app.sm.delete(app.sm.activeId);
      app.timeline.render();
      app.loadActiveStamp();
    }
  });
}

// ─── INTERACTION CONFIG ───────────────────────────────────────────────────────

function _bindInteractionConfig(app) {
  // Hover
  document.getElementById('hover-enabled').addEventListener('change', e => {
    app.sm.active.hoverEnabled = e.target.checked;
    app.syncHoverLiftConfig();
  });

  document.getElementById('hover-lift-row').addEventListener('click', e => {
    const btn = e.target.closest('[data-dir]');
    if (!btn) return;
    const stamp = app.sm.active;
    stamp.hoverLift = Math.max(0, Math.min(3, stamp.hoverLift + parseInt(btn.dataset.dir)));
    document.getElementById('hover-lift-val').textContent = stamp.hoverLift;
    app.syncHoverLiftConfig();
  });

  // Click
  document.getElementById('click-enabled').addEventListener('change', e => {
    app.sm.active.clickEnabled = e.target.checked;
    app.syncClickLiftConfig();
  });

  document.getElementById('click-lift-row').addEventListener('click', e => {
    const btn = e.target.closest('[data-dir]');
    if (!btn) return;
    const stamp = app.sm.active;
    stamp.clickLift = Math.max(0, Math.min(3, stamp.clickLift + parseInt(btn.dataset.dir)));
    document.getElementById('click-lift-val').textContent = stamp.clickLift;
    app.syncClickLiftConfig();
  });
}

// ─── SCROLL CELL EDITOR ───────────────────────────────────────────────────────

let _bound = false;
function _bindScrollCellEditor(app) {
  if (_bound) return;
  _bound = true;

  document.getElementById('s2-height-btns').addEventListener('click', e => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    document.querySelectorAll('#s2-height-btns .h-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.applyToActiveStamp({ h: parseInt(btn.dataset.level, 10) });
  });

  const colorInput = document.getElementById('s2-cell-color');
  const colorHex   = document.getElementById('s2-cell-color-hex');
  colorInput.addEventListener('input', () => {
    colorHex.textContent = colorInput.value;
    app.applyToActiveStamp({ color: colorInput.value });
  });

  document.getElementById('s2-shape-toggle').addEventListener('click', e => {
    const btn = e.target.closest('[data-shape]');
    if (!btn) return;
    document.querySelectorAll('#s2-shape-toggle .seg').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.applyToActiveStamp({ shape: btn.dataset.shape });
  });

  document.getElementById('s2-delete-cell-btn').addEventListener('click', () => {
    for (const key of app.scene.selectedKeys) {
      app.sm.active.cells.delete(key);
    }
    app.scene.clearSelection();
    app.scene.renderFromMap(app.sm.active.cells);
    updateScrollCellEditor(app);
  });
}

// ─── UPDATE SCROLL CELL EDITOR ────────────────────────────────────────────────

export function updateScrollStampPanel(app) {
  const stamp = app.sm.active;
  document.getElementById('stamp-label').value     = stamp.label;
  document.getElementById('stamp-percent').value   = stamp.scrollPercent;
  document.getElementById('stamp-delete-btn').disabled = stamp.isBase;

  document.getElementById('hover-enabled').checked = stamp.hoverEnabled;
  document.getElementById('hover-lift-val').textContent = stamp.hoverLift;
  document.getElementById('click-enabled').checked = stamp.clickEnabled;
  document.getElementById('click-lift-val').textContent = stamp.clickLift;
}

export function updateScrollCellEditor(app) {
  const selectedKeys = app.scene.selectedKeys;
  const editor = document.getElementById('s2-cell-editor');

  if (selectedKeys.length === 0) {
    editor.style.display = 'none';
    return;
  }

  editor.style.display = '';

  const stamp = app.sm.active;
  document.getElementById('s2-cell-coord').textContent =
    selectedKeys.length === 1 ? `(${selectedKeys[0].replace(',', ', ')})` : `${selectedKeys.length} cells`;

  if (selectedKeys.length === 1) {
    const data = stamp.cells.get(selectedKeys[0]);
    if (data) {
      document.querySelectorAll('#s2-height-btns .h-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.level) === data.h);
      });
      document.getElementById('s2-cell-color').value = data.color;
      document.getElementById('s2-cell-color-hex').textContent = data.color;
      document.querySelectorAll('#s2-shape-toggle .seg').forEach(b => {
        b.classList.toggle('active', b.dataset.shape === data.shape);
      });
    }
  }
}
