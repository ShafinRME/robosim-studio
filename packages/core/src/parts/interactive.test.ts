import { describe, expect, it } from "vitest";
import type { PropValue } from "../circuit/component";
import { solveCircuitDc } from "../circuit/dc";
import type { CircuitInput, CircuitPart, PinRef } from "../circuit/netlist";
import { ldrResistance } from "./library/ldr";
import { ntcResistance } from "./library/ntc-thermistor";
import { componentFor, requireComponent } from "./registry";

/** ADR 017 parts: push buttons, LDR and NTC thermistor against their datasheet formulas. */

type Spec = readonly [designator: string, type: string, props?: Record<string, PropValue>];

function circuit(parts: readonly Spec[], nets: readonly (readonly string[])[]): CircuitInput {
  const circuitParts: CircuitPart[] = parts.map(([designator, type, props = {}]) => ({
    id: designator.toLowerCase(),
    type,
    designator,
    pins: requireComponent(type).pins.map((p) => p.id),
    props,
  }));
  circuitParts.push({ id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} });
  const ref = (text: string): PinRef => {
    if (text === "0") return { part: "gnd", pin: "1" };
    const [designator = "", pin = ""] = text.split(".");
    return { part: designator.toLowerCase(), pin };
  };
  const connections: [PinRef, PinRef][] = [];
  for (const net of nets) {
    const [first, ...rest] = net.map(ref);
    for (const other of rest) connections.push([first as PinRef, other]);
  }
  return { parts: circuitParts, connections, labels: [] };
}

/** 5 V → R1 10 kΩ → OUT → sensor → ground: the voltage at OUT. */
function divider(type: string, props: Record<string, PropValue>): number {
  const result = solveCircuitDc(
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 10_000 }],
        ["S1", type, props],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "S1.1"],
        ["V1.-", "S1.2", "0"],
      ],
    ),
    componentFor,
  );
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const net = result.nets.find((n) => n.pins.some((p) => p.part === "s1" && p.pin === "1"));
  return net?.voltage ?? Number.NaN;
}

describe("LDR (sensor.ldr)", () => {
  it("follows R = R10 · (E / 10 lx)^−γ, capped at the dark resistance", () => {
    expect(ldrResistance(10, 10_000, 0.7, 1e6)).toBeCloseTo(10_000, 6);
    expect(ldrResistance(100, 10_000, 0.7, 1e6)).toBeCloseTo(1995.262, 2);
    expect(ldrResistance(1000, 10_000, 0.7, 1e6)).toBeCloseTo(398.107, 2);
    expect(ldrResistance(0.01, 10_000, 0.7, 1e6)).toBe(1e6); // 1.26 MΩ by the formula: capped
    expect(ldrResistance(0, 10_000, 0.7, 1e6)).toBe(1e6);
  });

  it("in a divider: 10 lx gives half the supply, brighter pulls the output down", () => {
    expect(divider("sensor.ldr", { light: 10 })).toBeCloseTo(2.5, 4);
    const office = divider("sensor.ldr", { light: 500 });
    expect(office).toBeCloseTo((5 * 646.8) / (10_000 + 646.8), 2);
    expect(divider("sensor.ldr", { light: 0 })).toBeCloseTo((5 * 1e6) / (1e6 + 10_000), 4);
  });
});

describe("NTC thermistor (sensor.ntc-thermistor)", () => {
  it("follows the β model: 10 kΩ / 3950 K", () => {
    expect(ntcResistance(25, 10_000, 3950)).toBeCloseTo(10_000, 6);
    expect(ntcResistance(0, 10_000, 3950)).toBeCloseTo(33_620.6, 0);
    expect(ntcResistance(50, 10_000, 3950)).toBeCloseTo(3588.18, 1);
    expect(ntcResistance(100, 10_000, 3950)).toBeCloseTo(697.52, 1);
  });

  it("in a divider: 25 °C gives half the supply, warmer pulls the output down", () => {
    expect(divider("sensor.ntc-thermistor", { temperature: 25 })).toBeCloseTo(2.5, 4);
    expect(divider("sensor.ntc-thermistor", { temperature: 50 })).toBeCloseTo(
      (5 * 3588.18) / (10_000 + 3588.18),
      3,
    );
  });
});

describe("push buttons (switch.push-button, switch.push-button-nc)", () => {
  // 5 V → button → R1 1 kΩ → ground: the current through R1.
  function current(type: string, pressed: boolean): number {
    const result = solveCircuitDc(
      circuit(
        [
          ["V1", "source.dc-voltage", { voltage: 5 }],
          ["SW1", type, { pressed }],
          ["R1", "resistor", { resistance: 1000 }],
        ],
        [
          ["V1.+", "SW1.1"],
          ["SW1.2", "R1.1"],
          ["V1.-", "R1.2", "0"],
        ],
      ),
      componentFor,
    );
    if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
    return result.parts.find((p) => p.id === "r1")?.readouts.find((r) => r.key === "current")
      ?.value as number;
  }

  it("NO connects only while pressed", () => {
    expect(current("switch.push-button", false)).toBeCloseTo(0, 7);
    expect(current("switch.push-button", true)).toBeCloseTo(5e-3, 7);
  });

  it("NC breaks only while pressed", () => {
    expect(current("switch.push-button-nc", false)).toBeCloseTo(5e-3, 7);
    expect(current("switch.push-button-nc", true)).toBeCloseTo(0, 7);
  });

  it("Pressed is a live, momentary property (never saved)", () => {
    const pressed = requireComponent("switch.push-button").properties.find(
      (p) => p.key === "pressed",
    );
    expect(pressed).toMatchObject({ live: true, momentary: true, default: false });
  });
});
