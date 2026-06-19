// Height multipliers per level (in units of cellSize)
export const HEIGHT_FACTORS = [0, 0.5, 1.0, 1.5, 2.0, 3.0];

export const HEIGHT_LABELS = ['Flat', 'Low', 'Mid', 'High', 'Tall', 'Max'];

export const SWATCHES = [
  '#9A8AB0', '#C084A0', '#E07070', '#E09A50',
  '#D0C060', '#70B080', '#50A0C0', '#6080D0',
  '#A060A0', '#808080', '#F0EDE4', '#282838',
];

export function hexToHsl(hex) {
  const r = parseInt(hex.slice(1,3), 16) / 255;
  const g = parseInt(hex.slice(3,5), 16) / 255;
  const b = parseInt(hex.slice(5,7), 16) / 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [h * 360, s * 100, l * 100];
}

export function hslToHex(h, s, l) {
  h /= 360; s /= 100; l /= 100;
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  let r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1/3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1/3);
  }
  return '#' + [r, g, b].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

// delta: fractional lightness offset, e.g. -0.20 reduces lightness by 20%
export function adjustLightness(hex, delta) {
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h, s, Math.max(0, Math.min(100, l + delta * 100)));
}

export function validateCellSize(val) {
  const n = parseInt(val, 10);
  if (!Number.isFinite(n)) return null;
  if (n < 8 || n > 96 || n % 8 !== 0) return null;
  return n;
}

export function cellKey(col, row) { return `${col},${row}`; }
export function parseKey(key) { return key.split(',').map(Number); }
