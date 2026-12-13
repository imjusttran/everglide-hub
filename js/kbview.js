import { h, clear } from './dom.js';

const GAP = 4;

/**
 * Renders the key matrix. The view is dumb: the owner passes keys and a render callback and
 * listens to `onPick` / `onMarquee` for selection.
 */
export function createKeyboardView({ onPick, onMarquee, onDouble }) {
  const kbd = h('div', { class: 'kbd' });
  const marquee = h('div', { class: 'marquee hidden' });
  const wrap = h('div', { class: 'kbd-wrap' }, kbd, marquee);
  const cells = new Map();
  let keys = [];
  let totalW = 1;
  let totalH = 1;

  const fit = () => {
    const avail = wrap.clientWidth - 40;
    if (avail <= 0) return;
    const u = Math.max(26, Math.min(62, Math.floor(avail / totalW)));
    kbd.style.setProperty('--u', `${u}px`);
    kbd.style.width = `${totalW * u}px`;
    kbd.style.height = `${totalH * u}px`;
  };
  new ResizeObserver(fit).observe(wrap);

  function setKeys(next) {
    keys = next;
    cells.clear();
    clear(kbd);
    totalW = Math.max(1, ...keys.map((k) => k.x + k.w));
    totalH = Math.max(1, ...keys.map((k) => k.y + k.h));
    for (const k of keys) {
      const cap = h('span', { class: 'cap' });
      const sub = h('span', { class: 'sub' });
      const fill = h('i', { class: 'fill' });
      const el = h(
        'button',
        {
          type: 'button',
          class: 'key',
          dataset: { id: k.id },
          style: {
            left: `calc(var(--u) * ${k.x})`,
            top: `calc(var(--u) * ${k.y})`,
            width: `calc(var(--u) * ${k.w} - ${GAP}px)`,
            height: `calc(var(--u) * ${k.h} - ${GAP}px)`,
            clipPath: k.iso ? 'polygon(0 0, 100% 0, 100% 100%, 16.67% 100%, 16.67% 50%, 0 50%)' : '',
          },
          onclick: (e) => onPick?.(k.id, { additive: e.ctrlKey || e.metaKey || e.shiftKey }),
          ondblclick: () => onDouble?.(k.id),
        },
        fill,
        cap,
        sub,
      );
      kbd.append(el);
      cells.set(k.id, { el, cap, sub, fill });
    }
    fit();
  }

  /** `info(key)` -> { label, sub, fill (0..1), rt, off, title } */
  function render(info, selected) {
    for (const k of keys) {
      const c = cells.get(k.id);
      const i = info(k);
      c.cap.textContent = i.label ?? '';
      c.sub.textContent = i.sub ?? '';
      c.el.title = i.title ?? '';
      c.el.classList.toggle('sel', selected.has(k.id));
      c.el.classList.toggle('off', !!i.off);
      c.el.classList.toggle('rt', !!i.rt);
      c.el.classList.toggle('has-fill', i.fill != null);
      c.el.setAttribute('aria-pressed', selected.has(k.id) ? 'true' : 'false');
      c.fill.style.height = i.fill != null ? `${Math.min(100, Math.max(0, i.fill * 100))}%` : '0';
    }
  }

  // ----- marquee selection -----
  let drag = null;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.key') || e.button !== 0) return;
    const r = wrap.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, additive: e.ctrlKey || e.metaKey || e.shiftKey, left: r.left, top: r.top };
    wrap.setPointerCapture(e.pointerId);
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const x1 = Math.min(drag.x, e.clientX);
    const y1 = Math.min(drag.y, e.clientY);
    const w = Math.abs(e.clientX - drag.x);
    const hh = Math.abs(e.clientY - drag.y);
    if (w + hh < 6) return;
    marquee.classList.remove('hidden');
    Object.assign(marquee.style, { left: `${x1 - drag.left}px`, top: `${y1 - drag.top}px`, width: `${w}px`, height: `${hh}px` });
  });
  const end = (e) => {
    if (!drag) return;
    const moved = !marquee.classList.contains('hidden');
    const rect = marquee.getBoundingClientRect();
    const additive = drag.additive;
    drag = null;
    marquee.classList.add('hidden');
    if (!moved) {
      onMarquee?.([], false);
      return;
    }
    const ids = [];
    for (const [id, c] of cells) {
      const r = c.el.getBoundingClientRect();
      if (r.right > rect.left && r.left < rect.right && r.bottom > rect.top && r.top < rect.bottom) ids.push(id);
    }
    onMarquee?.(ids, additive);
    try {
      wrap.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };
  wrap.addEventListener('pointerup', end);
  wrap.addEventListener('pointercancel', end);

  return { el: wrap, setKeys, render };
}
