// news-image-20261205 — "The World in One Day"
// A program that draws, from scratch, a 1024x1024 newspaper-style infographic
// summing up Saturday 5 December 2026 in six stories, and writes it as a PNG
// to $MAKEFUN_OUTPUT_DIR/entry.png (or /output/entry.png).
//
// Everything here is written for this entry: a tiny RGB canvas, a 5x7 bitmap
// font drawn by hand, geometric pictograms, and a minimal PNG encoder on top
// of Node's built-in zlib. No network, no files read, no randomness, no clock:
// two runs produce byte-identical output.
//
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

const PAPER: RGB = [246, 241, 231]; // warm newsprint
const INK: RGB = [20, 33, 61]; // deep navy
const NAVY: RGB = [20, 33, 61];
const GOLD: RGB = [192, 138, 0];
const WHITE: RGB = [255, 255, 255];
const PANEL: RGB = [255, 255, 255];
const PANEL_LINE: RGB = [200, 192, 175];
const MUTED: RGB = [90, 92, 102];

// One accent colour per story panel.
const RED: RGB = [179, 55, 46];
const TEAL: RGB = [14, 124, 123];
const BLUE: RGB = [43, 94, 167];
const PLUM: RGB = [108, 75, 160];
const GREEN: RGB = [62, 122, 58];
const RUST: RGB = [176, 96, 24];

// ---------------------------------------------------------------------------
// Canvas: a plain RGB raster with a few drawing primitives.
// ---------------------------------------------------------------------------

class Canvas {
  readonly w: number;
  readonly h: number;
  private readonly buf: Buffer;

  constructor(w: number, h: number, fill: RGB) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 3);
    this.fill(fill);
  }

  fill(c: RGB): void {
    for (let i = 0; i < this.buf.length; i += 3) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
    }
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }

  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.h, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }

  // Filled circle.
  disc(cx: number, cy: number, r: number, c: RGB): void {
    const rr = Math.max(0, Math.round(r));
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
      for (let x = -dx; x <= dx; x++) this.set(cx + x, cy + dy, c);
    }
  }

  // Circle outline, 1px thick.
  ring(cx: number, cy: number, r: number, c: RGB): void {
    const rr = Math.max(1, Math.round(r));
    for (let a = 0; a < 360; a += 2) {
      const t = (a * Math.PI) / 180;
      this.set(Math.round(cx + rr * Math.cos(t)), Math.round(cy + rr * Math.sin(t)), c);
    }
  }

  // Thick line: Bresenham steps stamping a small disc at each point.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, thick = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    const rad = Math.max(0, Math.floor(thick / 2));
    for (;;) {
      this.disc(x, y, rad, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
  }

  // Filled triangle.
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
    const d = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number =>
      (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d0 = d(x0, y0, x1, y1, x2, y2);
    if (d0 === 0) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = d(x1, y1, x2, y2, x, y);
        const w1 = d(x2, y2, x0, y0, x, y);
        const w2 = d(x0, y0, x1, y1, x, y);
        const inside = d0 > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0;
        if (inside) this.set(x, y, c);
      }
    }
  }

  // The raw RGB bytes, row by row, for the PNG encoder.
  rows(): Buffer {
    return this.buf;
  }
}

// ---------------------------------------------------------------------------
// PNG encoder: 8-bit RGB, one IDAT, filter 0 on every scanline. Deterministic:
// fixed compression level, no timestamps anywhere in the file.
// ---------------------------------------------------------------------------

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodePng(cv: Canvas): Buffer {
  const w = cv.w;
  const h = cv.h;
  const raw = Buffer.alloc(h * (1 + w * 3));
  const px = cv.rows();
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    px.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Bitmap font: a 5x7 pixel font drawn by hand, one row string per glyph row.
// '#' is ink, '.' is blank. All text in the image is set in capitals, so
// only capitals, digits and punctuation are defined.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '%': ['#...#', '#..#.', '...#.', '..#..', '.#...', '.#..#', '#...#'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.#.#.', '.....', '.....', '.....', '.....'],
  '*': ['.....', '.#.#.', '.###.', '#####', '.###.', '.#.#.', '.....'],
  _: ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
};

// Width of one glyph cell in pixels at a given scale (5 px glyph + 1 px gap).
const GLYPH_ADVANCE = (scale: number): number => 6 * scale;

function textWidth(text: string, scale: number): number {
  return text.length * GLYPH_ADVANCE(scale) - scale;
}

// Draw one line of text. align: 'left' | 'center' | 'right' (around x).
function drawText(
  cv: Canvas,
  text: string,
  x: number,
  y: number,
  scale: number,
  c: RGB,
  align: 'left' | 'center' | 'right' = 'left',
): void {
  const w = textWidth(text, scale);
  let cx = x;
  if (align === 'center') cx = x - Math.floor(w / 2);
  if (align === 'right') cx = x - w;
  for (let i = 0; i < text.length; i++) {
    const glyph = FONT[text[i]!] ?? FONT['?']!;
    const gx = cx + i * GLYPH_ADVANCE(scale);
    for (let row = 0; row < 7; row++) {
      const line = glyph[row]!;
      for (let col = 0; col < 5; col++) {
        if (line[col] === '#') {
          cv.rect(gx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
  }
}

// Greedy word wrap: split text into lines of at most maxChars characters.
function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    if (cur === '') {
      cur = word;
    } else if (cur.length + 1 + word.length <= maxChars) {
      cur += ' ' + word;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// Draw wrapped text, left aligned, one line per lineHeight pixels.
function drawWrapped(
  cv: Canvas,
  text: string,
  x: number,
  y: number,
  maxChars: number,
  scale: number,
  c: RGB,
  lineHeight: number,
): number {
  const lines = wrapText(text, maxChars);
  for (let i = 0; i < lines.length; i++) {
    drawText(cv, lines[i]!, x, y + i * lineHeight, scale, c);
  }
  return lines.length;
}

// ---------------------------------------------------------------------------
// Pictograms: simple geometric icons, one per story, drawn into a 96x96 box
// whose top-left corner is (ox, oy). Each reads at a glance next to its
// headline: scales of justice, a leaflet plane, prison bars, a music note,
// a bank, and a crowd.
// ---------------------------------------------------------------------------

// 1. Scales of justice — the Fort Hood execution.
function iconScales(cv: Canvas, ox: number, oy: number, c: RGB): void {
  cv.line(ox + 48, oy + 10, ox + 48, oy + 86, c, 5); // pole
  cv.line(ox + 12, oy + 16, ox + 84, oy + 16, c, 5); // beam
  cv.disc(ox + 48, oy + 10, 5, c); // finial
  // Left pan: chains from the beam end down to a shallow bowl.
  cv.line(ox + 14, oy + 16, ox + 6, oy + 44, c, 3);
  cv.line(ox + 14, oy + 16, ox + 22, oy + 44, c, 3);
  cv.tri(ox + 2, oy + 44, ox + 26, oy + 44, ox + 14, oy + 58, c);
  // Right pan.
  cv.line(ox + 82, oy + 16, ox + 74, oy + 44, c, 3);
  cv.line(ox + 82, oy + 16, ox + 90, oy + 44, c, 3);
  cv.tri(ox + 70, oy + 44, ox + 94, oy + 44, ox + 82, oy + 58, c);
  // Base.
  cv.rect(ox + 28, oy + 86, 40, 5, c);
}

// 2. A small plane dropping leaflets — the Havana leaflet flight.
function iconPlane(cv: Canvas, ox: number, oy: number, c: RGB): void {
  // Fuselage: a straight bar with a pointed nose.
  cv.rect(ox + 8, oy + 38, 66, 8, c);
  cv.tri(ox + 74, oy + 38, ox + 74, oy + 46, ox + 90, oy + 42, c);
  // Tail fin rising above the rear fuselage.
  cv.tri(ox + 12, oy + 38, ox + 22, oy + 18, ox + 26, oy + 38, c);
  // Main wing swept down and back from the fuselage.
  cv.tri(ox + 40, oy + 46, ox + 58, oy + 68, ox + 50, oy + 46, c);
  // Cockpit window cut-out near the nose.
  cv.disc(ox + 66, oy + 42, 3, PAPER);
  // Falling leaflets.
  cv.rect(ox + 30, oy + 70, 10, 13, c);
  cv.rect(ox + 48, oy + 76, 10, 13, c);
  cv.rect(ox + 64, oy + 68, 10, 13, c);
}

// 3. Prison bars with a padlock — Bolton jailed.
function iconBars(cv: Canvas, ox: number, oy: number, c: RGB): void {
  cv.rect(ox + 6, oy + 8, 84, 7, c); // top rail
  cv.rect(ox + 6, oy + 82, 84, 7, c); // bottom rail
  for (const bx of [14, 32, 50, 68]) cv.rect(ox + bx, oy + 8, 7, 81, c);
  // Padlock hanging on the middle bar.
  cv.ring(ox + 48, oy + 58, 11, c);
  cv.rect(ox + 37, oy + 52, 22, 15, c);
  cv.disc(ox + 48, oy + 59, 3, PAPER);
}

// 4. A music note and a star — the Billie Holiday pardon.
function iconNote(cv: Canvas, ox: number, oy: number, c: RGB): void {
  // Quaver: head, stem and flag.
  cv.disc(ox + 30, oy + 70, 11, c);
  cv.disc(ox + 30, oy + 70, 5, PAPER);
  cv.rect(ox + 38, oy + 18, 5, 56, c);
  cv.tri(ox + 43, oy + 18, ox + 74, oy + 30, ox + 43, oy + 38, c);
  // A small four-point star for the posthumous honour.
  const sx = ox + 74;
  const sy = oy + 62;
  cv.tri(sx, sy - 12, sx + 4, sy - 4, sx - 4, sy - 4, c);
  cv.tri(sx, sy + 12, sx + 4, sy + 4, sx - 4, sy + 4, c);
  cv.tri(sx - 12, sy, sx - 4, sy - 4, sx - 4, sy + 4, c);
  cv.tri(sx + 12, sy, sx + 4, sy - 4, sx + 4, sy + 4, c);
  cv.disc(sx, sy, 4, c);
}

// 5. A bank front — India's rate hike.
function iconBank(cv: Canvas, ox: number, oy: number, c: RGB): void {
  cv.tri(ox + 6, oy + 36, ox + 90, oy + 36, ox + 48, oy + 10, c); // pediment
  cv.disc(ox + 48, oy + 28, 5, PAPER); // round window
  cv.rect(ox + 10, oy + 40, 76, 7, c); // entablature
  for (const cx of [16, 38, 60]) cv.rect(ox + cx, oy + 50, 9, 30, c); // columns
  cv.rect(ox + 10, oy + 82, 76, 5, c); // steps
  cv.rect(ox + 4, oy + 88, 88, 5, c);
}

// 6. A crowd with raised arms — the Papua riots.
function iconCrowd(cv: Canvas, ox: number, oy: number, c: RGB): void {
  const person = (hx: number, hy: number, s: number): void => {
    cv.disc(hx, hy, Math.round(9 * s), c); // head
    cv.rect(hx - Math.round(11 * s), hy + Math.round(11 * s), Math.round(22 * s), Math.round(26 * s), c); // body
    cv.line(hx - Math.round(10 * s), hy + Math.round(14 * s), hx - Math.round(20 * s), hy - Math.round(6 * s), c, 4); // raised arm
    cv.line(hx + Math.round(10 * s), hy + Math.round(14 * s), hx + Math.round(20 * s), hy - Math.round(6 * s), c, 4);
  };
  person(ox + 24, oy + 34, 0.9);
  person(ox + 48, oy + 26, 1.0);
  person(ox + 72, oy + 34, 0.9);
  cv.rect(ox + 8, oy + 86, 80, 5, c); // ground line
}

// ---------------------------------------------------------------------------
// The stories of Saturday 5 December 2026, as reported that day.
// Sources are listed in NEWS.md. Wording is kept factual and plain: what
// happened, as reported, without hype or speculation.
// ---------------------------------------------------------------------------

type IconFn = (cv: Canvas, ox: number, oy: number, c: RGB) => void;

interface Story {
  kicker: string;
  headline: string;
  caption: string;
  accent: RGB;
  icon: IconFn;
}

const STORIES: Story[] = [
  {
    kicker: 'UNITED STATES - JUSTICE',
    headline: 'FIRST MILITARY EXECUTION IN 65 YEARS',
    caption:
      'NIDAL HASAN, THE 2009 FORT HOOD GUNMAN, FACES THE FIRING SQUAD AT ONE P.M. TODAY. THE SUPREME COURT REFUSED TO STOP IT.',
    accent: RED,
    icon: iconScales,
  },
  {
    kicker: 'CUBA - THE CARIBBEAN',
    headline: 'MYSTERY PLANE DROPS LEAFLETS OVER HAVANA',
    caption:
      'A PLANE DROPPED LEAFLETS CALLING FOR THE INDEPENDENCE OF THE CUBAN PEOPLE OVER HAVANA. CUBA CALLED IT A FLAGRANT VIOLATION OF ITS AIRSPACE.',
    accent: TEAL,
    icon: iconPlane,
  },
  {
    kicker: 'UNITED STATES - POLITICS',
    headline: 'EX-TRUMP ADVISER JAILED 6 MONTHS',
    caption:
      'JOHN BOLTON WAS SENTENCED FOR MISHANDLING CLASSIFIED MATERIAL AND FINED $2.25 MILLION. HE MUST REPORT TO PRISON BY FEBRUARY 8.',
    accent: BLUE,
    icon: iconBars,
  },
  {
    kicker: 'UNITED STATES - CULTURE',
    headline: 'TRUMP PARDONS BILLIE HOLIDAY',
    caption:
      'THE JAZZ LEGEND WAS PARDONED FOR HER 1947 DRUG CONVICTION, ONE OF 63 CLEMENCY GRANTS THAT ALSO INCLUDED BOXER JOE LOUIS.',
    accent: PLUM,
    icon: iconNote,
  },
  {
    kicker: 'INDIA - ECONOMY',
    headline: 'INDIA RAISES KEY RATE TO 6 PERCENT',
    caption:
      'THE RESERVE BANK RAISED ITS KEY RATE BY 50 POINTS, ITS BIGGEST RISE SINCE 2022, AS INFLATION TOPPED 6 PERCENT.',
    accent: GREEN,
    icon: iconBank,
  },
  {
    kicker: 'INDONESIA - ASIA',
    headline: "62 KILLED IN RIOTS IN INDONESIA'S PAPUA",
    caption:
      'POLICE SAY AT LEAST 62 PEOPLE DIED IN UNREST IN THE RESTIVE EASTERN REGION. TROOPS WERE SENT TO RESTORE ORDER.',
    accent: RUST,
    icon: iconCrowd,
  },
];

const ALSO_TODAY =
  "KIM JONG UN ENDS HIS FIRST STATE VISIT TO CHINA. FIVE KILLED IN A BLAST AT RUSSIA'S SAROV NUCLEAR CENTRE, OFFICIALS SAY.";
const SOURCES_LINE = 'SOURCES: BBC, REUTERS, AP, AL JAZEERA - AS REPORTED ON 5 DECEMBER 2026';

// ---------------------------------------------------------------------------
// Layout: 1024x1024. Masthead band, then a 2x3 grid of story panels, then a
// footer strip with the day's other headlines and the sources.
// ---------------------------------------------------------------------------

const W = 1024;
const H = 1024;
const PANEL_W = 480;
const PANEL_H = 232;

function drawPanel(cv: Canvas, x: number, y: number, s: Story): void {
  cv.rect(x, y, PANEL_W, PANEL_H, PANEL);
  // Thin border.
  cv.rect(x, y, PANEL_W, 2, PANEL_LINE);
  cv.rect(x, y + PANEL_H - 2, PANEL_W, 2, PANEL_LINE);
  cv.rect(x, y, 2, PANEL_H, PANEL_LINE);
  cv.rect(x + PANEL_W - 2, y, 2, PANEL_H, PANEL_LINE);
  // Accent bar across the top.
  cv.rect(x, y, PANEL_W, 6, s.accent);
  // Region kicker.
  drawText(cv, s.kicker, x + 20, y + 18, 2, s.accent);
  // Pictogram on the left, headline to its right.
  s.icon(cv, x + 20, y + 44, s.accent);
  drawWrapped(cv, s.headline, x + 128, y + 44, 18, 3, INK, 26);
  // Caption across the full width below.
  drawWrapped(cv, s.caption, x + 20, y + 150, 36, 2, INK, 17);
}

function drawImage(): Canvas {
  const cv = new Canvas(W, H, PAPER);

  // Outer frame.
  cv.rect(8, 8, W - 16, 3, NAVY);
  cv.rect(8, H - 11, W - 16, 3, NAVY);
  cv.rect(8, 8, 3, H - 16, NAVY);
  cv.rect(W - 11, 8, 3, H - 16, NAVY);

  // Masthead band.
  cv.rect(16, 16, W - 32, 152, NAVY);
  cv.rect(16, 164, W - 32, 4, GOLD);
  drawText(cv, 'THE WORLD IN ONE DAY', W / 2, 36, 5, WHITE, 'center');
  drawText(cv, 'SATURDAY 5 DECEMBER 2026', W / 2, 88, 4, GOLD, 'center');
  drawText(cv, 'SIX STORIES FROM AROUND THE GLOBE', W / 2, 132, 2, WHITE, 'center');

  // Story panels: two columns, three rows.
  const colX = [24, 520];
  const rowY = [184, 428, 672];
  for (let i = 0; i < STORIES.length; i++) {
    drawPanel(cv, colX[i % 2]!, rowY[Math.floor(i / 2)]!, STORIES[i]!);
  }

  // Footer strip.
  drawText(cv, 'ALSO TODAY', 24, 922, 2, RED);
  drawWrapped(cv, ALSO_TODAY, 24, 944, 80, 2, INK, 17);
  drawText(cv, SOURCES_LINE, 24, 986, 2, MUTED);

  return cv;
}

// ---------------------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------------------

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  const png = encodePng(drawImage());
  const outPath = join(outDir, 'entry.png');
  writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();
