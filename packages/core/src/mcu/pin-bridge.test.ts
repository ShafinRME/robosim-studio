/**
 * The Uno's pins in a solved circuit (ADR 028 §2, Day 35): the saturating driver and the clamp
 * diodes as the circuit sees them, checked against the datasheet numbers.
 */
import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { componentFor } from "../parts/registry";
import { encodeDrive } from "../parts/library/arduino-uno";
import type { PinMode } from "./electrical";

const drive = (modes: Record<string, PinMode>) => encodeDrive(new Map(Object.entries(modes)));

function solve(
  modes: Record<string, PinMode>,
  parts: Parameters<typeof circuit>[0],
  nets: Parameters<typeof circuit>[1],
) {
  const input = circuit(
    [["A1", "board.arduino-uno", { program: "none", drive: drive(modes) }], ...parts],
    [["A1.GND", "0"], ...nets],
  );
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  const board = result.parts.find((p) => p.id === "a1")!;
  const read = (key: string) => board.readouts.find((r) => r.key === key)?.value ?? NaN;
  const net = (pin: string) =>
    result.nets.find((n) => n.pins.some((p) => p.part === "a1" && p.pin === pin))?.voltage ?? NaN;
  return { read, net, result };
}

describe("Uno output driver", () => {
  it("drives an LED through 220 Ω: about 4.7 V at the pin and 12–13 mA (25 Ω inside)", () => {
    const { read } = solve(
      { D13: "output-high" },
      [
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["A1.D13", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "0"],
      ],
    );
    expect(read("v_D13")).toBeCloseTo(4.68, 1);
    expect(read("i_D13")).toBeGreaterThan(0.012);
    expect(read("i_D13")).toBeLessThan(0.013);
  });

  it("a pin shorted to GND does not draw an impossible current: ≈ 100 mA, not 200 mA", () => {
    const { read } = solve({ D13: "output-high" }, [], [["A1.D13", "0"]]);
    expect(read("i_D13")).toBeGreaterThan(0.095);
    expect(read("i_D13")).toBeLessThan(0.1);
    expect(read("v_D13")).toBeCloseTo(0, 6);
  });

  it("a heavy load pulls the pin away from the rail (100 Ω: ≈ 4 V, 40 mA)", () => {
    const { read } = solve(
      { D9: "output-high" },
      [["R1", "resistor", { resistance: 100 }]],
      [
        ["A1.D9", "R1.1"],
        ["R1.2", "0"],
      ],
    );
    // Linear 25 Ω would give 4.0 V / 40 mA; the driver is starting to saturate.
    expect(read("v_D9")).toBeGreaterThan(3.8);
    expect(read("v_D9")).toBeLessThan(4.0);
    expect(read("i_D9")).toBeCloseTo(read("v_D9") / 100, 6);
  });

  it("an output low sinks current from 5 V through a resistor", () => {
    const { read } = solve(
      { D4: "output-low" },
      [["R1", "resistor", { resistance: 1000 }]],
      [
        ["A1.V5", "R1.1"],
        ["R1.2", "A1.D4"],
      ],
    );
    expect(read("v_D4")).toBeCloseTo((5 * 25) / 1025, 2);
    expect(read("i_D4")).toBeCloseTo(-5 / 1025, 4);
  });
});

describe("Uno clamp diodes", () => {
  it("12 V through 10 kΩ into an input: the pin is held near 5.6 V, 0.6–0.7 mA flows", () => {
    const { net, result } = solve(
      {},
      [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["R1", "resistor", { resistance: 10e3 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "A1.D2"],
        ["V1.-", "0"],
      ],
    );
    const v = net("D2");
    expect(v).toBeGreaterThan(5.5);
    expect(v).toBeLessThan(5.7);
    const r1 = result.parts.find((p) => p.id === "r1")!;
    const amps = r1.readouts.find((r) => r.key === "current")!.value;
    expect(Math.abs(amps)).toBeGreaterThan(0.6e-3);
    expect(Math.abs(amps)).toBeLessThan(0.7e-3);
  });

  it("−5 V through 10 kΩ: the lower clamp holds the pin near −0.5 V", () => {
    const { net } = solve(
      {},
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 10e3 }],
      ],
      [
        ["V1.-", "R1.1"],
        ["R1.2", "A1.D3"],
        ["V1.+", "0"],
      ],
    );
    expect(net("D3")).toBeLessThan(-0.45);
    expect(net("D3")).toBeGreaterThan(-0.65);
  });

  it("an input inside the rails draws nothing (a 3.3 V signal through 1 kΩ: < 1 µA)", () => {
    const { result } = solve(
      { D2: "input" },
      [
        ["V1", "source.dc-voltage", { voltage: 3.3 }],
        ["R1", "resistor", { resistance: 1000 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "A1.D2"],
        ["V1.-", "0"],
      ],
    );
    const r1 = result.parts.find((p) => p.id === "r1")!;
    expect(Math.abs(r1.readouts.find((r) => r.key === "current")!.value)).toBeLessThan(1e-6);
  });
});

describe("Uno inputs", () => {
  it("an input wired only to an LED sits at 0 V: the clamps push no current between the rails", () => {
    const { net, result } = solve(
      {},
      [
        ["R1", "resistor", { resistance: 220 }],
        ["D1", "led", { color: "red" }],
      ],
      [
        ["A1.D13", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "0"],
      ],
    );
    expect(Math.abs(net("D13"))).toBeLessThan(1e-6);
    const led = result.parts.find((p) => p.id === "d1")!;
    expect(Math.abs(led.readouts.find((r) => r.key === "current")!.value)).toBeLessThan(1e-12);
  });
});
