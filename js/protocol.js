// Command layer for the Sparklink / XSYD (Everglide) keyboard protocol.
// Every command is a 64-byte report: [group, sub, ...payload]. Multi-byte values are little-endian.

export const G = {
  DEVICE: 1,
  GLOBAL: 2,
  KEY: 3,
  PERF: 4,
  LIGHT: 5,
};

const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const rd16 = (b, i) => b[i] | (b[i + 1] << 8);
const mm = (v) => Math.round(v * 1000);

export const MATRIX_ROWS = 6;
export const MATRIX_COLS = 21;
export const LAYERS = 4;

export const REPORT_RATES = {
  0: '8000 Hz',
  1: '4000 Hz',
  2: '2000 Hz',
  3: '1000 Hz',
  4: '500 Hz',
  5: '250 Hz',
  6: '125 Hz',
};

export const KEY_RATIO = {
  1: { w: 1, h: 1 },
  2: { w: 1.25, h: 1 },
  3: { w: 1.5, h: 1 },
  4: { w: 1.75, h: 1 },
  5: { w: 2, h: 1 },
  6: { w: 2.25, h: 1 },
  7: { w: 2.5, h: 1 },
  8: { w: 2.75, h: 1 },
  9: { w: 6.25, h: 1 },
  10: { w: 1, h: 2 },
  11: { w: 1.5, h: 2, iso: true },
  13: { w: 2, h: 1 },
  14: { w: 1.75, h: 1 },
  15: { w: 2, h: 1.75 },
};

export function compareVersion(v, target) {
  const a = [v.main, v.sub, v.hardware, v.software];
  const b = target.split('.').map(Number);
  for (let i = 0; i < 4; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

export class Keyboard {
  /** @param {{request:(bytes:number[])=>Promise<Uint8Array>}} transport */
  constructor(transport) {
    this.t = transport;
    this.protocol = null;
    this.info = null;
    this.rtStep = 0.01;
    this.doubleLighting = false;
    this.lightingEffectCount = 0;
  }

  // ---------- device ----------
  async init() {
    const p = await this.t.request([G.DEVICE, 1]);
    this.protocol = { main: p[2], sub: p[3], hardware: p[4], software: p[5] };
    const i = await this.t.request([G.DEVICE, 2]);
    this.info = {
      type: i[2],
      subType: i[3],
      boardId: ((i[4] << 24) | (i[5] << 16) | (i[6] << 8) | i[7]) >>> 0,
      appVersion: Array.from(i.slice(8, 12)).join('.'),
      pcbVersion: Array.from(i.slice(12, 16)).join('-'),
      runModeVersion: i[16],
      sn: Array.from(i.slice(17, 29)).join(''),
    };
    // Bootloader mode reports 255: no keyboard data available.
    this.bootMode = this.info.runModeVersion === 255;
    if (this.bootMode) return this.info;

    try {
      const rt = await this.t.request([G.GLOBAL, 12, 0]);
      if (rt[3] > 0) this.rtStep = rt[3] / 1000;
    } catch {
      /* optional */
    }
    try {
      const d = await this.t.request([G.GLOBAL, 10, 0]);
      this.doubleLighting = d[3] === 1;
    } catch {
      /* optional */
    }
    try {
      const a = await this.t.request([G.GLOBAL, 8, 0]);
      // Area 0 = main keyboard; its "count" is the number of built-in effects (ids 0..count-1).
      if (a[3] > 0 && a[5] > 0) this.lightingEffectCount = Math.min(23, a[5]);
    } catch {
      /* optional */
    }
    return this.info;
  }

  versionAtLeast(target) {
    return compareVersion(this.protocol, target) >= 0;
  }

  get versionString() {
    const p = this.protocol;
    return `${p.main}.${p.sub}.${p.hardware}.${p.software}`;
  }

  // ---------- keys ----------
  /** Returns, for each matrix row, 21 style entries {x, y, ratio}. */
  async getKeyStyle() {
    const rows = [];
    for (let row = 0; row < MATRIX_ROWS; row++) {
      const r = await this.t.request([G.KEY, 5, row]);
      const entries = [];
      for (let n = 0; n < MATRIX_COLS; n++) {
        const v = r[3 + n * 2] | ((r[4 + n * 2] ?? 0) << 8);
        entries.push({
          y: ((v >> 11) & 31) / 4,
          x: ((v >> 4) & 127) / 4,
          ratio: v & 15,
        });
      }
      rows.push(entries);
    }
    return rows;
  }

  async getLayer(layer) {
    const out = [];
    for (let row = 0; row < MATRIX_ROWS; row++) {
      const r = await this.t.request([G.KEY, 1, layer, row]);
      const codes = [];
      for (let c = 0; c < MATRIX_COLS; c++) codes.push(rd16(r, 4 + c * 2));
      out.push(codes);
    }
    return out;
  }

  async getDefaultLayer(layer, system = 0) {
    const out = [];
    for (let row = 0; row < MATRIX_ROWS; row++) {
      const r = await this.t.request([G.KEY, 6, (system << 4) | layer, row]);
      const codes = [];
      for (let c = 0; c < MATRIX_COLS; c++) codes.push(rd16(r, 4 + c * 2));
      out.push(codes);
    }
    return out;
  }

  async setKeyCode(layer, row, col, keycode) {
    const r = await this.t.request([G.KEY, 4, layer, row, col, ...u16(keycode)]);
    return rd16(r, 5);
  }

  // ---------- performance (actuation / rapid trigger) ----------
  async getPerformance(row, col) {
    const r = await this.t.request([G.PERF, 1, row, col]);
    return {
      mode: r[4],
      normalPress: rd16(r, 5) / 1000,
      normalRelease: rd16(r, 7) / 1000,
      rtFirstTouch: rd16(r, 9) / 1000,
      rtPress: rd16(r, 11) / 1000,
      rtRelease: rd16(r, 13) / 1000,
      pressDeadStroke: rd16(r, 15) / 1000,
      releaseDeadStroke: rd16(r, 17) / 1000,
      axis: r[19],
      calibrate: r[20],
      axisV2Id: rd16(r, 21),
      axisRangeMax: rd16(r, 23),
      axisCoefficient: rd16(r, 25),
    };
  }

  /** Writes the full record (the device expects all fields). `calibrate` is always sent as 0. */
  async setPerformance(row, col, p) {
    const bytes = [
      G.PERF,
      2,
      row,
      col,
      p.mode,
      ...u16(mm(p.normalPress)),
      ...u16(mm(p.normalRelease ?? 0)),
      ...u16(mm(p.rtFirstTouch)),
      ...u16(mm(p.rtPress)),
      ...u16(mm(p.rtRelease)),
      ...u16(mm(p.pressDeadStroke)),
      ...u16(mm(p.releaseDeadStroke)),
      p.axis,
      0,
      ...u16(p.axisV2Id || 0),
      ...u16(p.axisRangeMax || 0),
      ...u16(p.axisCoefficient || 0),
    ];
    await this.t.request(bytes);
  }

  // ---------- global ----------
  async getProfiles() {
    const list = await this.t.request([G.GLOBAL, 3, 0]);
    const total = Math.max(1, Math.min(list[3], 10));
    const cur = await this.t.request([G.GLOBAL, 3, 1]);
    const names = [];
    for (let i = 0; i < total; i++) {
      try {
        const n = await this.t.request([G.GLOBAL, 3, 3, i]);
        const bytes = Array.from(n.slice(4, 36)).filter((b) => b !== 0 && b !== 255);
        names.push(new TextDecoder().decode(new Uint8Array(bytes)));
      } catch {
        names.push('');
      }
    }
    return { total, current: cur[3], names };
  }

  async setProfile(index) {
    await this.t.request([G.GLOBAL, 3, 2, index], { timeout: 2500 });
  }

  async setProfileName(index, name) {
    let bytes = Array.from(new TextEncoder().encode(name));
    while (bytes.length > 32) {
      name = name.slice(0, -1);
      bytes = Array.from(new TextEncoder().encode(name));
    }
    await this.t.request([G.GLOBAL, 3, 4, index, ...bytes]);
  }

  async getSystem() {
    const r = await this.t.request([G.GLOBAL, 4, 1]);
    return r[3]; // 0 = Windows, 1 = macOS
  }

  async setSystem(value) {
    await this.t.request([G.GLOBAL, 4, 2, value]);
  }

  async getReportRates() {
    const r = await this.t.request([G.GLOBAL, 5, 0]);
    return Array.from(r.slice(4, 4 + r[3]));
  }

  async getReportRate() {
    const r = await this.t.request([G.GLOBAL, 5, 1]);
    return r[3];
  }

  async setReportRate(value) {
    await this.t.request([G.GLOBAL, 5, 2, value]);
  }

  // ---------- lighting (main keyboard area) ----------
  async getLighting() {
    const r = await this.t.request([G.LIGHT, 1, 0, 0]);
    return {
      open: r[4],
      mode: r[5],
      luminance: r[6],
      speed: r[7],
      direction: r[8],
      selectStaticColor: r[9],
    };
  }

  async setLighting(l) {
    await this.t.request([G.LIGHT, 2, 0, 0, l.open, l.mode, l.luminance, l.speed, l.direction, l.selectStaticColor]);
  }

  async getPalette() {
    const r = await this.t.request([G.LIGHT, 1, 0, 1]);
    const colors = [];
    for (let i = 0; i < 8; i++) {
      const o = 4 + i * 4;
      colors.push({ r: r[o + 2], g: r[o + 1], b: r[o], h: r[o + 3] });
    }
    return colors;
  }

  async setPalette(colors) {
    const bytes = [];
    for (const c of colors) bytes.push(c.b, c.g, c.r, c.h ?? 0);
    await this.t.request([G.LIGHT, 2, 0, 1, ...bytes]);
  }
}
