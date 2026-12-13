import { h } from './dom.js';
import { t } from './i18n.js';

const decimals = (step) => {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
};

/** Range + number input. Calls onChange when the user releases the slider or edits the number. */
export function slider({ label, min, max, step, value, unit = '', onChange, onInput, disabled = false }) {
  const dp = decimals(step);
  const range = h('input', { type: 'range', min, max, step, value, disabled });
  const num = h('input', { type: 'number', class: 'num', min, max, step, value: Number(value).toFixed(dp), disabled });
  const mixed = h('span', { class: 'mixed hidden' }, t('mixed'));
  const unitEl = unit ? h('span', { class: 'unit' }, unit) : null;

  const paint = () => {
    const lo = Number(range.min);
    const hi = Number(range.max);
    const p = hi > lo ? ((Number(range.value) - lo) / (hi - lo)) * 100 : 0;
    range.style.setProperty('--p', `${Math.min(100, Math.max(0, p))}%`);
  };
  paint();

  range.addEventListener('input', () => {
    num.value = Number(range.value).toFixed(dp);
    mixed.classList.add('hidden');
    paint();
    onInput?.(Number(range.value));
  });
  range.addEventListener('change', () => onChange?.(Number(range.value)));
  num.addEventListener('change', () => {
    let v = Number(num.value);
    if (!Number.isFinite(v)) v = Number(range.value);
    v = Math.min(Number(range.max), Math.max(Number(range.min), v));
    range.value = v;
    num.value = v.toFixed(dp);
    mixed.classList.add('hidden');
    paint();
    onChange?.(v);
  });

  const el = h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, label), h('span', { class: 'field-value' }, mixed, num, unitEl)),
    range,
  );
  el.set = ({ value: v, min: lo, max: hi, isMixed = false, isDisabled = false }) => {
    if (lo !== undefined) range.min = num.min = lo;
    if (hi !== undefined) range.max = num.max = hi;
    range.value = v;
    num.value = Number(v).toFixed(dp);
    range.disabled = num.disabled = isDisabled;
    mixed.classList.toggle('hidden', !isMixed);
    paint();
  };
  return el;
}

export function toggle({ label, checked, onChange, disabled = false }) {
  const input = h('input', { type: 'checkbox', checked, disabled });
  input.addEventListener('change', () => onChange?.(input.checked));
  const el = h('label', { class: 'switch-row' }, h('span', { class: 'field-label' }, label), h('span', { class: 'switch' }, input, h('i')));
  el.set = (v, isDisabled = false) => {
    input.checked = v;
    input.disabled = isDisabled;
  };
  return el;
}

/** Segmented control. options: [{value, label}] */
export function segmented({ options, value, onChange, disabled = false }) {
  const buttons = options.map((o) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg' + (o.value === value ? ' on' : ''),
        disabled,
        onclick: () => {
          set(o.value);
          onChange?.(o.value);
        },
      },
      o.label,
    ),
  );
  const el = h('div', { class: 'segmented', role: 'group' }, buttons);
  const set = (v) => options.forEach((o, i) => buttons[i].classList.toggle('on', o.value === v));
  el.set = set;
  return el;
}

export function select({ options, value, onChange, disabled = false }) {
  const el = h(
    'select',
    { class: 'select', disabled, onchange: () => onChange?.(el.value) },
    options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)),
  );
  return el;
}

let toastBox;
export function toast(message, kind = 'ok') {
  if (!toastBox) {
    toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.append(toastBox);
  }
  const el = h('div', { class: `toast ${kind}` }, message);
  toastBox.append(el);
  setTimeout(() => el.classList.add('out'), kind === 'err' ? 4500 : 1800);
  setTimeout(() => el.remove(), kind === 'err' ? 5000 : 2300);
}
