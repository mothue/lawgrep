// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What `bun run start` prints: the logo, then a line for each step. Plain text when the output is not a colour terminal.
import { styleText } from "node:util";
import large from "./logo.txt" with { type: "text" };
import small from "./logo-small.txt" with { type: "text" };

type Style = Parameters<typeof styleText>[0];
const hasColor = (stream: NodeJS.WriteStream) => (process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== "0" : !!stream.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb");
const paint = (style: Style, text: string, stream: NodeJS.WriteStream = process.stdout) => (hasColor(stream) ? styleText(style, text, { validateStream: false }) : text);

const LEVELS = {
  INFO: ["blueBright", "reset"],
  DONE: ["greenBright", "greenBright"],
  WARN: ["yellowBright", "yellowBright"],
  VERB: ["gray", "gray"],
  FAIL: ["redBright", "redBright"],
} satisfies Record<string, [Style, Style]>;
const PARTS = { core: "magentaBright", law: "yellow", web: "green", scripts: "blue" } satisfies Record<string, Style>;
/** Who speaks: web::server for src/web/server.ts, scripts::clean for scripts/clean.ts */
export type Area = `${keyof typeof PARTS}::${string}`;
const AREA_WIDTH = "scripts::dev".length;

/** What comes before the text of each line */
function headOf(mark: string, area: Area, stream: NodeJS.WriteStream = process.stdout) {
  const [part, module] = area.split("::") as [keyof typeof PARTS, string];
  return `${mark}  ${paint(PARTS[part], part, stream)}::${paint("cyanBright", module, stream)}${" ".repeat(Math.max(0, AREA_WIDTH - area.length))}  `;
}

export function log(level: keyof typeof LEVELS, area: Area, text: string, isStrong = false) {
  const stream = level === "FAIL" ? process.stderr : process.stdout;
  const [mark, body] = LEVELS[level];
  const strong = (style: Style) => (isStrong ? (["bold", style].flat() as Style) : style);
  // A warning may come while the mark turns; it takes over that line, and the mark goes on below
  if (isSpinning) process.stdout.write("\r\x1b[2K");
  stream.write(`${headOf(paint(strong(mark), level, stream), area, stream)}${paint(strong(body), text, stream)}\n`);
}

const FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const FRAME_MS = 80;
const PLAIN_MS = 30_000;
let isSpinning = false;

/** Shows a turning mark until the work is done, with a text that may tell how far it is. The line then goes away, for the one that tells the result. */
export async function spin<T>(area: Area, text: string | (() => string), work: Promise<T>, plainMs = PLAIN_MS): Promise<T> {
  const textNow = () => (typeof text === "string" ? text : text());
  if (!hasColor(process.stdout) || !process.stdout.isTTY) {
    // Nothing can turn in a plain log, such as on GitHub Actions: now and then, a line tells how far it is
    let last = textNow();
    log("INFO", area, last);
    const timer = setInterval(() => {
      const now = textNow();
      if (now !== last) log("INFO", area, (last = now));
    }, plainMs);
    return work.finally(() => clearInterval(timer));
  }
  const start = performance.now();
  const draw = () => {
    const frame = FRAMES[Math.floor((performance.now() - start) / FRAME_MS) % FRAMES.length]!;
    process.stdout.write(`\r${headOf(paint("blueBright", frame.padEnd(4)), area)}${textNow()}\x1b[K`);
  };
  isSpinning = true;
  draw();
  const timer = setInterval(draw, FRAME_MS);
  try {
    return await work;
  } finally {
    clearInterval(timer);
    isSpinning = false;
    process.stdout.write("\r\x1b[2K");
  }
}

const linesOf = (logo: string) => logo.trimEnd().split("\n");
const widthOf = (lines: string[]) => Math.max(...lines.map((l) => l.length));

/** The largest logo that fits beside the level and the area, or else the bare name */
export function logoFor(columns: number): string[] {
  const room = columns - Bun.stringWidth(headOf("INFO", "core::boot"));
  return [large, small].map(linesOf).find((lines) => widthOf(lines) <= room) ?? ["lawgrep"];
}

/** The logo, from pink on the left to blue on the right, then the version with its name and numbers in that same blue */
export function logLogo(version: string) {
  const lines = logoFor(process.stdout.columns || Infinity);
  const width = widthOf(lines);
  const depth = /truecolor|24bit/.test(process.env.COLORTERM ?? "") ? "ansi-16m" : "ansi-256";
  const isColored = hasColor(process.stdout);
  const colorAt = (x: number) => (isColored ? Bun.color(`hsl(${Math.round(340 - (130 * x) / width)}, 85%, 68%)`, depth) ?? "" : "");
  for (const line of lines) log("INFO", "core::boot", [...line].map((c, x) => (c === " " ? c : colorAt(x) + c)).join(""));
  log("INFO", "core::boot", version.replace(/lawgrep|v[0-9][^ ]*|[0-9a-f]{8}/g, (word) => (isColored ? `\x1b[1m${colorAt(width)}${word}\x1b[39m\x1b[22m` : word)));
}
