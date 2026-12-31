// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The picture a chat shows for a link to a law: its name, number and date in black on white.
// A static host cannot draw on request, so scripts/cards.ts draws them all beforehand.
import { readdirSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";

export interface Card {
  title: string;
  /** The full name, when the title is a short one */
  subtitle?: string;
  facts: [name: string, value: string][];
}

/** Two to one, like the cards of GitHub. Sizes below are for a width of 1200. */
export const WIDTH = 800;
export const HEIGHT = 400;
const SCALE = WIDTH / 1200;
const [LEFT, RIGHT, TOP, BOTTOM] = [80, 1120, 72, 532];
const FACTS_TOP = 440;
const [PAPER, INK, GREY] = [0xff, 0x17, 0x73];
const SHADES = 16;

const FONTS = "node_modules/@fontsource-variable/noto-sans-jp/files";
let families = "";
/** The typeface of the site comes in 126 files, each with some of the letters */
function loadFonts() {
  const files = readdirSync(FONTS).filter((f) => f.endsWith("-wght-normal.woff2"));
  families = files.map((f, i) => {
    GlobalFonts.registerFromPath(`${FONTS}/${f}`, `card${i}`);
    return `card${i}`;
  }).join(",");
}

const NOT_FIRST = /^[、。，．・）」』】〕ーぁぃぅぇぉっゃゅょァィゥェォッャュョ々]/;

/** Breaks a text into lines. `fits` tells whether a line has room. */
export function wrap(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let line = "";
  for (const c of text) {
    if (!line || fits(line + c)) {
      line += c;
      continue;
    }
    // A line does not begin with a comma: the letter before comes along
    const take = NOT_FIRST.test(c) && line.length > 1 ? line.at(-1)! : "";
    lines.push(take ? line.slice(0, -1) : line);
    line = take + c;
  }
  return line ? [...lines, line] : lines;
}

/** The largest size at which the text has few enough lines; at the smallest one, the rest is cut off */
function layOut(g: SKRSContext2D, text: string, weight: number, width: number, sizes: [size: number, lines: number][]) {
  for (const [i, [size, max]] of sizes.entries()) {
    g.font = `${weight} ${size}px ${families}`;
    const lines = wrap(text, (line) => g.measureText(line).width <= width);
    const isLast = i === sizes.length - 1;
    // One or two letters alone on a line look lost
    const isLost = !isLast && lines.length > 1 && lines.at(-1)!.length < 3;
    if (lines.length <= max && !isLost) return { size, lines };
    if (isLast) return { size, lines: [...lines.slice(0, max - 1), `${lines[max - 1]!.slice(0, -1)}…`] };
  }
  throw new Error("No sizes");
}

const grey = (shade: number) => `rgb(${shade},${shade},${shade})`;

/** One for all cards: the memory of a new one each time, 1 MB, is not given back soon enough */
let context: SKRSContext2D | undefined;
function getContext() {
  if (context) return context;
  loadFonts();
  context = createCanvas(WIDTH, HEIGHT).getContext("2d");
  context.scale(SCALE, SCALE);
  return context;
}

export function drawCard({ title, subtitle, facts }: Card): Uint8Array {
  const g = getContext();
  g.fillStyle = grey(PAPER);
  g.fillRect(0, 0, 1200, 600);
  g.textBaseline = "top";
  let y = TOP;
  const write = (text: string, weight: number, shade: number, sizes: [number, number][], leading: number) => {
    const { size, lines } = layOut(g, text, weight, RIGHT - LEFT, sizes);
    g.fillStyle = grey(shade);
    for (const line of lines) {
      g.fillText(line, LEFT, y);
      y += size * leading;
    }
  };
  write(title, 700, INK, subtitle ? [[100, 1], [76, 2], [56, 2]] : [[100, 1], [76, 2], [64, 3], [52, 5], [40, 6]], 1.35);
  y += 14;
  if (subtitle) write(subtitle, 400, GREY, [[34, 2], [28, 3]], 1.45);

  g.font = `700 38px ${families}`;
  g.fillStyle = grey(INK);
  const name = g.measureText("lawgrep").width;
  g.fillText("lawgrep", RIGHT - name, BOTTOM - 46);
  // From the right, so that a long number takes what is left
  let right = RIGHT - name - 56;
  const last = facts.at(-1);
  facts.forEach((fact, i) => {
    const [label, value] = fact;
    g.font = `400 34px ${families}`;
    const x = i === 0 ? LEFT : right - g.measureText(value).width;
    const room = (i === 0 && last && last !== fact ? right - g.measureText(last[1]).width - 48 : right) - x;
    const { size, lines } = layOut(g, value, 400, room + 1, [[34, 1], [28, 1], [24, 1], [20, 1]]);
    g.fillStyle = grey(INK);
    g.fillText(lines[0]!, x, BOTTOM - size - 12);
    g.font = `400 24px ${families}`;
    g.fillStyle = grey(GREY);
    g.fillText(label, x, FACTS_TOP);
  });
  return pngOf(g.canvas.data());
}

/** The icon on a home screen */
export function drawIcon(size: number): Uint8Array {
  getContext();
  const canvas = createCanvas(size, size);
  const g = canvas.getContext("2d");
  g.fillStyle = grey(INK);
  g.fillRect(0, 0, size, size);
  g.fillStyle = grey(PAPER);
  g.font = `700 ${size * 0.58}px ${families}`;
  g.textAlign = "center";
  // By what is drawn, as the line of a letter has more room above than below
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = g.measureText("法");
  g.fillText("法", size / 2, (size + up - down) / 2);
  return canvas.toBuffer("image/png");
}

/** 16 shades of grey, two pixels to a byte: a quarter of the size that the library makes */
function pngOf(pixels: Uint8Array): Uint8Array {
  const row = WIDTH / 2 + 1;
  const raw = new Uint8Array(row * HEIGHT);
  const shadeAt = (i: number) => Math.min(SHADES - 1, Math.max(0, Math.round(((pixels[i * 4]! - PAPER) / (INK - PAPER)) * (SHADES - 1))));
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x += 2) raw[y * row + 1 + x / 2] = (shadeAt(y * WIDTH + x) << 4) | shadeAt(y * WIDTH + x + 1);
  }
  const palette = Uint8Array.from({ length: SHADES * 3 }, (_, i) => Math.round(PAPER + (Math.floor(i / 3) * (INK - PAPER)) / (SHADES - 1)));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header.set([4, 3], 8); // 4 bits, by palette
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", header), chunk("PLTE", palette), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", new Uint8Array())]);
}

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}
