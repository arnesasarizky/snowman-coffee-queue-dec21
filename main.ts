import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// A snowman patiently queuing for the one drink that could melt him.
// Everything is drawn pixel by pixel here: no assets, no network, and the
// same bytes come out on every run.

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const C = {
  wallTop: [58, 74, 96] as RGB,
  wallBot: [38, 48, 66] as RGB,
  floor: [92, 66, 48] as RGB,
  floorLine: [74, 52, 38] as RGB,
  window: [168, 205, 232] as RGB,
  windowFrame: [30, 38, 52] as RGB,
  snowGround: [238, 246, 252] as RGB,
  counter: [122, 82, 54] as RGB,
  counterTop: [168, 120, 78] as RGB,
  counterFront: [96, 63, 40] as RGB,
  menu: [26, 30, 38] as RGB,
  chalk: [232, 238, 240] as RGB,
  lamp: [255, 196, 96] as RGB,
  lampGlow: [255, 224, 150] as RGB,
  snow: [250, 252, 255] as RGB,
  snowShade: [205, 224, 242] as RGB,
  snowDeep: [168, 196, 226] as RGB,
  coal: [24, 26, 32] as RGB,
  carrot: [240, 120, 40] as RGB,
  scarf: [196, 48, 56] as RGB,
  scarfDark: [158, 34, 44] as RGB,
  stick: [96, 64, 40] as RGB,
  puddle: [140, 190, 226] as RGB,
  cup: [246, 244, 238] as RGB,
  sleeve: [176, 124, 76] as RGB,
  steam: [225, 236, 245] as RGB,
  skin: [232, 188, 152] as RGB,
  coatA: [72, 96, 140] as RGB,
  coatB: [120, 72, 96] as RGB,
  coatC: [64, 116, 92] as RGB,
  pants: [44, 48, 60] as RGB,
  hair: [52, 38, 30] as RGB,
  blush: [244, 160, 150] as RGB,
  sign: [196, 48, 56] as RGB,
  plant: [58, 128, 84] as RGB,
  pot: [160, 92, 60] as RGB,
};

function set(x: number, y: number, c: RGB) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}

function blend(x: number, y: number, c: RGB, a: number) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = Math.round(px[i] * (1 - a) + c[0] * a);
  px[i + 1] = Math.round(px[i + 1] * (1 - a) + c[1] * a);
  px[i + 2] = Math.round(px[i + 2] * (1 - a) + c[2] * a);
}

function rect(x0: number, y0: number, x1: number, y1: number, c: RGB) {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) set(x, y, c);
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) set(x, y, c);
    }
}

function circle(cx: number, cy: number, r: number, c: RGB) {
  ellipse(cx, cy, r, r, c);
}

function ring(cx: number, cy: number, r: number, w: number, c: RGB) {
  for (let y = Math.floor(cy - r - w); y <= cy + r + w; y++)
    for (let x = Math.floor(cx - r - w); x <= cx + r + w; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r) <= w / 2) set(x, y, c);
    }
}

function thickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    circle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w / 2, c);
  }
}

function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB) {
  const minX = Math.floor(Math.min(x0, x1, x2));
  const maxX = Math.ceil(Math.max(x0, x1, x2));
  const minY = Math.floor(Math.min(y0, y1, y2));
  const maxY = Math.ceil(Math.max(y0, y1, y2));
  const area = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) {
      const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / area;
      const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / area;
      if (a >= 0 && b >= 0 && a + b <= 1) set(x, y, c);
    }
}

// tiny 3x5 block letters for the cafe sign and menu
const FONT: Record<string, string[]> = {
  A: ["010", "101", "111", "101", "101"],
  C: ["011", "100", "100", "100", "011"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  W: ["101", "101", "111", "111", "101"],
  " ": ["000", "000", "000", "000", "000"],
  "!": ["010", "010", "010", "000", "010"],
};

function text(s: string, x: number, y: number, scale: number, c: RGB) {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const glyph = FONT[ch] || FONT[" "];
    for (let r = 0; r < 5; r++)
      for (let col = 0; col < 3; col++)
        if (glyph[r][col] === "1")
          rect(cx + col * scale, y + r * scale, cx + (col + 1) * scale, y + (r + 1) * scale, c);
    cx += 4 * scale;
  }
  return cx - x;
}

function steamCurl(x: number, y: number, h: number) {
  for (let i = 0; i < h; i++) {
    const t = i / h;
    const sx = x + Math.sin(t * 9) * 9 * (0.4 + t);
    circle(sx, y - i, 3 + t * 5, C.steam);
  }
}

function coffeeCup(x: number, y: number, s: number, withSteam: boolean) {
  // tapered takeaway cup, lid, cardboard sleeve
  for (let r = 0; r < 54 * s; r++) {
    const t = r / (54 * s);
    const half = (17 - 5 * t) * s;
    rect(Math.round(x - half), Math.round(y + r), Math.round(x + half), Math.round(y + r + 1), C.cup);
  }
  rect(Math.round(x - 18 * s), Math.round(y - 7 * s), Math.round(x + 18 * s), Math.round(y), C.sleeve);
  rect(Math.round(x - 15 * s), Math.round(y + 16 * s), Math.round(x + 15 * s), Math.round(y + 38 * s), C.sleeve);
  circle(x, y + 27 * s, 6 * s, C.sign);
  if (withSteam) steamCurl(x, y - 16 * s, 52 * s);
}

function person(x: number, ground: number, coat: RGB, flip: boolean, cupInHand: boolean) {
  const d = flip ? -1 : 1;
  // legs and shoes
  rect(x - 20, ground - 118, x - 4, ground - 8, C.pants);
  rect(x + 6, ground - 118, x + 22, ground - 8, C.pants);
  ellipse(x - 12, ground - 6, 17, 8, C.coal);
  ellipse(x + 16, ground - 6, 17, 8, C.coal);
  // coat body, slightly tapered
  for (let r = 0; r < 150; r++) {
    const t = r / 150;
    const half = 34 + 14 * t;
    rect(Math.round(x - half), ground - 268 + r, Math.round(x + half), ground - 267 + r, coat);
  }
  rect(x - 48, ground - 132, x + 48, ground - 118, C.coal);
  // head, hair, beanie
  circle(x, ground - 306, 34, C.skin);
  ellipse(x, ground - 330, 36, 22, C.hair);
  rect(x - 37, ground - 338, x + 37, ground - 320, C.scarf);
  circle(x, ground - 344, 11, C.snow);
  // one visible eye looking toward the counter
  circle(x + 14 * d, ground - 304, 4, C.coal);
  ellipse(x + 24 * d, ground - 290, 8, 5, C.blush);
  // arm reaching forward, holding a steaming cup
  thickLine(x + 26 * d, ground - 238, x + 74 * d, ground - 196, 20, coat);
  circle(x + 78 * d, ground - 194, 11, C.skin);
  if (cupInHand) coffeeCup(x + 88 * d, ground - 238, 0.92, true);
}

// ---- room ----
for (let y = 0; y < 800; y++) {
  const t = y / 800;
  const c: RGB = [
    Math.round(C.wallTop[0] + (C.wallBot[0] - C.wallTop[0]) * t),
    Math.round(C.wallTop[1] + (C.wallBot[1] - C.wallTop[1]) * t),
    Math.round(C.wallTop[2] + (C.wallBot[2] - C.wallTop[2]) * t),
  ];
  rect(0, y, W, y + 1, c);
}
rect(0, 800, W, H, C.floor);
for (let i = 0; i < 9; i++) rect(0, 812 + i * 26, W, 815 + i * 26, C.floorLine);
for (let i = -6; i < 14; i++) thickLine(i * 110, 1024, i * 110 + 190, 800, 3, C.floorLine);

// window with falling snow, top left
rect(56, 70, 392, 430, C.windowFrame);
rect(72, 86, 376, 414, C.window);
ellipse(224, 420, 170, 62, C.snowGround);
rect(72, 368, 376, 414, C.snowGround);
rect(56, 414, 392, 430, C.windowFrame);
rect(56, 70, 72, 430, C.windowFrame);
rect(376, 70, 392, 430, C.windowFrame);
circle(120, 330, 34, C.snow);
circle(120, 288, 24, C.snow);
circle(112, 284, 3, C.coal);
circle(128, 284, 3, C.coal);
triangle(120, 290, 150, 296, 120, 300, C.carrot);
rect(216, 86, 232, 414, C.windowFrame);
rect(72, 240, 376, 254, C.windowFrame);
let seed = 1234567;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
for (let i = 0; i < 130; i++) circle(80 + rand() * 288, 94 + rand() * 310, 2 + rand() * 3, C.snow);

// hanging lamps
for (const lx of [520, 720, 910]) {
  rect(lx - 2, 0, lx + 2, 96, C.coal);
  triangle(lx - 46, 140, lx + 46, 140, lx, 92, C.coal);
  circle(lx, 148, 17, C.lamp);
  for (let r = 60; r > 20; r -= 8) {
    for (let a = 0; a < Math.PI * 2; a += 0.05)
      blend(Math.round(lx + Math.cos(a) * r), Math.round(150 + Math.sin(a) * r * 0.7), C.lampGlow, 0.05);
  }
}

// menu board and sign over the counter
rect(596, 196, 988, 408, C.windowFrame);
rect(610, 210, 974, 394, C.menu);
text("HOT COFFEE", 640, 232, 9, C.lamp);
rect(640, 292, 944, 296, C.chalk);
text("LATTE", 640, 312, 6, C.chalk);
text("MOCHA", 640, 352, 6, C.chalk);
coffeeCup(918, 318, 0.8, true);
rect(462, 120, 586, 196, C.sign);
text("CAFE", 478, 142, 7, C.snow);

// counter on the right
rect(700, 560, 1024, 596, C.counterTop);
rect(716, 596, 1024, 880, C.counterFront);
for (let i = 0; i < 5; i++) rect(748 + i * 56, 620, 756 + i * 56, 856, C.counter);
rect(716, 860, 1024, 884, C.coal);
// espresso machine and cups on the counter
rect(872, 452, 1006, 560, C.coal);
rect(886, 466, 992, 516, C.snowShade);
rect(922, 516, 956, 540, C.coal);
circle(904, 486, 8, C.sign);
circle(974, 486, 8, C.plant);
coffeeCup(800, 502, 1.05, true);
coffeeCup(748, 512, 0.9, true);
// barista peeking over the counter
circle(828, 470, 30, C.skin);
ellipse(828, 446, 32, 18, C.hair);
rect(796, 494, 860, 562, C.coatC);
circle(818, 468, 4, C.coal);
circle(840, 468, 4, C.coal);
thickLine(814, 486, 842, 486, 4, C.coal);

// plant in the corner
rect(36, 856, 112, 940, C.pot);
rect(28, 842, 120, 862, C.pot);
for (const [lx, ly] of [[74, 760], [44, 792], [106, 792], [58, 724], [92, 724]] as const)
  ellipse(lx, ly, 17, 42, C.plant);

// queue rope guiding everyone toward the counter
for (const pxPost of [150, 430]) {
  rect(pxPost - 5, 760, pxPost + 5, 946, C.coal);
  circle(pxPost, 752, 12, C.lamp);
  ellipse(pxPost, 950, 34, 9, C.coal);
}
for (let i = 0; i <= 100; i++) {
  const t = i / 100;
  const x = 150 + 280 * t;
  const y = 762 + Math.sin(t * Math.PI) * 44;
  circle(x, y, 7, C.scarf);
}

// people ahead of and behind the snowman in line
person(648, 952, C.coatA, false, true);
person(196, 966, C.coatB, false, false);

// ---- the snowman, third in line, waiting politely ----
const sx = 432;
const ground = 962;
// his own melt puddle, growing while he waits
ellipse(sx, ground + 6, 168, 30, C.puddle);
ellipse(sx - 120, ground + 16, 52, 13, C.puddle);
ellipse(sx + 132, ground + 14, 44, 11, C.puddle);
ellipse(sx + 40, ground + 2, 90, 16, C.window);
// body: three stacked spheres with shaded sides
ellipse(sx, ground - 104, 128, 108, C.snow);
ellipse(sx + 62, ground - 84, 62, 84, C.snowShade);
ellipse(sx, ground - 292, 96, 88, C.snow);
ellipse(sx + 46, ground - 274, 48, 66, C.snowShade);
circle(sx, ground - 448, 72, C.snow);
ellipse(sx + 34, ground - 430, 36, 54, C.snowShade);
// coal buttons
circle(sx, ground - 322, 9, C.coal);
circle(sx, ground - 278, 9, C.coal);
circle(sx, ground - 234, 9, C.coal);
// scarf, trailing behind him
rect(sx - 64, ground - 392, sx + 64, ground - 356, C.scarf);
for (let i = 0; i < 6; i++) rect(sx - 64 + i * 22, ground - 392, sx - 54 + i * 22, ground - 356, C.scarfDark);
for (let r = 0; r < 120; r++) {
  const t = r / 120;
  const x = sx - 58 - Math.sin(t * 4) * 16 - t * 26;
  rect(Math.round(x), ground - 362 + r, Math.round(x + 34), ground - 361 + r, r % 24 < 12 ? C.scarf : C.scarfDark);
}
for (let i = 0; i < 5; i++) rect(sx - 104 + i * 8, ground - 244, sx - 100 + i * 8, ground - 222, C.scarf);
// twig arms: one holding his empty cup out hopefully, one at his side
thickLine(sx + 78, ground - 318, sx + 178, ground - 268, 13, C.stick);
thickLine(sx + 150, ground - 282, sx + 196, ground - 316, 8, C.stick);
thickLine(sx + 158, ground - 278, sx + 208, ground - 262, 8, C.stick);
thickLine(sx - 80, ground - 312, sx - 168, ground - 238, 13, C.stick);
thickLine(sx - 140, ground - 262, sx - 188, ground - 292, 8, C.stick);
// the empty cup he brought, held high and hopeful, no steam yet
coffeeCup(sx + 196, ground - 396, 1.12, false);
// face: hopeful eyes fixed on the counter, carrot nose, patient smile
circle(sx + 26, ground - 466, 8, C.coal);
circle(sx - 22, ground - 466, 8, C.coal);
circle(sx + 29, ground - 469, 3, C.snow);
circle(sx - 19, ground - 469, 3, C.snow);
thickLine(sx + 12, ground - 488, sx + 42, ground - 482, 6, C.coal);
thickLine(sx - 38, ground - 482, sx - 10, ground - 488, 6, C.coal);
triangle(sx + 2, ground - 452, sx + 92, ground - 438, sx + 2, ground - 430, C.carrot);
for (let i = 0; i <= 20; i++) {
  const t = i / 20;
  const a = Math.PI * (0.15 + 0.55 * t);
  circle(sx + Math.cos(a) * 34, ground - 436 + Math.sin(a) * 22, 4, C.coal);
}
ellipse(sx - 48, ground - 428, 15, 9, C.blush);
ellipse(sx + 52, ground - 420, 13, 8, C.blush);
// a drip running down his cheek: the wait is costing him
ellipse(sx + 58, ground - 392, 7, 16, C.puddle);
circle(sx + 58, ground - 368, 6, C.puddle);
// earmuffs against the cafe warmth
ring(sx, ground - 452, 74, 10, C.scarfDark);
circle(sx - 72, ground - 452, 20, C.scarf);
circle(sx + 72, ground - 452, 20, C.scarf);

// soft vignette so the queue stays the focus
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - 512, y - 500) / 760;
    if (d > 0.72) blend(x, y, [10, 12, 20], Math.min(0.34, (d - 0.72) * 0.9));
  }

// ---- PNG encoding (truecolor, no filter tricks) ----
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const ihdr = new Uint8Array(13);
const ihdrView = new DataView(ihdr.buffer);
ihdrView.setUint32(0, W);
ihdrView.setUint32(4, H);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // truecolor RGB
const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
