// Software keyboard that speaks the same 64-byte protocol. Used for the Demo mode so the UI can be
// tried without hardware, and for protocol smoke tests.

import { G, MATRIX_ROWS, MATRIX_COLS, LAYERS } from './protocol.js';

const RATIO_OF = { 1: 1, 1.25: 2, 1.5: 3, 1.75: 4, 2: 5, 2.25: 6, 2.5: 7, 2.75: 8, 6.25: 9 };

function tkl() {
  const rows = [];
  const letters = 'QWERTYUIOP'.split('');
  const hid = (ch) => (ch >= 'A' && ch <= 'Z' ? 4 + ch.charCodeAt(0) - 65 : 0);
  // row 0
  rows.push([
    [0, 41, 1],
    ...[0, 1, 2, 3].map((i) => [2 + i, 58 + i, 1]),
    ...[0, 1, 2, 3].map((i) => [6.5 + i, 62 + i, 1]),
    ...[0, 1, 2, 3].map((i) => [11 + i, 66 + i, 1]),
    [15.25, 70, 1],
    [16.25, 71, 1],
    [17.25, 72, 1],
  ]);
  // row 1
  const nums = [53, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 45, 46];
  rows.push([...nums.map((c, i) => [i, c, 1]), [13, 42, 2], [15.25, 73, 1], [16.25, 74, 1], [17.25, 75, 1]]);
  // row 2
  rows.push([
    [0, 43, 1.5],
    ...letters.map((l, i) => [1.5 + i, hid(l), 1]),
    [11.5, 47, 1],
    [12.5, 48, 1],
    [13.5, 49, 1.5],
    [15.25, 76, 1],
    [16.25, 77, 1],
    [17.25, 78, 1],
  ]);
  // row 3
  rows.push([
    [0, 57, 1.75],
    ...'ASDFGHJKL'.split('').map((l, i) => [1.75 + i, hid(l), 1]),
    [10.75, 51, 1],
    [11.75, 52, 1],
    [12.75, 40, 2.25],
  ]);
  // row 4
  rows.push([
    [0, 225, 2.25],
    ...'ZXCVBNM'.split('').map((l, i) => [2.25 + i, hid(l), 1]),
    [9.25, 54, 1],
    [10.25, 55, 1],
    [11.25, 56, 1],
    [12.25, 229, 2.75],
    [16.25, 82, 1],
  ]);
  // row 5
  rows.push([
    [0, 224, 1.25],
    [1.25, 227, 1.25],
    [2.5, 226, 1.25],
    [3.75, 44, 6.25],
    [10, 230, 1.25],
    [11.25, 0xf100, 1.25],
    [12.5, 101, 1.25],
    [13.75, 228, 1.25],
    [15.25, 80, 1],
    [16.25, 81, 1],
    [17.25, 79, 1],
  ]);
  return rows;
}

const clone = (o) => JSON.parse(JSON.stringify(o));

export class MockTransport {
  constructor() {
    this.name = 'Everglide Demo';
    this.vendorId = 0x1ca6;
    this.productId = 0x3014;
    this.log = [];
    const defs = tkl();
    this.style = [];
    this.defaultCodes = [];
    for (let r = 0; r < MATRIX_ROWS; r++) {
      const st = [];
      const codes = [];
      for (let c = 0; c < MATRIX_COLS; c++) {
        const k = defs[r][c];
        if (k) {
          const ratio = RATIO_OF[k[2]];
          st.push(((Math.round(this._y(r) * 4) << 11) | (Math.round(k[0] * 4) << 4) | ratio) & 0xffff);
          codes.push(k[1]);
        } else {
          st.push(0);
          codes.push(0);
        }
      }
      this.style.push(st);
      this.defaultCodes.push(codes);
    }
    const perf = () => ({
      mode: 0,
      normalPress: 1.5,
      normalRelease: 1.5,
      rtFirstTouch: 0.5,
      rtPress: 0.3,
      rtRelease: 0.3,
      pressDeadStroke: 0.1,
      releaseDeadStroke: 0.1,
      axis: 3,
      calibrate: 1,
      axisV2Id: 0,
      axisRangeMax: 3400,
      axisCoefficient: 0,
    });
    const profile = () => ({
      layers: Array.from({ length: LAYERS }, (_, l) => clone(this.defaultCodes).map((row) => row.map((c) => (l === 0 ? c : c === 0 ? 0 : 1)))),
      perf: this.defaultCodes.map((row) => row.map(() => perf())),
      light: { open: 1, mode: 3, luminance: 60, speed: 40, direction: 0, selectStaticColor: 0 },
      palette: [
        [255, 200, 61], [255, 80, 80], [80, 200, 255], [120, 255, 140],
        [190, 120, 255], [255, 255, 255], [255, 140, 0], [0, 120, 255],
      ].map(([r, g, b]) => ({ r, g, b, h: 0 })),
    });
    this.profiles = [profile(), profile(), profile(), profile()];
    this.profileNames = ['Default', 'FPS', 'Typing', ''];
    this.current = 0;
    this.system = 0;
    this.reportRate = 3;
  }

  _y(r) {
    return r === 0 ? 0 : 1.25 + (r - 1);
  }

  get p() {
    return this.profiles[this.current];
  }

  async request(bytes) {
    await new Promise((res) => setTimeout(res, 1));
    const out = new Uint8Array(64);
    const b = Array.from(bytes);
    out[0] = b[0];
    out[1] = b[1];
    const w16 = (i, v) => {
      out[i] = v & 255;
      out[i + 1] = (v >> 8) & 255;
    };
    const [g, s] = b;
    if (g === G.DEVICE) {
      if (s === 1) out.set([1, 1, 1, 3, 0, 1], 0);
      if (s === 2) {
        out.set([1, 2, 1, 0, 0, 0, 0, 1], 0);
        out.set([1, 4, 2, 7], 8);
        out.set([1, 1, 0, 0], 12);
        out[16] = 1;
        out.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2], 17);
      }
    } else if (g === G.GLOBAL) {
      if (s === 12) out[3] = 10;
      else if (s === 10) out[3] = 0;
      else if (s === 8) out.set([1, 0, 16, 6, 21], 3);
      else if (s === 3) {
        const m = b[2];
        if (m === 0) out[3] = 4;
        else if (m === 1) out[3] = this.current;
        else if (m === 2) this.current = b[3];
        else if (m === 3) {
          const n = new TextEncoder().encode(this.profileNames[b[3]] || '');
          out.set(n, 4);
        } else if (m === 4) {
          this.profileNames[b[3]] = new TextDecoder().decode(new Uint8Array(b.slice(4)).filter((x) => x));
        }
      } else if (s === 4) {
        if (b[2] === 2) this.system = b[3];
        out[3] = this.system;
      } else if (s === 5) {
        if (b[2] === 0) out.set([7, 0, 1, 2, 3, 4, 5, 6], 3);
        else {
          if (b[2] === 2) this.reportRate = b[3];
          out[3] = this.reportRate;
        }
      }
    } else if (g === G.KEY) {
      if (s === 5) {
        out[2] = b[2];
        this.style[b[2]].forEach((v, i) => w16(3 + i * 2, v));
      } else if (s === 1 || s === 6) {
        const [layer, row] = s === 1 ? [b[2], b[3]] : [b[2] & 15, b[3]];
        out[2] = b[2];
        out[3] = row;
        const src = s === 1 ? this.p.layers[layer][row] : this.defaultCodes[row];
        src.forEach((v, i) => w16(4 + i * 2, v));
      } else if (s === 4) {
        const [layer, row, col] = [b[2], b[3], b[4]];
        const code = b[5] | (b[6] << 8);
        this.p.layers[layer][row][col] = code;
        out.set([layer, row, col, code & 255, code >> 8], 2);
      }
    } else if (g === G.PERF) {
      const row = b[2];
      const col = b[3];
      out[2] = row;
      out[3] = col;
      const rec = this.p.perf[row][col];
      if (s === 2) {
        const r16 = (i) => (b[i] | (b[i + 1] << 8)) / 1000;
        Object.assign(rec, {
          mode: b[4],
          normalPress: r16(5),
          normalRelease: r16(7),
          rtFirstTouch: r16(9),
          rtPress: r16(11),
          rtRelease: r16(13),
          pressDeadStroke: r16(15),
          releaseDeadStroke: r16(17),
          axis: b[19],
        });
      }
      out[4] = rec.mode;
      [rec.normalPress, rec.normalRelease, rec.rtFirstTouch, rec.rtPress, rec.rtRelease, rec.pressDeadStroke, rec.releaseDeadStroke].forEach(
        (v, i) => w16(5 + i * 2, Math.round(v * 1000)),
      );
      out[19] = rec.axis;
      out[20] = rec.calibrate;
      w16(23, rec.axisRangeMax);
    } else if (g === G.LIGHT) {
      const L = this.p.light;
      if (s === 1 || s === 2) {
        out[2] = b[2];
        out[3] = b[3];
        if (b[3] === 0) {
          if (s === 2) Object.assign(L, { open: b[4], mode: b[5], luminance: b[6], speed: b[7], direction: b[8], selectStaticColor: b[9] });
          out.set([L.open, L.mode, L.luminance, L.speed, L.direction, L.selectStaticColor], 4);
        } else if (b[3] === 1) {
          if (s === 2) {
            for (let i = 0; i < 8; i++) this.p.palette[i] = { b: b[4 + i * 4], g: b[5 + i * 4], r: b[6 + i * 4], h: b[7 + i * 4] };
          }
          this.p.palette.forEach((c, i) => out.set([c.b, c.g, c.r, c.h], 4 + i * 4));
        }
      }
    }
    return out;
  }

  async close() {}
}
