const HIST_KEY     = 'iso-color-history';
const PALETTES_KEY = 'iso-palettes';
const MAX_HISTORY  = 16;

export class PaletteManager {
  constructor() {
    this.history  = JSON.parse(localStorage.getItem(HIST_KEY) || '[]').slice(0, MAX_HISTORY);
    const saved   = JSON.parse(localStorage.getItem(PALETTES_KEY) || 'null');
    this.palettes = saved ?? [{ id: 'p0', name: 'My Colors', colors: [] }];
    this.activeId = this.palettes[0].id;
  }

  get active() {
    return this.palettes.find(p => p.id === this.activeId) ?? this.palettes[0];
  }

  trackColor(hex) {
    hex = hex.toLowerCase();
    this.history = [hex, ...this.history.filter(c => c !== hex)].slice(0, MAX_HISTORY);
    localStorage.setItem(HIST_KEY, JSON.stringify(this.history));
  }

  newPalette(name = 'Palette') {
    const id = `p${Date.now()}`;
    this.palettes.push({ id, name, colors: [] });
    this.activeId = id;
    this._save();
    return id;
  }

  renamePalette(name) {
    const p = this.active;
    if (p && name.trim()) { p.name = name.trim(); this._save(); }
  }

  deletePalette() {
    if (this.palettes.length <= 1) return;
    this.palettes = this.palettes.filter(p => p.id !== this.activeId);
    this.activeId = this.palettes[0].id;
    this._save();
  }

  addColor(hex) {
    hex = hex.toLowerCase();
    const p = this.active;
    if (!p || p.colors.includes(hex)) return;
    p.colors.push(hex);
    this._save();
  }

  removeColor(hex) {
    hex = hex.toLowerCase();
    const p = this.active;
    if (!p) return;
    p.colors = p.colors.filter(c => c !== hex);
    this._save();
  }

  setActive(id) {
    if (this.palettes.some(p => p.id === id)) this.activeId = id;
  }

  _save() {
    localStorage.setItem(PALETTES_KEY, JSON.stringify(this.palettes));
  }
}
