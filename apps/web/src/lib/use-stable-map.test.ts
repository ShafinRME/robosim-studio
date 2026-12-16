import { describe, expect, it } from "vitest";
import { createMapStabilizer, sameData } from "./use-stable-map";

describe("sameData", () => {
  it("compares plain data by content", () => {
    expect(sameData({ color: "red", level: 0.7 }, { color: "red", level: 0.7 })).toBe(true);
    expect(sameData({ a: [1, 2, { b: 3 }] }, { a: [1, 2, { b: 3 }] })).toBe(true);
    expect(sameData({ level: 0.7 }, { level: 0.71 })).toBe(false);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameData([1], { 0: 1 })).toBe(false);
    expect(sameData(Number.NaN, Number.NaN)).toBe(true);
  });
});

describe("createMapStabilizer (Day 31: live values keep their identity when unchanged)", () => {
  it("reuses unchanged entries and the whole map when nothing changed", () => {
    const stabilize = createMapStabilizer<{ level: number }>();
    const first = stabilize(
      new Map([
        ["d1", { level: 0.5 }],
        ["d2", { level: 0.2 }],
      ]),
    );
    const same = stabilize(
      new Map([
        ["d1", { level: 0.5 }],
        ["d2", { level: 0.2 }],
      ]),
    );
    expect(same).toBe(first);

    const next = stabilize(
      new Map([
        ["d1", { level: 0.5 }],
        ["d2", { level: 0.9 }],
      ]),
    );
    expect(next).not.toBe(first);
    expect(next.get("d1")).toBe(first.get("d1"));
    expect(next.get("d2")).toEqual({ level: 0.9 });
  });

  it("always has the content of the newest map (an entry gone or added is a change)", () => {
    const stabilize = createMapStabilizer<number>();
    stabilize(new Map([["a", 1]]));
    expect([...stabilize(new Map([["b", 1]]))]).toEqual([["b", 1]]);
    expect([...stabilize(new Map())]).toEqual([]);
  });
});
