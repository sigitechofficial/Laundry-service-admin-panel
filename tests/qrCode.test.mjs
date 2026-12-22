import test from "node:test";
import assert from "node:assert/strict";
import { encodeQr, qrCapacity, qrSvg } from "../src/shared/qrCode.js";

/*
 * The receipt QR encoder. The golden matrix below is the Dart `qr` package's
 * output (the library the apps print with) for the same text and mask; a
 * second, independent check reads every code back (format bits, unmask,
 * Reed–Solomon syndromes, byte-mode payload).
 */

const RECEIPT = "https://www.justdrycleans.com/r/2251-482913";

// Dart qr 3.0.2: QrImage.withMaskPattern(QrCode.fromData(RECEIPT, M), 3).
const GOLDEN_MASK_3 = [
  "#######.##..#.....######..#######",
  "#.....#.###...#.##..#..#..#.....#",
  "#.###.#.....###...###..#..#.###.#",
  "#.###.#.#.##......##.#.##.#.###.#",
  "#.###.#..#.#.#..###...###.#.###.#",
  "#.....#..#....###.#....#..#.....#",
  "#######.#.#.#.#.#.#.#.#.#.#######",
  "........#.#....#####..#.#........",
  "#.##.###...##.#####..#.#..#..#.##",
  "####.......####.#####.##..##.####",
  "..######..####..#.#..###...###..#",
  "...##..##...#..#.#...#####.#.#.##",
  "..###.#..##.#.#.#...#####...##...",
  "##..#..#..###.#..#..#..#.#...#.#.",
  "####.###..##.......####.#.#.#.#..",
  ".#.#.#....####.#.....######...#..",
  "..#.###...#.##....#.####.##.#.#..",
  "#####....#..##.#....#..#..#.##..#",
  ".###..#.##.....##.#.##.....##.#..",
  "#...#....##.##.#.##.#.#.#...#..#.",
  ".####.###...#.#.#.....#.##.#.##.#",
  "#.#.#....##.##.###..########.##.#",
  "...##.##.###...#..###.######...##",
  ".##.#..#.###..##....#.#...##....#",
  "#...#####..#..#..#.##.#.######..#",
  "........#......##.##.#..#...##...",
  "#######.####....####.#.##.#.#..#.",
  "#.....#.#..####.####...##...###.#",
  "#.###.#..##########...#######.#.#",
  "#.###.#.#..#.##.#..#..###..#...##",
  "#.###.#.#...##.####.########.##..",
  "#.....#.....###..##.#...#..###..#",
  "#######.#.##....##.###......#.#..",
];

const rows = (qr) => qr.modules.map((r) => r.map((b) => (b ? "#" : ".")).join(""));

// ── An independent reader ──────────────────────────────────────────────────
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const EXP = new Array(512);
const LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function isFunctionModule(ver, x, y) {
  const size = ver * 4 + 17;
  if ((x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8)) return true;
  if (x === 6 || y === 6) return true;
  if (ver >= 7 && ((x >= size - 11 && y < 6) || (y >= size - 11 && x < 6))) return true;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const pos = [6];
    for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    for (const ax of pos) {
      for (const ay of pos) {
        if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue;
        if (Math.abs(x - ax) <= 2 && Math.abs(y - ay) <= 2) return true;
      }
    }
  }
  return false;
}

function readBack(qr) {
  const { modules: m, size, version: ver } = qr;
  // Format information (first copy), BCH-checked.
  let fmt = 0;
  const coords = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  coords.forEach(([x, y], i) => {
    if (m[y][x]) fmt |= 1 << i;
  });
  const raw = fmt ^ 0x5412;
  let rem = raw >>> 10;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  assert.equal(raw & 0x3ff, rem & 0x3ff, "format BCH");
  const level = raw >>> 13;
  const mask = (raw >>> 10) & 7;
  assert.equal(level, 0, "level M");
  assert.equal(m[size - 8][8], true, "dark module");
  // Codewords in zigzag order, unmasked.
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
        if (isFunctionModule(ver, x, y)) continue;
        const hit = [
          (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
          (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, ((x * y) % 2) + ((x * y) % 3) === 0,
          (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
        ][mask];
        bits.push(m[y][x] !== hit ? 1 : 0);
      }
    }
  }
  const total = Math.floor(bits.length / 8);
  const cw = [];
  for (let i = 0; i < total; i++) cw.push(bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
  // De-interleave, check every block's syndromes are zero.
  const nb = BLOCKS[ver];
  const ecc = ECC[ver];
  const shortLen = Math.floor(total / nb);
  const numShort = nb - (total % nb);
  const blocks = Array.from({ length: nb }, (_, i) => new Array(shortLen + (i < numShort ? 0 : 1)));
  let k = 0;
  const dataShort = shortLen - ecc;
  for (let i = 0; i < dataShort + 1; i++) {
    for (let b = 0; b < nb; b++) {
      if (i === dataShort && b < numShort) continue;
      blocks[b][i] = cw[k++];
    }
  }
  for (let i = 0; i < ecc; i++) {
    for (let b = 0; b < nb; b++) {
      const at = b < numShort ? dataShort + i : dataShort + 1 + i;
      blocks[b][at] = cw[k++];
    }
  }
  const data = [];
  for (const blk of blocks) {
    for (let s = 0; s < ecc; s++) {
      let syn = 0;
      for (const c of blk) syn = mul(syn, EXP[s]) ^ c;
      assert.equal(syn, 0, "Reed–Solomon syndrome");
    }
    data.push(...blk.slice(0, blk.length - ecc));
  }
  // Byte mode payload.
  const dbits = data.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >>> i) & 1));
  const take = (n) => dbits.splice(0, n).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(take(4), 0b0100, "byte mode");
  const len = take(ver <= 9 ? 8 : 16);
  const bytes = [];
  for (let i = 0; i < len; i++) bytes.push(take(8));
  return { mask, text: new TextDecoder().decode(new Uint8Array(bytes)) };
}

test("receipt link: same modules as the Dart qr package (mask 3)", () => {
  const qr = encodeQr(RECEIPT, { mask: 3 });
  assert.equal(qr.version, 4);
  assert.equal(qr.size, 33);
  assert.deepEqual(rows(qr), GOLDEN_MASK_3);
});

test("every mask and size reads back to the same text", () => {
  const texts = [
    RECEIPT,
    "https://www.justdrycleans.com/r/1-0001",
    "https://www.justdrycleans.com/r/1234567890-1234567890",
    "A",
    "Ünïcødé £ receipt ✓",
    "x".repeat(100),
    "y".repeat(213),
  ];
  for (const text of texts) {
    for (let mask = 0; mask < 8; mask++) {
      const qr = encodeQr(text, { mask });
      const back = readBack(qr);
      assert.equal(back.mask, mask);
      assert.equal(back.text, text);
    }
    const auto = encodeQr(text);
    assert.equal(readBack(auto).text, text);
  }
});

test("smallest version that fits; too long or empty: null", () => {
  assert.equal(encodeQr("A").version, 1);
  assert.equal(qrCapacity(1), 14);
  assert.equal(qrCapacity(4), 62);
  assert.equal(qrCapacity(10), 213);
  assert.equal(encodeQr("x".repeat(14)).version, 1);
  assert.equal(encodeQr("x".repeat(15)).version, 2);
  assert.equal(encodeQr(RECEIPT).version, 4);
  assert.equal(encodeQr("y".repeat(213)).version, 10);
  assert.equal(encodeQr("y".repeat(214)), null);
  assert.equal(encodeQr(""), null);
  assert.equal(encodeQr(null), null);
  assert.equal(encodeQr(undefined), null);
});

test("finder patterns and quiet zone in the SVG", () => {
  const qr = encodeQr(RECEIPT);
  const r = rows(qr);
  for (const [x, y] of [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]]) {
    assert.equal(r[y].slice(x, x + 7), "#######");
    assert.equal(r[y + 2].slice(x, x + 7), "#.###.#");
  }
  const svg = qrSvg(RECEIPT, { size: "30mm", label: 'Order "1"' });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 41 41" width="30mm" height="30mm"/);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.match(svg, /aria-label="Order &quot;1&quot;"/);
  // First dark run starts after the 4-module quiet zone.
  assert.match(svg, /<path d="M4 4h7v1h-7z/);
  assert.equal(qrSvg(""), null);
  assert.equal(qrSvg("y".repeat(300)), null);
});
