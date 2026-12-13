// Data layer: keeps the keyboard state in memory and writes changes through the protocol.
// No DOM code in here.

import { Keyboard, KEY_RATIO, MATRIX_ROWS, MATRIX_COLS, LAYERS } from './protocol.js';

export const keyId = (row, col) => `${row}-${col}`;

const PERF_FIELDS = [
  'mode',
  'normalPress',
  'normalRelease',
  'rtFirstTouch',
  'rtPress',
  'rtRelease',
  'pressDeadStroke',
  'releaseDeadStroke',
];

export class Session {
  constructor(transport, { demo = false } = {}) {
    this.transport = transport;
    this.demo = demo;
    this.kb = new Keyboard(transport);
    this.keys = [];
    this.layers = Array(LAYERS).fill(null);
    this.perf = new Map();
    this.profiles = { total: 1, current: 0, names: [] };
    this.lighting = null;
    this.palette = [];
    this.system = 0;
    this.reportRate = 3;
    this.reportRates = [];
  }

  get name() {
    return this.transport.name || 'Keyboard';
  }

  /** Reads everything needed to render the keyboard. */
  async load(onProgress = () => {}) {
    const kb = this.kb;
    await kb.init();
    if (kb.bootMode) return;
    this.profiles = await kb.getProfiles();
    await this.loadProfileData(onProgress);
    try {
      this.system = await kb.getSystem();
    } catch {
      /* optional */
    }
    try {
      this.reportRates = await kb.getReportRates();
      this.reportRate = await kb.getReportRate();
    } catch {
      /* optional */
    }
  }

  /** Reads everything that belongs to the active profile. */
  async loadProfileData(onProgress = () => {}) {
    const kb = this.kb;
    const style = await kb.getKeyStyle();
    this.layers = Array(LAYERS).fill(null);
    this.layers[0] = await kb.getLayer(0);

    this.keys = [];
    for (let row = 0; row < MATRIX_ROWS; row++) {
      for (let col = 0; col < MATRIX_COLS; col++) {
        const s = style[row][col];
        const shape = KEY_RATIO[s.ratio];
        if (!shape) continue; // 0 = no key, 12 = knob
        this.keys.push({ id: keyId(row, col), row, col, x: s.x, y: s.y, w: shape.w, h: shape.h, iso: !!shape.iso });
      }
    }

    this.perf = new Map();
    const withData = this.keys.filter((k) => this.layers[0][k.row][k.col] > 0);
    let done = 0;
    for (const k of withData) {
      try {
        this.perf.set(k.id, await kb.getPerformance(k.row, k.col));
      } catch {
        this.perf.set(k.id, null);
      }
      onProgress(++done / withData.length);
    }

    try {
      this.lighting = await kb.getLighting();
      this.palette = await kb.getPalette();
    } catch {
      this.lighting = null;
    }
  }

  async ensureLayer(layer) {
    if (!this.layers[layer]) this.layers[layer] = await this.kb.getLayer(layer);
    return this.layers[layer];
  }

  codeAt(layer, key) {
    return this.layers[layer]?.[key.row]?.[key.col] ?? 0;
  }

  // ---------- keymap ----------
  async setCode(layer, keys, code) {
    await this.ensureLayer(layer);
    for (const k of keys) {
      await this.kb.setKeyCode(layer, k.row, k.col, code);
      this.layers[layer][k.row][k.col] = code;
    }
  }

  async resetCodes(layer, keys) {
    const defaults = await this.kb.getDefaultLayer(layer, this.system === 1 ? 1 : 0);
    await this.ensureLayer(layer);
    for (const k of keys) {
      const code = defaults[k.row][k.col];
      await this.kb.setKeyCode(layer, k.row, k.col, code);
      this.layers[layer][k.row][k.col] = code;
    }
  }

  // ---------- performance ----------
  hasPerf(key) {
    return !!this.perf.get(key.id);
  }

  /** Travel limit in mm for a key, derived from the switch range reported by the device. */
  travelMax(key) {
    const p = this.perf.get(key.id);
    const max = p?.axisRangeMax ? p.axisRangeMax / 1000 : 4;
    return Math.max(1, max);
  }

  quantize(v) {
    const step = this.kb.rtStep || 0.01;
    return Math.round(Math.round(v / step) * step * 1000) / 1000;
  }

  sanitize(key, patch) {
    const max = this.travelMax(key);
    const out = {};
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'mode') out[k] = v;
      else out[k] = Math.min(max, Math.max(0, this.quantize(v)));
    }
    return out;
  }

  /** Applies `patch` to every key, always writing the complete record (the device needs all fields). */
  async updatePerf(keys, patch, onProgress = () => {}) {
    const targets = keys.filter((k) => this.hasPerf(k));
    let done = 0;
    for (const k of targets) {
      const next = { ...this.perf.get(k.id), ...this.sanitize(k, patch) };
      await this.kb.setPerformance(k.row, k.col, next);
      // Trust what the device reports back, it may clamp values.
      this.perf.set(k.id, await this.kb.getPerformance(k.row, k.col));
      onProgress(++done / targets.length);
    }
    return targets.length;
  }

  // ---------- lighting ----------
  async updateLighting(patch) {
    const next = { ...this.lighting, ...patch };
    await this.kb.setLighting(next);
    this.lighting = next;
  }

  async updatePalette(colors) {
    await this.kb.setPalette(colors);
    this.palette = colors;
  }

  // ---------- profiles ----------
  async switchProfile(index, onProgress) {
    await this.kb.setProfile(index);
    this.profiles.current = index;
    await this.loadProfileData(onProgress);
  }

  async renameProfile(index, name) {
    await this.kb.setProfileName(index, name);
    this.profiles.names[index] = name;
  }

  async setSystem(v) {
    await this.kb.setSystem(v);
    this.system = v;
  }

  async setReportRate(v) {
    await this.kb.setReportRate(v);
    this.reportRate = v;
  }

  // ---------- backup ----------
  async exportProfile() {
    for (let l = 0; l < LAYERS; l++) await this.ensureLayer(l);
    const perf = {};
    for (const [id, rec] of this.perf) {
      if (rec) perf[id] = Object.fromEntries(PERF_FIELDS.map((f) => [f, rec[f]]));
    }
    return {
      format: 'everglide-hub-profile',
      version: 1,
      createdAt: new Date().toISOString(),
      device: { name: this.name, vendorId: this.transport.vendorId, productId: this.transport.productId, firmware: this.kb.info?.appVersion },
      profileName: this.profiles.names[this.profiles.current] || '',
      layers: this.layers,
      performance: perf,
      lighting: this.lighting,
      palette: this.palette,
    };
  }

  validateProfile(data) {
    const okMatrix = (m) => Array.isArray(m) && m.length === MATRIX_ROWS && m.every((r) => Array.isArray(r) && r.length === MATRIX_COLS && r.every((v) => Number.isInteger(v) && v >= 0 && v <= 0xffff));
    if (!data || data.format !== 'everglide-hub-profile' || data.version !== 1) return 'invalid';
    if (!Array.isArray(data.layers) || data.layers.length !== LAYERS || !data.layers.every(okMatrix)) return 'invalid';
    if (data.device?.vendorId !== this.transport.vendorId || data.device?.productId !== this.transport.productId) return 'device';
    return null;
  }

  /** Writes only what differs from the current state. Returns the number of settings changed. */
  async importProfile(data, onProgress = () => {}) {
    let changed = 0;
    const jobs = [];
    for (let l = 0; l < LAYERS; l++) {
      await this.ensureLayer(l);
      for (const k of this.keys) {
        const want = data.layers[l][k.row][k.col];
        if (this.layers[l][k.row][k.col] !== want) jobs.push(async () => this.setCode(l, [k], want));
      }
    }
    for (const k of this.keys) {
      const rec = data.performance?.[k.id];
      const cur = this.perf.get(k.id);
      if (!rec || !cur) continue;
      const patch = {};
      for (const f of PERF_FIELDS) {
        if (typeof rec[f] === 'number' && Math.abs(rec[f] - cur[f]) > 1e-6) patch[f] = rec[f];
      }
      if (Object.keys(patch).length) jobs.push(async () => this.updatePerf([k], patch));
    }
    if (data.lighting && this.lighting) {
      const L = data.lighting;
      const patch = {};
      for (const f of ['open', 'mode', 'luminance', 'speed', 'direction', 'selectStaticColor']) {
        if (Number.isInteger(L[f]) && L[f] !== this.lighting[f]) patch[f] = L[f];
      }
      if (Object.keys(patch).length) jobs.push(async () => this.updateLighting(patch));
    }
    if (Array.isArray(data.palette) && data.palette.length === 8) {
      const same = data.palette.every((c, i) => c.r === this.palette[i]?.r && c.g === this.palette[i]?.g && c.b === this.palette[i]?.b);
      if (!same) jobs.push(async () => this.updatePalette(data.palette.map((c) => ({ r: c.r | 0, g: c.g | 0, b: c.b | 0, h: c.h | 0 }))));
    }
    let i = 0;
    for (const job of jobs) {
      await job();
      changed++;
      onProgress(++i / jobs.length);
    }
    return changed;
  }
}
