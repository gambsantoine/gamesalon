// Génère l'identité visuelle « Canapé Club » : favicon.svg, icônes PNG (192, 512, maskable, Apple) et og.png.
// Sans dépendance : rastérisation maison (formes arrondies, 4×4 échantillons) + encodeur PNG (zlib). Usage : node scripts/gen-icons.mjs
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "web", "public");
const DARK = "#0F0B24", LIME = "#C6FF3D", PINK = "#FF5C9D", VIOLET = "#5B3FD6", WHITE = "#FFFFFF", LAV = "#C9C0F0";

// ---- Le canapé (viewBox 64×64) : chaque pièce est précédée d'un liseré sombre pour la détacher des autres ----
const rr = (x, y, w, h, r, c) => ({ x, y, w, h, r, c });
const piece = (x, y, w, h, r, c) => [rr(x - 2, y - 2, w + 4, h + 4, r + 2, DARK), rr(x, y, w, h, r, c)];
const SOFA = [
  rr(14, 47, 5, 7, 2, LIME), rr(45, 47, 5, 7, 2, LIME), // pieds
  ...piece(13, 15, 38, 22, 9, LIME), // dossier
  ...piece(11, 32, 42, 15, 6, LIME), // assise
  ...piece(6, 27, 12, 21, 6, LIME), ...piece(46, 27, 12, 21, 6, LIME), // accoudoirs
  ...piece(22, 24, 12, 12, 4, PINK), // coussin
];
const place = (shapes, s, ox, oy) => shapes.map((f) => ({ ...f, x: f.x * s + ox, y: f.y * s + oy, w: f.w * s, h: f.h * s, r: f.r * s }));

// ---- Rastérisation ----
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const canvas = (w, h) => ({ w, h, px: new Float32Array(w * h * 4) }); // RGBA droit (non prémultiplié), 0..255

function blend(cv, x, y, c, a) {
  if (a <= 0) return;
  const i = (y * cv.w + x) * 4, da = cv.px[i + 3] / 255, oa = a + da * (1 - a);
  for (let k = 0; k < 3; k++) cv.px[i + k] = (c[k] * a + cv.px[i + k] * da * (1 - a)) / oa;
  cv.px[i + 3] = oa * 255;
}
function fill(cv, bbox, inside, color) {
  const c = rgb(color), N = 4;
  const x0 = Math.max(0, Math.floor(bbox[0])), y0 = Math.max(0, Math.floor(bbox[1])), x1 = Math.min(cv.w, Math.ceil(bbox[2])), y1 = Math.min(cv.h, Math.ceil(bbox[3]));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) if (inside(x + (sx + 0.5) / N, y + (sy + 0.5) / N)) n++;
    blend(cv, x, y, c, n / (N * N));
  }
}
const rrect = (cv, f) => fill(cv, [f.x, f.y, f.x + f.w, f.y + f.h], (px, py) => {
  const cx = Math.min(Math.max(px, f.x + f.r), f.x + f.w - f.r), cy = Math.min(Math.max(py, f.y + f.r), f.y + f.h - f.r);
  return px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h && (px - cx) ** 2 + (py - cy) ** 2 <= f.r ** 2;
}, f.c);
const circle = (cv, cx, cy, r, c) => fill(cv, [cx - r, cy - r, cx + r, cy + r], (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r, c);
const ring = (cv, cx, cy, r, w, c) => fill(cv, [cx - r, cy - r, cx + r, cy + r], (px, py) => { const d = (px - cx) ** 2 + (py - cy) ** 2; return d <= r * r && d >= (r - w) ** 2; }, c);

// ---- PNG ----
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(cv, opaque) {
  const ch = opaque ? 3 : 4, stride = cv.w * ch + 1, raw = Buffer.alloc(stride * cv.h);
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) for (let k = 0; k < ch; k++) raw[y * stride + 1 + x * ch + k] = Math.round(cv.px[(y * cv.w + x) * 4 + k]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(cv.w, 0); ihdr.writeUInt32BE(cv.h, 4); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---- Icônes carrées ----
function icon(size, { bleed, scale }) {
  const cv = canvas(size, size), k = size / 64;
  rrect(cv, rr(0, 0, size, size, bleed ? 0 : 14 * k, DARK));
  const s = k * scale, off = (size - 64 * s) / 2;
  for (const f of place(SOFA, s, off, off)) rrect(cv, f);
  return cv;
}
const files = {
  "icon-192.png": png(icon(192, { bleed: false, scale: 1 })),
  "icon-512.png": png(icon(512, { bleed: false, scale: 1 })),
  "icon-maskable-512.png": png(icon(512, { bleed: true, scale: 0.72 }), true), // zone de sécurité : 80 % au centre
  "apple-touch-icon.png": png(icon(180, { bleed: true, scale: 0.86 }), true),
};
const svg = (shapes) => shapes.map((f) => `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="${f.r}" fill="${f.c}"/>`).join("");
files["favicon.svg"] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${DARK}"/>${svg(SOFA)}</svg>\n`;

// ---- Image de partage 1200×630 (police à points 5×7) ----
const FONT = {
  C: ".###.|#...#|#....|#....|#....|#...#|.###.", A: ".###.|#...#|#...#|#####|#...#|#...#|#...#", N: "#...#|##..#|#.#.#|#..##|#...#|#...#|#...#",
  P: "####.|#...#|#...#|####.|#....|#....|#....", E: "#####|#....|#....|####.|#....|#....|#####", L: "#....|#....|#....|#....|#....|#....|#####",
  U: "#...#|#...#|#...#|#...#|#...#|#...#|.###.", B: "####.|#...#|#...#|####.|#...#|#...#|####.", J: "..###|...#.|...#.|...#.|...#.|#..#.|.##..",
  X: "#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#", T: "#####|..#..|..#..|..#..|..#..|..#..|..#..", R: "####.|#...#|#...#|####.|#.#..|#..#.|#...#",
  M: "#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#", I: "#####|..#..|..#..|..#..|..#..|..#..|#####", S: ".####|#....|#....|.###.|....#|....#|####.",
};
function text(cv, str, x, y, cell, color) {
  const dot = (cx, c, r) => rrect(cv, rr(cx + c * cell + cell * 0.08, y + r * cell + cell * 0.08, cell * 0.84, cell * 0.84, cell * 0.12, color));
  let cx = x;
  for (const ch of str) {
    if (ch === " ") { cx += 4 * cell; continue; }
    FONT[ch === "É" ? "E" : ch].split("|").forEach((row, r) => [...row].forEach((v, c) => v === "#" && dot(cx, c, r)));
    if (ch === "É") { dot(cx, 3, -2); dot(cx, 2, -1); }
    cx += 6 * cell;
  }
}
const og = canvas(1200, 630);
rrect(og, rr(0, 0, 1200, 630, 0, "#100D24"));
circle(og, 1010, 330, 330, VIOLET); circle(og, 790, 110, 46, LIME); ring(og, 900, 560, 28, 12, PINK);
const S = 3; // canapé : emprise utile ≈ 52×40 px d'origine → ≈ 156 px de large
for (const f of place(SOFA, S, 80 - 6 * S, 66 - 15 * S)) rrect(og, f);
text(og, "CANAPÉ", 80, 296, 14, WHITE);
text(og, "CLUB", 80, 424, 14, LIME);
text(og, "JEUX ENTRE AMIS", 80, 560, 6, LAV);
files["og.png"] = png(og, true);

for (const [name, data] of Object.entries(files)) writeFileSync(join(OUT, name), data);
console.log("écrit :", Object.keys(files).join(", "));
