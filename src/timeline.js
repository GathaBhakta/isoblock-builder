export class Timeline {
  constructor(stripEl, stampManager, { onSelect, onScrub }) {
    this.strip = stripEl;
    this.sm = stampManager;
    this.onSelect = onSelect; // (stampId) => void
    this.onScrub  = onScrub;  // (percent:number) => void

    this.scrubPct = 0;
    this._drag = null;   // { type:'stamp'|'scrubber', id?, startX, moved }

    this.track   = stripEl.querySelector('#tl-track');
    this.addBtn  = stripEl.querySelector('#tl-add-btn');
    this.ctxMenu = stripEl.querySelector('#tl-context-menu');
    this.ctxDelBtn = stripEl.querySelector('#tl-ctx-delete');

    // Permanent rail element
    this._rail = document.createElement('div');
    this._rail.className = 'tl-rail';
    this.track.appendChild(this._rail);

    // Permanent scrubber element
    this._scrubEl = document.createElement('div');
    this._scrubEl.className = 'tl-scrubber';
    this._scrubEl.innerHTML =
      '<div class="tl-scrubber-head"></div><div class="tl-scrubber-line"></div>';
    this.track.appendChild(this._scrubEl);

    this._bindEvents();
    this.render();
  }

  // ─── RENDER ──────────────────────────────────────────────────────────────────

  render() {
    // Remove old stamp markers (keep rail and scrubber)
    this.track.querySelectorAll('.tl-stamp').forEach(el => el.remove());

    for (const stamp of this.sm.sorted) {
      const el = document.createElement('div');
      el.className = 'tl-stamp';
      el.textContent = stamp.label;
      el.dataset.id = stamp.id;
      el.style.left = `${stamp.scrollPercent}%`;
      if (stamp.id === this.sm.activeId) el.classList.add('active');
      if (stamp.isBase) el.classList.add('base');
      this.track.appendChild(el);
    }

    this._scrubEl.style.left = `${this.scrubPct}%`;
    this.addBtn.disabled = this.sm.stamps.length >= 8;
  }

  setScrub(pct) {
    this.scrubPct = Math.round(Math.max(0, Math.min(100, pct)));
    this._scrubEl.style.left = `${this.scrubPct}%`;
    this.onScrub(this.scrubPct);
  }

  // ─── EVENTS ──────────────────────────────────────────────────────────────────

  _bindEvents() {
    // ── mousedown: start drag on stamp or scrubber, or click rail ──────────────
    this.track.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      e.preventDefault();

      const stampEl  = e.target.closest('.tl-stamp');
      const scrubEl  = e.target.closest('.tl-scrubber');

      if (stampEl) {
        this._drag = { type: 'stamp', id: stampEl.dataset.id, startX: e.clientX, moved: false };
      } else if (scrubEl) {
        this._drag = { type: 'scrubber', startX: e.clientX, moved: false };
      } else {
        // click on rail/track → jump scrubber
        const pct = this._clientXToPct(e.clientX);
        this.setScrub(pct);
      }
    });

    // ── mousemove ──────────────────────────────────────────────────────────────
    document.addEventListener('mousemove', e => {
      if (!this._drag) return;
      if (Math.abs(e.clientX - this._drag.startX) > 3) this._drag.moved = true;

      const pct = this._clientXToPct(e.clientX);

      if (this._drag.type === 'stamp' && this._drag.moved) {
        this.sm.updatePercent(this._drag.id, pct);
        this.render();
      } else if (this._drag.type === 'scrubber') {
        this.setScrub(pct);
      }
    });

    // ── mouseup ────────────────────────────────────────────────────────────────
    document.addEventListener('mouseup', () => {
      if (!this._drag) return;
      if (this._drag.type === 'stamp' && !this._drag.moved) {
        // Pure click → select stamp
        this.sm.setActive(this._drag.id);
        this.render();
        this.onSelect(this._drag.id);
      }
      this._drag = null;
    });

    // ── right-click: context menu ──────────────────────────────────────────────
    this.track.addEventListener('contextmenu', e => {
      const stampEl = e.target.closest('.tl-stamp');
      if (!stampEl) return;
      e.preventDefault();
      const id = stampEl.dataset.id;
      const stamp = this.sm.stamps.find(s => s.id === id);
      this.ctxDelBtn.disabled = !!stamp?.isBase;
      this.ctxDelBtn.onclick = () => {
        this.ctxMenu.style.display = 'none';
        if (this.sm.delete(id)) {
          this.render();
          this.onSelect(this.sm.activeId);
        }
      };
      this.ctxMenu.style.display = 'block';
      this.ctxMenu.style.left = `${e.clientX}px`;
      this.ctxMenu.style.top  = `${e.clientY}px`;
    });

    // ── close context menu on outside click ────────────────────────────────────
    document.addEventListener('click', e => {
      if (!this.ctxMenu.contains(e.target)) this.ctxMenu.style.display = 'none';
    });

    // ── + button ───────────────────────────────────────────────────────────────
    this.addBtn.addEventListener('click', () => {
      const stamp = this.sm.add();
      if (stamp) {
        this.sm.setActive(stamp.id);
        this.render();
        this.onSelect(stamp.id);
      }
    });
  }

  _clientXToPct(clientX) {
    const rect = this.track.getBoundingClientRect();
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  }
}
