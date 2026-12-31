import { describe, expect, it } from "vitest";
import {
  compareTraces,
  goldenTrace,
  screenRows,
  packEdges,
  unpackEdges,
  type GoldenTrace,
} from "./golden";
import { LogicRecording } from "./logic";

/** A recording of pins D0, D9 and D13, changing at the given times (µs). */
function record(changes: Record<string, readonly number[]>, seconds = 1, start = "000") {
  const pins = ["D0", "D9", "D13"];
  const recording = new LogicRecording(pins);
  const all = Object.entries(changes)
    .flatMap(([pin, times]) => times.map((time) => [pins.indexOf(pin), time / 1e6] as const))
    .sort((a, b) => a[1] - b[1]);
  recording.append({
    ...{ part: "a1", until: seconds, start, modes: "lll", lostFrom: null },
    pins: all.map(([pin]) => pin),
    times: all.map(([, time]) => time),
  });
  return recording;
}
const pwm = (from: number, count: number, high = 512, low = 1528) =>
  Array.from({ length: count }, (_, n) => from + Math.ceil(n / 2) * high + Math.floor(n / 2) * low);

describe("a golden trace (ADR 044)", () => {
  it("keeps the changes of each pin, and a rhythm in one entry", () => {
    const trace = goldenTrace(record({ D9: pwm(100, 400), D13: [5, 500_005] }), "hi");
    expect(trace).toEqual({
      seconds: 1,
      pins: {
        D9: [[100, 512, 1528, 400]],
        D13: [5, 500_005],
      },
      serial: "hi",
    });
  });

  it("gives back what it packed, for any mixture", () => {
    let seed = 3;
    const next = (below: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return (seed >>> 8) % below;
    };
    for (let round = 0; round < 200; round++) {
      const times: number[] = [];
      let at = next(1000);
      for (let part = 0; part < 6; part++) {
        const [a, b, count] = [1 + next(900), 1 + next(900), 1 + next(40)];
        for (let n = 0; n < count; n++) {
          times.push(at + next(8) / 16); // an interrupt's few cycles
          at += n % 2 ? b : a;
        }
        at += next(5000);
      }
      const back = unpackEdges(packEdges(times));
      expect(back).toHaveLength(times.length);
      back.forEach((time, i) => expect(Math.abs(time - times[i]!)).toBeLessThanOrEqual(1.001));
    }
  });

  it("leaves the serial pins out, and refuses a recording with gaps", () => {
    expect(Object.keys(goldenTrace(record({ D0: [4], D13: [5] }), "").pins)).toEqual(["D13"]);
    const recording = record({ D13: [5] });
    const lost = { part: "a1", until: 2, start: "001", pins: [], times: [], modes: "lll" };
    recording.append({ ...lost, lostFrom: 1.5 });
    expect(() => goldenTrace(recording, "")).toThrow(/gaps/);
  });
});

describe("the comparison says what is wrong, where, and by how much", () => {
  const blink = [5, 500_005, 1_000_005, 1_500_005];
  const trace = (
    changes: Record<string, readonly number[]>,
    serial = "",
    seconds = 2,
    start = "000",
  ) => goldenTrace(record(changes, seconds, start), serial);
  const golden = trace({ D13: blink }, "one\r\ntwo\r\n");
  const against = (actual: GoldenTrace) => compareTraces(golden, actual);

  it("nothing, for the same run and for one a few cycles off", () => {
    expect(against(trace({ D13: blink }, "one\r\ntwo\r\n"))).toEqual([]);
    expect(against(trace({ D13: blink.map((t) => t + 12) }, "one\r\ntwo\r\n"))).toEqual([]);
  });

  it("a wrong delay, at its first changes only", () => {
    const slow = blink.map((t, i) => t + i * 1000);
    expect(against(trace({ D13: slow }, "one\r\ntwo\r\n"))).toEqual([
      "D13 went LOW at 501.005 ms, 1.000 ms too late (change 2 of 4)",
      "D13 went HIGH at 1002.005 ms, 2.000 ms too late (change 3 of 4)",
      "D13 went LOW at 1503.005 ms, 3.000 ms too late (change 4 of 4)",
    ]);
  });

  it("a change missing or too many, a silent pin, a wrong pin, a wrong start", () => {
    const said = (changes: Record<string, readonly number[]>, start?: string) =>
      against(trace(changes, "one\r\ntwo\r\n", 2, start));
    expect(said({ D13: blink.slice(0, 3) })).toEqual([
      "D13 should go LOW at 1500.005 ms, and did not",
    ]);
    expect(said({ D13: [...blink, 1_900_000] })).toEqual([
      "D13 went HIGH at 1900.000 ms: one change too many",
    ]);
    expect(said({ D9: blink })).toEqual([
      "D9 changed at 0.005 ms; it should not at all",
      "D13 never changed; it should at 0.005 ms",
    ]);
    expect(said({ D13: blink }, "001")).toContain(
      "D13 went LOW at 0.005 ms, 500.000 ms too early (change 2 of 4)",
    );
  });

  it("a duty cycle that is one step off", () => {
    const right = trace({ D9: pwm(100, 400) });
    const wrong = trace({ D9: pwm(100, 400, 544, 1496) });
    expect(compareTraces(right, wrong)[0]).toBe(
      "D9 went LOW at 0.644 ms, 0.032 ms too late (change 2 of 400)",
    );
  });

  it("other text, and does not mind a change at the very end", () => {
    expect(against(trace({ D13: blink }, "one\r\ntwx\r\n"))).toEqual([
      'wrote "one\\r\\ntwx\\r\\n" instead of "one\\r\\ntwo\\r\\n" (character 8)',
    ]);
    const late = trace({ D13: [...blink, 1_999_995] }, "one\r\ntwo\r\n");
    expect(against(late)).toEqual([]);
  });
});

describe("what a display shows", () => {
  const pixels = { width: 8, height: 4, level: 1, bits: "\x80\xc0\x01\x00" } as const;

  it("is written as text, or as pixels in half blocks", () => {
    expect(screenRows({ ...pixels, text: ["Hello   ", "        "] })).toEqual(["Hello", ""]);
    expect(screenRows(pixels)).toEqual(["█▄", "       ▀"]);
  });

  it("is compared line by line", () => {
    const trace = (rows: string[]) =>
      goldenTrace(new LogicRecording(["D2"]), "", [{ at: 0.3, rows }]);
    expect(compareTraces(trace(["Hello", "1"]), trace(["Hello", "1"]))).toEqual([]);
    expect(compareTraces(trace(["Hello", "1"]), trace(["Hello", "2"]))).toEqual([
      'the display at 0.3 s shows "2" instead of "1" (line 2)',
    ]);
    expect(compareTraces(trace(["Hello"]), trace([]))).toEqual([
      'the display at 0.3 s shows nothing instead of "Hello" (line 1)',
    ]);
  });
});
