// 16-bit key codes used by the firmware.
//   0x0004..0x00E7  USB HID keyboard usages
//   0x20xx          consumer / media usages (0x2000 | usage)
//   0x40xx..0x4Axx  mouse functions
//   0xF1xx          keyboard functions (FN, profile switch, lighting ...)

const KB = {};
const add = (code, label, long) => {
  KB[code] = { label, long: long || label };
};

for (let i = 0; i < 26; i++) add(4 + i, String.fromCharCode(65 + i));
'1234567890'.split('').forEach((c, i) => add(30 + i, c));
add(40, 'Enter');
add(41, 'Esc', 'Escape');
add(42, 'Bksp', 'Backspace');
add(43, 'Tab');
add(44, 'Space');
add(45, '-', 'Minus');
add(46, '=', 'Equal');
add(47, '[', 'Left bracket');
add(48, ']', 'Right bracket');
add(49, '\\', 'Backslash');
add(50, '#', 'Non-US hash');
add(51, ';', 'Semicolon');
add(52, "'", 'Quote');
add(53, '`', 'Grave');
add(54, ',', 'Comma');
add(55, '.', 'Period');
add(56, '/', 'Slash');
add(57, 'Caps', 'Caps Lock');
for (let i = 0; i < 12; i++) add(58 + i, `F${i + 1}`);
add(70, 'PrtSc', 'Print Screen');
add(71, 'ScrLk', 'Scroll Lock');
add(72, 'Pause');
add(73, 'Ins', 'Insert');
add(74, 'Home');
add(75, 'PgUp', 'Page Up');
add(76, 'Del', 'Delete');
add(77, 'End');
add(78, 'PgDn', 'Page Down');
add(79, '→', 'Arrow Right');
add(80, '←', 'Arrow Left');
add(81, '↓', 'Arrow Down');
add(82, '↑', 'Arrow Up');
add(83, 'Num', 'Num Lock');
add(84, 'N /', 'Numpad /');
add(85, 'N *', 'Numpad *');
add(86, 'N -', 'Numpad -');
add(87, 'N +', 'Numpad +');
add(88, 'N Ent', 'Numpad Enter');
for (let i = 0; i < 9; i++) add(89 + i, `N ${i + 1}`, `Numpad ${i + 1}`);
add(98, 'N 0', 'Numpad 0');
add(99, 'N .', 'Numpad .');
add(100, '\\', 'Non-US backslash');
add(101, 'Menu', 'Application');
for (let i = 0; i < 12; i++) add(104 + i, `F${i + 13}`);
add(224, 'Ctrl', 'Left Ctrl');
add(225, 'Shift', 'Left Shift');
add(226, 'Alt', 'Left Alt');
add(227, 'Win', 'Left Win');
add(228, 'Ctrl', 'Right Ctrl');
add(229, 'Shift', 'Right Shift');
add(230, 'Alt', 'Right Alt');
add(231, 'Win', 'Right Win');

const MEDIA = {
  0x206f: ['Bri +', 'Brightness up'],
  0x2070: ['Bri -', 'Brightness down'],
  0x20b5: ['Next', 'Next track'],
  0x20b6: ['Prev', 'Previous track'],
  0x20b7: ['Stop', 'Stop'],
  0x20cd: ['Play', 'Play / Pause'],
  0x20e2: ['Mute', 'Mute'],
  0x20e9: ['Vol +', 'Volume up'],
  0x20ea: ['Vol -', 'Volume down'],
  0x2183: ['Music', 'Media player'],
  0x218a: ['Mail', 'Mail'],
  0x2192: ['Calc', 'Calculator'],
  0x2194: ['PC', 'My computer'],
  0x2223: ['Web', 'Browser home'],
};
for (const [c, [l, long]] of Object.entries(MEDIA)) add(Number(c), l, long);

const MOUSE = {
  0x4000: ['M Free', 'Mouse: release'],
  0x4100: ['M Left', 'Mouse left button'],
  0x4200: ['M Right', 'Mouse right button'],
  0x4300: ['M Mid', 'Mouse middle button'],
  0x4400: ['M Fwd', 'Mouse forward button'],
  0x4500: ['M Back', 'Mouse back button'],
  0x4600: ['M X-', 'Mouse move X-'],
  0x4700: ['M X+', 'Mouse move X+'],
  0x4800: ['M Y-', 'Mouse move Y-'],
  0x4900: ['M Y+', 'Mouse move Y+'],
  0x4a01: ['Wh Fwd', 'Wheel forward'],
  0x4b01: ['Wh Back', 'Wheel backward'],
};
for (const [c, [l, long]] of Object.entries(MOUSE)) add(Number(c), l, long);

const FUNC = {
  0xf100: ['FN', 'FN layer 1'],
  0xf101: ['FN2', 'FN layer 2'],
  0xf102: ['FN3', 'FN layer 3'],
  0xf103: ['FN4', 'FN layer 4'],
  0xf200: ['Reset', 'Factory reset (dangerous)'],
  0xf201: ['Win', 'Windows mode'],
  0xf202: ['Mac', 'macOS mode'],
  0xf203: ['Calib', 'Calibration'],
  0xf205: ['Prof 1', 'Switch to profile 1'],
  0xf206: ['Prof 2', 'Switch to profile 2'],
  0xf207: ['Prof 3', 'Switch to profile 3'],
  0xf208: ['Prof 4', 'Switch to profile 4'],
  0xf209: ['WinLk', 'Win key lock'],
  0xf300: ['Mode', 'Lighting effect'],
  0xf301: ['Color', 'Lighting color'],
  0xf302: ['Bri +', 'Lighting brightness +'],
  0xf303: ['Bri -', 'Lighting brightness -'],
  0xf304: ['Spd +', 'Lighting speed +'],
  0xf305: ['Spd -', 'Lighting speed -'],
  0xf306: ['L Prev', 'Lighting previous effect'],
  0xf307: ['Light', 'Lighting on / off'],
  0xf308: ['Dir', 'Lighting direction'],
};
for (const [c, [l, long]] of Object.entries(FUNC)) add(Number(c), l, long);
export function keyLabel(code) {
  if (code === 0) return '';
  const k = KB[code];
  if (k) return k.label;
  return '0x' + code.toString(16).toUpperCase().padStart(4, '0');
}

export function keyLongName(code) {
  if (code === 0) return 'Disabled';
  const k = KB[code];
  return k ? k.long : 'Raw code 0x' + code.toString(16).toUpperCase().padStart(4, '0');
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const only = (arr) => arr.filter((c) => KB[c]);

export const KEY_GROUPS = [
  { id: 'letters', name: 'Letters', codes: range(4, 29) },
  { id: 'numbers', name: 'Numbers', codes: range(30, 39) },
  { id: 'punct', name: 'Symbols', codes: [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 100] },
  { id: 'edit', name: 'Editing', codes: [40, 41, 42, 43, 44, 57, 73, 76, 101] },
  { id: 'nav', name: 'Navigation', codes: [74, 77, 75, 78, 82, 81, 80, 79, 70, 71, 72] },
  { id: 'fkeys', name: 'F keys', codes: [...range(58, 69), ...range(104, 115)] },
  { id: 'numpad', name: 'Numpad', codes: range(83, 99) },
  { id: 'mods', name: 'Modifiers', codes: range(224, 231) },
  {
    id: 'media',
    name: 'Media',
    codes: only([0x20e2, 0x20ea, 0x20e9, 0x20cd, 0x20b6, 0x20b5, 0x20b7, 0x2192, 0x2183, 0x218a, 0x2194, 0x2223, 0x206f, 0x2070]),
  },
  {
    id: 'mouse',
    name: 'Mouse',
    codes: only([0x4100, 0x4200, 0x4300, 0x4400, 0x4500, 0x4600, 0x4700, 0x4800, 0x4900, 0x4a01, 0x4b01]),
  },
  {
    id: 'func',
    name: 'Keyboard',
    codes: only([0xf100, 0xf101, 0xf102, 0xf103, 0xf205, 0xf206, 0xf207, 0xf208, 0xf201, 0xf202, 0xf209, 0xf300, 0xf301, 0xf302, 0xf303, 0xf304, 0xf305, 0xf306, 0xf307, 0xf308]),
  },
].map((g) => ({ ...g, codes: g.codes.filter((c) => KB[c]) }));

