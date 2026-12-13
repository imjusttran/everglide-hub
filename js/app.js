import { h, clear, icon, debounce } from './dom.js';
import { t, getLang, setLang } from './i18n.js';
import { slider, toggle, segmented, select, toast } from './widgets.js';
import { createKeyboardView } from './kbview.js';
import { HidTransport, getAuthorizedDevices, requestDevice, hidSupported } from './transport.js';
import { Session } from './session.js';
import { MockTransport } from './mock.js';
import { REPORT_RATES, LAYERS } from './protocol.js';
import { keyLabel, keyLongName, KEY_GROUPS } from './keycodes.js';

const root = document.getElementById('app');

const app = {
  session: null,
  tab: 'keymap',
  layer: 0,
  group: 'letters',
  selected: new Set(),
  kv: null,
  panel: null,
  busy: 0,
  bar: null,
};

let queue = Promise.resolve();

// ---------------------------------------------------------------- helpers

function setBusy(on) {
  app.busy += on ? 1 : -1;
  app.bar?.classList.toggle('on', app.busy > 0);
}

/** Runs writes one at a time and reports errors as toasts. */
function run(fn, okMessage) {
  const p = queue.then(async () => {
    setBusy(true);
    try {
      await fn();
      if (okMessage) toast(okMessage);
    } catch (err) {
      console.error(err);
      toast(`${t('failed')}: ${err.message || err}`, 'err');
    } finally {
      setBusy(false);
      refresh();
    }
  });
  queue = p.catch(() => {});
  return p;
}

const selectedKeys = () => app.session.keys.filter((k) => app.selected.has(k.id));
const mmText = (v) => `${v.toFixed(2)}`;

function progressOverlay(text) {
  const bar = h('i');
  const el = h('div', { class: 'overlay' }, h('div', { class: 'overlay-card' }, h('div', { class: 'spinner' }), h('p', null, text), h('div', { class: 'progress' }, bar)));
  document.body.append(el);
  return {
    set: (p) => (bar.style.width = `${Math.round(p * 100)}%`),
    close: () => el.remove(),
  };
}

// ---------------------------------------------------------------- connect screen

async function renderConnect(error) {
  app.session = null;
  clear(root);
  const known = await getAuthorizedDevices();
  const supported = hidSupported();

  const list = known.length
    ? h(
        'div',
        { class: 'known' },
        h('p', { class: 'muted small' }, t('reconnect')),
        known.map((d) =>
          h('button', { class: 'btn ghost wide', onclick: () => connect(d) }, icon('usb', 18), h('span', null, d.productName || 'Keyboard')),
        ),
      )
    : null;

  root.append(
    h(
      'div',
      { class: 'connect' },
      h(
        'div',
        { class: 'connect-card' },
        h('div', { class: 'wordmark big' }, t('appName')),
        h('h1', null, t('connectTitle')),
        h('p', { class: 'muted' }, t('connectText')),
        !supported ? h('p', { class: 'notice err' }, t('noHid')) : null,
        error ? h('p', { class: 'notice err' }, `${t('connectFail')}: ${error}`) : null,
        h('button', { class: 'btn primary wide', disabled: !supported, onclick: onConnectClick }, icon('plug', 18), t('connectBtn')),
        list,
        h('button', { class: 'btn ghost wide', onclick: () => startDemo() }, t('demoBtn')),
        h('p', { class: 'muted small' }, t('demoHint')),
        langSwitch(),
      ),
      h('p', { class: 'foot muted small' }, t('unofficial') + ' · ' + t('footer')),
    ),
  );
}

async function onConnectClick() {
  try {
    const dev = await requestDevice();
    if (dev) await connect(dev);
  } catch (e) {
    renderConnect(e.message);
  }
}

async function connect(device) {
  const ov = progressOverlay(t('connecting'));
  const transport = new HidTransport(device);
  try {
    await transport.open();
    const session = new Session(transport);
    await session.load((p) => ov.set(p));
    if (session.kb.bootMode) throw new Error(t('bootMode'));
    start(session);
  } catch (e) {
    console.error(e);
    await transport.close();
    renderConnect(e.message || String(e));
  } finally {
    ov.close();
  }
}

async function startDemo() {
  const ov = progressOverlay(t('connecting'));
  try {
    const session = new Session(new MockTransport(), { demo: true });
    await session.load((p) => ov.set(p));
    start(session);
  } finally {
    ov.close();
  }
}

if (hidSupported()) {
  navigator.hid.addEventListener('disconnect', (e) => {
    const tr = app.session?.transport;
    if (tr && tr.device === e.device) {
      toast(t('disconnected'), 'err');
      tr.close();
      renderConnect();
    }
  });
}

function langSwitch() {
  return h(
    'div',
    { class: 'lang' },
    segmented({
      options: [
        { value: 'en', label: 'EN' },
        { value: 'vi', label: 'VI' },
      ],
      value: getLang(),
      onChange: (v) => {
        setLang(v);
        app.session ? renderShell() : renderConnect();
      },
    }),
  );
}

// ---------------------------------------------------------------- main shell

function start(session) {
  app.session = session;
  app.selected = new Set();
  app.layer = 0;
  app.tab = 'keymap';
  renderShell();
}

async function disconnect() {
  const s = app.session;
  app.session = null;
  await s?.transport.close?.();
  renderConnect();
}

function renderShell() {
  const s = app.session;
  clear(root);
  app.bar = h('div', { class: 'busy-bar' });

  app.kv = createKeyboardView({
    onPick: (id, { additive }) => {
      if (additive) app.selected.has(id) ? app.selected.delete(id) : app.selected.add(id);
      else if (app.selected.size === 1 && app.selected.has(id)) app.selected.clear();
      else app.selected = new Set([id]);
      refresh();
    },
    onDouble: (id) => {
      const key = s.keys.find((k) => k.id === id);
      const same = (k) => {
        if (app.tab === 'actuation') {
          const a = s.perf.get(k.id);
          const b = s.perf.get(id);
          return !!a && !!b && ['mode', 'normalPress', 'normalRelease', 'rtFirstTouch', 'rtPress', 'rtRelease', 'pressDeadStroke', 'releaseDeadStroke'].every((f) => Math.abs(a[f] - b[f]) < 1e-6);
        }
        return s.codeAt(app.layer, k) === s.codeAt(app.layer, key);
      };
      app.selected = new Set(s.keys.filter(same).map((k) => k.id));
      refresh();
    },
    onMarquee: (ids, additive) => {
      const usable = ids.filter((id) => app.tab !== 'actuation' || s.perf.get(id));
      app.selected = additive ? new Set([...app.selected, ...usable]) : new Set(usable);
      refresh();
    },
  });
  app.kv.setKeys(s.keys);
  app.panel = h('section', { class: 'panel' });

  const tabs = [
    ['keymap', 'keyboard', 'tabKeymap'],
    ['actuation', 'actuation', 'tabActuation'],
    ['lighting', 'light', 'tabLighting'],
    ['device', 'device', 'tabDevice'],
  ];

  root.append(
    app.bar,
    h(
      'div',
      { class: 'shell' },
      h(
        'header',
        { class: 'top' },
        h('div', { class: 'wordmark' }, t('appName')),
        profileTabs(),
        h(
          'div',
          { class: 'top-right' },
          h('span', { class: 'device-name' }, s.name),
          s.demo ? h('span', { class: 'badge' }, t('demoBadge')) : null,
          h('span', { class: 'muted' }, `FW ${s.kb.info.appVersion}`),
          langSwitch(),
          h('button', { class: 'link', onclick: disconnect }, t('disconnect')),
        ),
      ),
      h(
        'div',
        { class: 'body' },
        h(
          'nav',
          { class: 'rail', 'aria-label': 'Sections' },
          tabs.map(([id, ic, label]) =>
            h(
              'button',
              {
                class: 'rail-btn' + (app.tab === id ? ' on' : ''),
                dataset: { tab: id },
                onclick: () => {
                  app.tab = id;
                  if (id === 'actuation') app.selected = new Set([...app.selected].filter((k) => s.perf.get(k)));
                  document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
                  refresh();
                },
              },
              icon(ic, 22),
              h('span', null, t(label)),
            ),
          ),
        ),
        h('main', { class: 'main' }, h('section', { class: 'stage' }, toolbar(), app.kv.el), app.panel),
      ),
    ),
  );
  refresh();
}
function profileTabs() {
  const s = app.session;
  const box = h('div', { class: 'profiles', role: 'tablist', 'aria-label': t('profile') });
  for (let i = 0; i < s.profiles.total; i++) {
    const name = s.profiles.names[i] || `${t('profile')} ${i + 1}`;
    box.append(
      h(
        'button',
        {
          role: 'tab',
          class: 'profile' + (i === s.profiles.current ? ' on' : ''),
          'aria-selected': i === s.profiles.current ? 'true' : 'false',
          onclick: () => switchProfile(i),
        },
        h('span', { class: 'pnum' }, i + 1),
        name,
      ),
    );
  }
  return box;
}

function switchProfile(i) {
  const s = app.session;
  if (i === s.profiles.current) return;
  run(async () => {
    const ov = progressOverlay(t('loadingKeys'));
    try {
      await s.switchProfile(i, (p) => ov.set(p));
    } finally {
      ov.close();
    }
    app.selected = new Set();
    app.layer = 0;
    app.kv.setKeys(s.keys);
    document.querySelector('.profiles')?.replaceWith(profileTabs());
  });
}

function toolbar() {
  const s = app.session;
  const sel = (fn) => () => {
    app.selected = new Set(fn());
    refresh();
  };
  const usable = (k) => (app.tab === 'actuation' ? s.perf.get(k.id) : s.codeAt(0, k) > 0 || app.tab === 'keymap');
  return h(
    'div',
    { class: 'toolbar' },
    h('div', { class: 'tool-group' }, h('span', { class: 'muted small', id: 'sel-count' }, ''), [
      h('button', { class: 'btn small ghost', onclick: sel(() => s.keys.filter(usable).map((k) => k.id)) }, t('selectAll')),
      h('button', { class: 'btn small ghost', onclick: sel(() => []) }, t('selectNone')),
      h('button', { class: 'btn small ghost', onclick: sel(() => s.keys.filter(usable).filter((k) => !app.selected.has(k.id)).map((k) => k.id)) }, t('selectInvert')),
      h('button', { class: 'btn small ghost', onclick: sel(() => s.keys.filter((k) => [26, 4, 22, 7].includes(s.codeAt(0, k)) && usable(k)).map((k) => k.id)) }, t('selectWasd')),
    ]),
    h('div', { class: 'tool-group', id: 'layer-box' }),
  );
}

// ---------------------------------------------------------------- refresh

function refresh() {
  const s = app.session;
  if (!s || !app.kv) return;
  const tab = app.tab;
  const layer = tab === 'keymap' ? app.layer : 0;

  app.kv.render((k) => {
    const code = s.codeAt(layer, k);
    const base = { label: keyLabel(code), title: keyLongName(code) };
    if (tab === 'actuation') {
      const p = s.perf.get(k.id);
      if (!p) return { ...base, off: true, title: t('keyUnavailable') };
      const rt = p.mode !== 0;
      const max = s.travelMax(k);
      const v = rt ? p.rtFirstTouch : p.normalPress;
      return { ...base, sub: mmText(v), fill: v / max, rt };
    }
    if (tab === 'keymap') return { ...base, off: code === 0 };
    return { ...base, off: code === 0 };
  }, ['keymap', 'actuation'].includes(tab) ? app.selected : new Set());

  document.querySelector('.toolbar')?.classList.toggle('hidden', !['keymap', 'actuation'].includes(tab));
  const count = document.getElementById('sel-count');
  if (count) count.textContent = app.selected.size ? t('selected', app.selected.size) : '';
  renderLayerBox();
  renderPanel();
}

function renderLayerBox() {
  const box = document.getElementById('layer-box');
  if (!box) return;
  clear(box);
  if (app.tab !== 'keymap') return;
  box.append(
    h('span', { class: 'muted small' }, t('layer')),
    segmented({
      options: Array.from({ length: LAYERS }, (_, i) => ({ value: i, label: i === 0 ? t('layerBase') : t('layerFn', i) })),
      value: app.layer,
      onChange: (v) =>
        run(async () => {
          await app.session.ensureLayer(v);
          app.layer = v;
        }),
    }),
  );
}

function renderPanel() {
  clear(app.panel);
  const builders = { keymap: keymapPanel, actuation: actuationPanel, lighting: lightingPanel, device: devicePanel };
  app.panel.append(builders[app.tab]());
}

const card = (title, ...body) => h('div', { class: 'card' }, title ? h('h3', null, title) : null, body);

// ---------------------------------------------------------------- keymap panel

function keymapPanel() {
  const s = app.session;
  const keys = selectedKeys();
  const first = keys[0];
  const cur = first ? s.codeAt(app.layer, first) : null;
  const disabled = keys.length === 0;

  const apply = (code) => run(() => s.setCode(app.layer, selectedKeys(), code), t('saved'));

  const raw = h('input', { class: 'text', placeholder: '0x0004', maxlength: 6, disabled, 'aria-label': t('rawCode') });
  const applyRaw = () => {
    const v = Number.parseInt(raw.value.trim().replace(/^0x/i, ''), 16);
    if (Number.isInteger(v) && v >= 0 && v <= 0xffff) apply(v);
    else toast(t('failed'), 'err');
  };
  raw.addEventListener('keydown', (e) => e.key === 'Enter' && applyRaw());

  const group = KEY_GROUPS.find((g) => g.id === app.group) || KEY_GROUPS[0];

  return h(
    'div',
    { class: 'panel-grid keymap' },
    card(
      null,
      h(
        'div',
        { class: 'binding' },
        h('div', { class: 'binding-cap' }, first ? keyLabel(cur) || '∅' : '–'),
        h('div', null, h('b', null, first ? keyLongName(cur) : t('noSelection')), h('p', { class: 'muted small' }, first ? `${t('current')}${keys.length > 1 ? ` (${t('selected', keys.length)})` : ''} · 0x${cur.toString(16).toUpperCase().padStart(4, '0')}` : t('keymapHelp'))),
      ),
      h('div', { class: 'row' }, h('button', { class: 'btn small', disabled, onclick: () => apply(0) }, t('disableKey')), h('button', { class: 'btn small', disabled, onclick: () => run(() => s.resetCodes(app.layer, selectedKeys()), t('saved')) }, t('resetKey'))),
      h('div', { class: 'row raw' }, h('label', { class: 'muted small' }, t('rawCode')), raw, h('button', { class: 'btn small', disabled, onclick: applyRaw }, t('apply'))),
    ),
    card(
      null,
      h(
        'div',
        { class: 'chips' },
        KEY_GROUPS.map((g) =>
          h(
            'button',
            {
              class: 'chip' + (g.id === group.id ? ' on' : ''),
              onclick: () => {
                app.group = g.id;
                renderPanel();
              },
            },
            g.name,
          ),
        ),
      ),
      h(
        'div',
        { class: 'codes' },
        group.codes.map((c) => h('button', { class: 'code' + (c === cur ? ' on' : ''), title: keyLongName(c), disabled, onclick: () => apply(c) }, keyLabel(c))),
      ),
    ),
  );
}

// ---------------------------------------------------------------- actuation panel

const MODE_NORMAL = 0;

function perfValues(field, keys) {
  const s = app.session;
  const vals = keys.map((k) => s.perf.get(k.id)?.[field]).filter((v) => v !== undefined);
  const mixed = vals.some((v) => Math.abs(v - vals[0]) > 1e-6);
  return { value: vals[0] ?? 0, mixed };
}

function actuationPanel() {
  const s = app.session;
  const keys = selectedKeys().filter((k) => s.perf.get(k.id));
  const has = keys.length > 0;
  const step = s.kb.rtStep || 0.01;
  const max = has ? Math.min(...keys.map((k) => s.travelMax(k))) : 4;
  const mode = has ? perfValues('mode', keys) : { value: 0, mixed: false };
  const isRt = has && !mode.mixed && mode.value !== MODE_NORMAL;
  const isNormal = has && !mode.mixed && mode.value === MODE_NORMAL;

  const commit = (patch) => run(() => s.updatePerf(selectedKeys(), patch), t('saved'));

  const field = (label, name, min = step) => {
    const v = has ? perfValues(name, keys) : { value: 0, mixed: false };
    const el = slider({
      label,
      min,
      max,
      step,
      value: Math.max(min, v.value),
      unit: t('mm'),
      disabled: !has,
      onChange: (val) => commit({ [name]: val }),
    });
    if (v.mixed) el.set({ value: Math.max(min, v.value), isMixed: true, isDisabled: !has });
    return el;
  };

  const modeOptions = [
    { value: 0, label: t('rtOff') },
    { value: 1, label: t('rtOn') },
  ];
  if (s.kb.versionAtLeast('1.3.0.0')) modeOptions.push({ value: 2, label: t('rtContinuous') });

  const modeSeg = segmented({ options: modeOptions, value: mode.mixed ? -1 : mode.value, disabled: !has, onChange: (v) => commit({ mode: v }) });

  return h(
    'div',
    { class: 'panel-grid actuation' },
    card(
      t('rapidTrigger'),
      modeSeg,
      h('p', { class: 'muted small' }, has ? t('actuationHelp') : t('noSelection')),
      has && mode.mixed ? h('p', { class: 'notice' }, t('mixed')) : null,
    ),
    card(t('actuationPoint'), !has || isNormal || mode.mixed ? [field(t('actuationPoint'), 'normalPress'), field(t('releasePoint'), 'normalRelease')] : [field(t('rtStart'), 'rtFirstTouch'), field(t('rtPress'), 'rtPress'), field(t('rtRelease'), 'rtRelease')]),
    isRt ? card(null, field(t('topDead'), 'pressDeadStroke', 0), field(t('bottomDead'), 'releaseDeadStroke', 0)) : null,
  );
}

// ---------------------------------------------------------------- lighting panel

const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('');
const parseHex = (v) => ({ r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) });

function lightingPanel() {
  const s = app.session;
  const L = s.lighting;
  if (!L) return card(t('tabLighting'), h('p', { class: 'muted' }, t('failed')));
  const onValue = s.kb.doubleLighting ? 3 : 1;
  const send = debounce((patch) => run(() => s.updateLighting(patch)), 120);
  const count = s.kb.lightingEffectCount;

  const effects = h(
    'div',
    { class: 'effects' },
    Array.from({ length: count }, (_, i) =>
      h(
        'button',
        {
          class: 'effect' + (L.mode === i ? ' on' : ''),
          onclick: () => {
            run(() => s.updateLighting({ mode: i }));
          },
        },
        t('effectN', i + 1),
      ),
    ),
  );

  const palette = h(
    'div',
    { class: 'palette' },
    s.palette.map((c, i) => {
      const input = h('input', { type: 'color', value: hex(c), 'aria-label': `${t('palette')} ${i + 1}` });
      const push = debounce(() => {
        const next = s.palette.map((x, j) => (j === i ? { ...x, ...parseHex(input.value) } : x));
        run(() => s.updatePalette(next));
      }, 200);
      input.addEventListener('input', push);
      return h(
        'label',
        { class: 'swatch' + (L.selectStaticColor === i ? ' on' : ''), style: { '--c': hex(c) } },
        input,
        h(
          'button',
          {
            type: 'button',
            class: 'pick',
            title: t('palette'),
            onclick: (e) => {
              e.preventDefault();
              run(() => s.updateLighting({ selectStaticColor: i }));
            },
          },
          i + 1,
        ),
      );
    }),
  );

  return h(
    'div',
    { class: 'panel-grid lighting' },
    card(
      t('tabLighting'),
      toggle({ label: t('lightOn'), checked: L.open !== 0, onChange: (v) => run(() => s.updateLighting({ open: v ? onValue : 0 })) }),
      slider({ label: t('brightness'), min: 0, max: 100, step: 1, value: L.luminance, unit: '%', onChange: (v) => send({ luminance: v }) }),
      slider({ label: t('speed'), min: 0, max: 100, step: 1, value: L.speed, unit: '%', onChange: (v) => send({ speed: v }) }),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, t('direction'))), segmented({ options: [{ value: 0, label: t('forward') }, { value: 1, label: t('backward') }], value: L.direction, onChange: (v) => run(() => s.updateLighting({ direction: v })) })),
    ),
    card(t('effect'), count ? effects : h('p', { class: 'muted' }, '–')),
    card(t('palette'), palette, h('p', { class: 'muted small' }, t('paletteHelp'))),
  );
}

// ---------------------------------------------------------------- device panel

function devicePanel() {
  const s = app.session;
  const info = s.kb.info;
  const idx = s.profiles.current;
  const nameInput = h('input', { class: 'text', value: s.profiles.names[idx] || '', maxlength: 24, 'aria-label': t('profileName') });
  const saveName = () =>
    run(async () => {
      await s.renameProfile(idx, nameInput.value.trim());
      document.querySelector('.profiles')?.replaceWith(profileTabs());
    }, t('saved'));
  nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && saveName());

  const rows = (pairs) => h('dl', { class: 'info' }, pairs.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  const hexId = (n) => n.toString(16).toUpperCase().padStart(4, '0');

  const rateOptions = (s.reportRates.length ? s.reportRates : Object.keys(REPORT_RATES).map(Number)).map((v) => ({ value: v, label: REPORT_RATES[v] || `#${v}` }));

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden' });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (f) await importFile(f);
  });

  return h(
    'div',
    { class: 'panel-grid device' },
    card(
      t('deviceInfo'),
      rows([
        [t('model'), s.name],
        ['VID : PID', `${hexId(s.transport.vendorId)} : ${hexId(s.transport.productId)}`],
        [t('firmware'), info.appVersion],
        [t('protocol'), s.kb.versionString],
        [t('pcb'), info.pcbVersion],
        [t('serial'), info.sn],
      ]),
    ),
    card(
      t('tabDevice'),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, t('reportRate'))), select({ options: rateOptions, value: s.reportRate, onChange: (v) => run(() => s.setReportRate(Number(v)), t('saved')) })),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, t('system'))), segmented({ options: [{ value: 0, label: t('sysWin') }, { value: 1, label: t('sysMac') }], value: s.system, onChange: (v) => run(() => s.setSystem(v), t('saved')) })),
      h('div', { class: 'field' }, h('div', { class: 'field-head' }, h('span', { class: 'field-label' }, `${t('profileName')} (${idx + 1})`)), h('div', { class: 'row' }, nameInput, h('button', { class: 'btn small', onclick: saveName }, t('save')))),
    ),
    card(
      t('backup'),
      h('p', { class: 'muted small' }, t('backupHelp')),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: exportFile }, icon('download', 18), t('exportBtn')), h('button', { class: 'btn', onclick: () => fileInput.click() }, icon('upload', 18), t('importBtn')), fileInput),
    ),
  );
}

function exportFile() {
  run(async () => {
    const data = await app.session.exportProfile();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `everglide-profile-${app.session.profiles.current + 1}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, t('exported'));
}

async function importFile(file) {
  const s = app.session;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast(t('importInvalid'), 'err');
    return;
  }
  const problem = s.validateProfile(data);
  if (problem) {
    toast(problem === 'device' ? t('importWrongDevice') : t('importInvalid'), 'err');
    return;
  }
  if (!window.confirm(t('importConfirm'))) return;
  run(async () => {
    const ov = progressOverlay(t('working'));
    try {
      const n = await s.importProfile(data, (p) => ov.set(p));
      toast(t('importDone', n));
    } finally {
      ov.close();
    }
  });
}

// ---------------------------------------------------------------- global shortcuts

document.addEventListener('keydown', (e) => {
  if (!app.session || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && ['keymap', 'actuation'].includes(app.tab)) {
    e.preventDefault();
    const s = app.session;
    app.selected = new Set(s.keys.filter((k) => app.tab !== 'actuation' || s.perf.get(k.id)).map((k) => k.id));
    refresh();
  } else if (e.key === 'Escape' && app.selected.size) {
    app.selected = new Set();
    refresh();
  }
});

// ---------------------------------------------------------------- boot

setLang(getLang());

(async () => {
  const known = await getAuthorizedDevices();
  if (known.length === 1) {
    const params = new URLSearchParams(location.search);
    if (params.get('demo') === '1') return startDemo();
    return connect(known[0]);
  }
  if (new URLSearchParams(location.search).get('demo') === '1') return startDemo();
  renderConnect();
})();

