// WebHID transport: 64-byte vendor reports (report id 0), request/response matched by the
// first two bytes (command group + sub command), serialized through a queue.

export const REPORT_SIZE = 64;
export const HID_FILTERS = [
  { usagePage: 0xffb0, usage: 1 }, // wired / USB
  { usagePage: 0xff80, usage: 1 }, // 2.4G receiver
];

export const hidSupported = () => typeof navigator !== 'undefined' && !!navigator.hid;

export function pack(bytes) {
  const out = new Uint8Array(REPORT_SIZE);
  for (let i = 0; i < bytes.length && i < REPORT_SIZE; i++) {
    const v = bytes[i];
    if (!Number.isInteger(v) || v < 0 || v > 255) {
      throw new RangeError(`byte ${i} out of range: ${v}`);
    }
    out[i] = v;
  }
  return out;
}

export class HidTransport {
  constructor(device) {
    this.device = device;
    this.pending = null;
    this.queue = Promise.resolve();
    this.closed = false;
    this.onUnsolicited = null;
    this._onReport = (ev) => {
      const d = ev.data;
      const bytes = new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      const p = this.pending;
      if (p && bytes[0] === p.req[0] && bytes[1] === p.req[1]) {
        this.pending = null;
        p.resolve(bytes);
      } else if (this.onUnsolicited) {
        this.onUnsolicited(bytes);
      }
    };
  }

  get name() {
    return this.device.productName || 'Keyboard';
  }
  get vendorId() {
    return this.device.vendorId;
  }
  get productId() {
    return this.device.productId;
  }

  async open() {
    if (!this.device.opened) await this.device.open();
    this.device.addEventListener('inputreport', this._onReport);
  }

  async close() {
    this.closed = true;
    this.device.removeEventListener('inputreport', this._onReport);
    if (this.pending) {
      this.pending.reject(new Error('Connection closed'));
      this.pending = null;
    }
    try {
      if (this.device.opened) await this.device.close();
    } catch {
      /* ignore */
    }
  }

  /** Send a command and resolve with the matching 64-byte response. */
  request(bytes, { timeout = 1000, retries = 3 } = {}) {
    const run = () => this._request(pack(bytes), timeout, retries);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  async _request(req, timeout, retries) {
    let lastErr = new Error('Device did not respond');
    for (let attempt = 0; attempt < retries; attempt++) {
      if (this.closed) throw new Error('Connection closed');
      const wait = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (this.pending && this.pending.req === req) this.pending = null;
          reject(new Error('Timeout waiting for device'));
        }, timeout);
        this.pending = {
          req,
          resolve: (v) => {
            clearTimeout(timer);
            resolve(v);
          },
          reject: (e) => {
            clearTimeout(timer);
            reject(e);
          },
        };
      });
      try {
        await this.device.sendReport(0, req);
        return await wait;
      } catch (e) {
        lastErr = e;
        if (this.pending && this.pending.req === req) this.pending = null;
      }
    }
    throw lastErr;
  }
}

export async function getAuthorizedDevices() {
  if (!hidSupported()) return [];
  const all = await navigator.hid.getDevices();
  return all.filter((d) =>
    d.collections.some((c) => HID_FILTERS.some((f) => f.usagePage === c.usagePage && f.usage === c.usage)),
  );
}

export async function requestDevice() {
  const list = await navigator.hid.requestDevice({ filters: HID_FILTERS });
  return list[0] || null;
}
