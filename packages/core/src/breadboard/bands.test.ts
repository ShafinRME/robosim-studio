import { describe, expect, it } from "vitest";
import { resistorBands } from "./bands";

describe("resistor colour bands", () => {
  it("reads like a real resistor", () => {
    expect(resistorBands(330)).toEqual(["orange", "orange", "brown", "gold"]);
    expect(resistorBands(10_000)).toEqual(["brown", "black", "orange", "gold"]);
    expect(resistorBands(4700)).toEqual(["yellow", "violet", "red", "gold"]);
    expect(resistorBands(220)).toEqual(["red", "red", "brown", "gold"]);
    expect(resistorBands(1)).toEqual(["brown", "black", "gold", "gold"]);
    expect(resistorBands(0.47)).toEqual(["yellow", "violet", "silver", "gold"]);
    expect(resistorBands(1e6)).toEqual(["brown", "black", "green", "gold"]);
    expect(resistorBands(66)).toEqual(["blue", "blue", "black", "gold"]);
  });
  it("rounds to two digits and refuses what has no code", () => {
    expect(resistorBands(996)).toEqual(["brown", "black", "red", "gold"]);
    expect(resistorBands(0)).toBeNull();
    expect(resistorBands(Number.NaN)).toBeNull();
  });
});
