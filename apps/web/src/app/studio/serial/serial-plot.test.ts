import { describe, expect, it } from "vitest";
import { SerialLog } from "./serial-log";
import { MAX_POINTS, MAX_SERIES, PlotBuffer, parsePlotLine } from "./serial-plot";

describe("serial plotter: lines", () => {
  it("reads unnamed values separated by spaces, tabs or commas", () => {
    expect(parsePlotLine("1.5 2.3")).toEqual([
      { label: "value 1", value: 1.5 },
      { label: "value 2", value: 2.3 },
    ]);
    expect(parsePlotLine("-3,\t4e2 , .5")).toEqual([
      { label: "value 1", value: -3 },
      { label: "value 2", value: 400 },
      { label: "value 3", value: 0.5 },
    ]);
  });

  it("reads named values, as the Arduino IDE 2 plotter does", () => {
    expect(parsePlotLine("temp:21.5,hum:40")).toEqual([
      { label: "temp", value: 21.5 },
      { label: "hum", value: 40 },
    ]);
    expect(parsePlotLine("temp: 21.5 hum: 40")).toEqual([
      { label: "temp", value: 21.5 },
      { label: "hum", value: 40 },
    ]);
  });

  it("skips words and lines without numbers", () => {
    expect(parsePlotLine("Hello from A1")).toEqual([]);
    expect(parsePlotLine("")).toEqual([]);
    expect(parsePlotLine("x:abc 1e999 0x10 NaN Infinity")).toEqual([]);
    // A word between values keeps the places of the values after it.
    expect(parsePlotLine("ok 7")).toEqual([{ label: "value 2", value: 7 }]);
  });
});

describe("serial plotter: buffer", () => {
  it("keeps curves in order of appearance, NaN where a line lacks one", () => {
    const plot = new PlotBuffer();
    plot.addLine("a:1 b:2", 0.1);
    plot.addLine("b:3", 0.2);
    plot.addLine("Hello", 0.3); // no point
    plot.addLine("a:4 c:5", 0.4);
    expect(plot.series).toEqual(["a", "b", "c"]);
    const { x, ys } = plot.window(10);
    expect(x).toEqual([0.1, 0.2, 0.4]);
    expect(ys[0]).toEqual([1, NaN, 4]);
    expect(ys[1]).toEqual([2, 3, NaN]);
    expect(ys[2]).toEqual([NaN, NaN, 5]);
    expect(plot.latest()).toEqual([4, 3, 5]);
  });

  it("shows a rolling window and can look back (pause)", () => {
    const plot = new PlotBuffer();
    for (let i = 0; i < 10; i++) plot.addLine(String(i), i);
    expect(plot.window(3).ys[0]).toEqual([7, 8, 9]);
    expect(plot.window(3, 4).ys[0]).toEqual([3, 4, 5]);
    expect(plot.window(50).x).toHaveLength(10);
  });

  it("stays bounded: a ring of MAX_POINTS points and MAX_SERIES curves", () => {
    const plot = new PlotBuffer();
    for (let i = 0; i < MAX_POINTS + 25; i++) plot.addLine(`v:${i}`, i);
    expect(plot.length).toBe(MAX_POINTS);
    expect(plot.total).toBe(MAX_POINTS + 25);
    const { x } = plot.window(MAX_POINTS);
    expect(x[0]).toBe(25);
    expect(x.at(-1)).toBe(MAX_POINTS + 24);
    const many = new PlotBuffer();
    many.addLine(Array.from({ length: MAX_SERIES + 3 }, (_, i) => `s${i}:${i}`).join(","), 0);
    expect(many.series).toHaveLength(MAX_SERIES);
    expect(many.ignored).toBe(3);
    many.clear();
    expect(many.series).toEqual([]);
    expect(many.window(5).x).toEqual([]);
  });

  it("is fed by the serial log, finished lines only", () => {
    const log = new SerialLog();
    const plot = new PlotBuffer();
    log.onLine = (text, time) => plot.addLine(text, time);
    const send = (text: string) => {
      const bytes = [...new TextEncoder().encode(text)];
      log.append(
        bytes,
        bytes.map((_, i) => i * 0.001),
        9600,
        9615,
      );
    };
    send("sin:0.5,tri:1\r\nsin:0.");
    expect(plot.length).toBe(1);
    send("7\r\n");
    expect(plot.window(5).ys[0]).toEqual([0.5, 0.7]);
  });
});
