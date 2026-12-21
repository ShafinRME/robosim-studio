/**
 * The Serial Plotter's data (ADR 033 §5): numbers in a board's serial lines, as the Arduino IDE 2
 * plotter reads them. Pure logic (no React): the store feeds it line by line, tests drive it.
 *
 * A line holds values separated by spaces, tabs or commas:
 * - `1.5 2.3` or `1.5,2.3`: unnamed values, plotted as "value 1", "value 2" by their place;
 * - `temp:21.5,hum:40`: named values (`label:value`); `temp: 21.5` (a space after the colon) too.
 * Words that are not numbers are skipped; a line with no number at all (a greeting, a garbled line)
 * adds no point. At most MAX_SERIES curves (the IDE's 8); later names are ignored and counted.
 *
 * Each point keeps the sketch's time of its line. The buffer is a ring of MAX_POINTS points.
 */

export const MAX_SERIES = 8;
export const MAX_POINTS = 5_000;
/** Longest label kept (a garbled or runaway label is cut). */
export const MAX_LABEL_CHARS = 32;

export type PlotValue = { readonly label: string; readonly value: number };

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function numberOf(token: string): number | null {
  if (!NUMBER.test(token)) return null;
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
}

/** The values in one serial line, in order; empty when it holds no number. */
export function parsePlotLine(line: string): PlotValue[] {
  const tokens = line
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const values: PlotValue[] = [];
  let place = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    place++;
    const colon = token.lastIndexOf(":");
    if (colon < 0) {
      const value = numberOf(token);
      if (value !== null) values.push({ label: `value ${place}`, value });
      continue;
    }
    const label = token.slice(0, colon).slice(0, MAX_LABEL_CHARS);
    let text = token.slice(colon + 1);
    // "temp: 21.5": the number is the next word.
    if (text === "" && i + 1 < tokens.length && numberOf(tokens[i + 1]!) !== null) {
      text = tokens[++i]!;
    }
    const value = numberOf(text);
    if (value !== null) values.push({ label: label || `value ${place}`, value });
  }
  return values;
}

/** The plotted curves of one board: names in order of first appearance, a ring of points. */
export class PlotBuffer {
  /** Curve names, in the order they first appeared. */
  readonly series: string[] = [];
  /** Names seen after MAX_SERIES curves were taken (not plotted). */
  ignored = 0;
  private times = new Float64Array(MAX_POINTS);
  private values: Float64Array[] = [];
  private start = 0;
  /** Points held (≤ MAX_POINTS). */
  length = 0;
  /** Points ever added (so a paused view can tell how far behind it is). */
  total = 0;
  /** Bumped on every change, so views can tell. */
  version = 0;
  private ignoredNames = new Set<string>();

  /** Adds the numbers of one line (no point when it holds none). */
  addLine(text: string, time: number): void {
    const found = parsePlotLine(text);
    if (found.length === 0) return;
    const index = (this.start + this.length) % MAX_POINTS;
    if (this.length === MAX_POINTS) this.start = (this.start + 1) % MAX_POINTS;
    else this.length++;
    this.times[index] = time;
    for (const column of this.values) column[index] = NaN;
    for (const { label, value } of found) {
      let s = this.series.indexOf(label);
      if (s < 0) {
        if (this.series.length >= MAX_SERIES) {
          if (!this.ignoredNames.has(label)) {
            this.ignoredNames.add(label);
            this.ignored++;
          }
          continue;
        }
        s = this.series.length;
        this.series.push(label);
        this.values.push(new Float64Array(MAX_POINTS).fill(NaN));
      }
      this.values[s]![index] = value;
    }
    this.total++;
    this.version++;
  }

  /**
   * The last `count` points (oldest first), ending `behind` points before the newest one:
   * x = the sketch's time, one array per curve (NaN where a line did not have that curve).
   */
  window(count: number, behind = 0): { x: number[]; ys: number[][] } {
    const end = Math.max(0, this.length - Math.max(0, behind));
    const n = Math.min(Math.max(0, count), end);
    const x: number[] = new Array<number>(n);
    const ys = this.values.map(() => new Array<number>(n));
    for (let i = 0; i < n; i++) {
      const at = (this.start + end - n + i) % MAX_POINTS;
      x[i] = this.times[at]!;
      for (let s = 0; s < ys.length; s++) ys[s]![i] = this.values[s]![at]!;
    }
    return { x, ys };
  }

  /** The newest value of each curve (null if it has none yet in the buffer). */
  latest(): (number | null)[] {
    return this.values.map((column) => {
      for (let i = this.length - 1; i >= 0; i--) {
        const v = column[(this.start + i) % MAX_POINTS]!;
        if (!Number.isNaN(v)) return v;
      }
      return null;
    });
  }

  clear(): void {
    this.series.length = 0;
    this.values = [];
    this.ignored = 0;
    this.ignoredNames.clear();
    this.start = 0;
    this.length = 0;
    this.version++;
  }
}
