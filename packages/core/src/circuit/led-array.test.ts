import { describe, expect, it } from "vitest";
import { componentFor } from "../parts/registry";
import { solveCircuitDc } from "./dc";
import type { CircuitInput } from "./netlist";
import { testCircuit, type TestPart } from "./testing";
import { ledBrightness } from "./led-array";
import { createCircuitTransient } from "./transient";

/** Day 23: the 7-segment display and the RGB LED (ADR 019 §6) are LED arrays. */

function dc(input: CircuitInput) {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const value = (designator: string, key: string) =>
    result.parts.find((p) => p.designator === designator)?.readouts.find((r) => r.key === key)
      ?.value ?? Number.NaN;
  return { value, issues: result.issues.map((i) => i.message) };
}

/** Current of a single LED of `color` from 5 V through 220 Ω. */
function singleLed(color: string, resistance = 220) {
  return dc(
    testCircuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance }],
        ["LED1", "led", { color }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "LED1.a"],
        ["V1.-", "LED1.k", "0"],
      ],
    ),
  ).value("LED1", "current");
}

describe("7-segment display", () => {
  /** "7" on a common-cathode display: a, b and c through 220 Ω each from 5 V. */
  function seven(props: Record<string, string | number> = {}, resistance = 220) {
    const parts: TestPart[] = [
      ["V1", "source.dc-voltage", { voltage: 5 }],
      ["DS1", "display.7seg", props],
      ["RA", "resistor", { resistance }],
      ["RB", "resistor", { resistance }],
      ["RC", "resistor", { resistance }],
    ];
    return testCircuit(parts, [
      ["V1.+", "RA.1", "RB.1", "RC.1"],
      ["RA.2", "DS1.a"],
      ["RB.2", "DS1.b"],
      ["RC.2", "DS1.c"],
      ["V1.-", "DS1.com", "0"],
    ]);
  }

  it("lights exactly the driven segments, each like a single LED of its colour", () => {
    const { value } = dc(seven());
    const one = singleLed("red");
    expect(one).toBeCloseTo(0.0136, 3);
    for (const s of ["a", "b", "c"]) expect(value("DS1", `seg.${s}`)).toBeCloseTo(one / 0.02, 9);
    for (const s of ["d", "e", "f", "g", "dp"]) expect(value("DS1", `seg.${s}`)).toBeLessThan(1e-9);
    expect(value("DS1", "current")).toBeCloseTo(one, 9);
    expect(value("DS1", "commonCurrent")).toBeCloseTo(3 * one, 9);
  });

  it("uses the chosen colour's forward voltage", () => {
    const { value } = dc(seven({ color: "blue" }));
    expect(value("DS1", "current")).toBeCloseTo(singleLed("blue"), 9);
  });

  it("stays dark when a common-anode display is wired as common cathode", () => {
    const { value } = dc(seven({ common: "anode" }));
    for (const s of ["a", "b", "c"]) expect(value("DS1", `seg.${s}`)).toBeLessThan(1e-9);
    expect(Math.abs(value("DS1", "current"))).toBeLessThan(1e-9);
  });

  it("lights a common-anode display with COM high and the segment pulled low", () => {
    const { value } = dc(
      testCircuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["DS1", "display.7seg", { common: "anode" }],
          ["RG", "resistor", { resistance: 220 }],
        ],
        [
          ["V1.+", "DS1.com"],
          ["DS1.g", "RG.1"],
          ["V1.-", "RG.2", "0"],
        ],
      ),
    );
    expect(value("DS1", "seg.g")).toBeCloseTo(singleLed("red") / 0.02, 9);
    expect(value("DS1", "seg.a")).toBeLessThan(1e-9);
  });

  it("warns when a segment gets more than its maximum current", () => {
    const { value, issues } = dc(seven({}, 47));
    expect(value("DS1", "current")).toBeGreaterThan(0.03);
    expect(issues.some((m) => m.startsWith("DS1 is beyond its rating"))).toBe(true);
  });

  it("runs in Run like in DC", () => {
    const started = createCircuitTransient(seven(), componentFor);
    if (!started.ok) throw new Error("no run");
    started.run.advanceTo(1e-3);
    const seg = started.run
      .sample()
      .parts.find((p) => p.designator === "DS1")
      ?.readouts.find((r) => r.key === "seg.a")?.value;
    expect(seg).toBeCloseTo(singleLed("red") / 0.02, 6);
  });
});

describe("RGB LED", () => {
  function rgb(props: Record<string, string> = {}, drive = ["r", "g", "b"]) {
    const parts: TestPart[] = [
      ["V1", "source.dc-voltage", { voltage: 5 }],
      ["LED1", "led.rgb", props],
      ...drive.map((p): TestPart => [`R${p.toUpperCase()}`, "resistor", { resistance: 220 }]),
    ];
    return testCircuit(parts, [
      ["V1.+", ...drive.map((p) => `R${p.toUpperCase()}.1`)],
      ...drive.map((p) => [`R${p.toUpperCase()}.2`, `LED1.${p}`]),
      ["V1.-", "LED1.com", "0"],
    ]);
  }

  it("red has a lower forward voltage than green and blue, so it draws more", () => {
    const { value } = dc(rgb());
    expect(value("LED1", "red")).toBeCloseTo(singleLed("red") / 0.02, 9);
    expect(value("LED1", "blue")).toBeCloseTo(singleLed("blue") / 0.02, 9);
    expect(value("LED1", "green")).toBeCloseTo(value("LED1", "blue"), 12);
    expect(value("LED1", "red")).toBeGreaterThan(value("LED1", "green"));
  });

  it("lights only the colours that are driven", () => {
    const { value } = dc(rgb({}, ["b"]));
    expect(value("LED1", "blue")).toBeGreaterThan(0.3);
    expect(value("LED1", "red")).toBeLessThan(1e-9);
    expect(value("LED1", "green")).toBeLessThan(1e-9);
  });

  it("common anode: dark when wired as common cathode", () => {
    const { value } = dc(rgb({ common: "anode" }));
    expect(value("LED1", "red")).toBeLessThan(1e-9);
  });
});

describe("ledBrightness", () => {
  it("leakage below 1 nA reads 0 %, never a figure like 4e-36 %", () => {
    expect(ledBrightness(4e-38, 0.02)).toBe(0);
    expect(ledBrightness(-5e-12, 0.02)).toBe(0);
    expect(ledBrightness(0.01, 0.02)).toBe(0.5);
  });
});
