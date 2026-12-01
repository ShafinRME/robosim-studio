import { describe, expect, it } from "vitest";
import {
  METER_LIMITS,
  formatMeter,
  meterDisplay,
  type MeterMode,
} from "../parts/library/multimeter";
import { componentFor, requireComponent, requirePart } from "../parts/registry";
import { checkPart } from "../parts/part";
import { uprightFor } from "../schematic/symbols";
import { solveCircuitDc, type DcResult } from "./dc";
import { checkCircuit } from "./issues";
import { buildNetlist, type CircuitInput, type CircuitPart, type PinRef } from "./netlist";
import { createCircuitTransient } from "./transient";

/**
 * Day 19 (ADR 015): the multimeter reads V, A and Ω like a real handheld meter, needs no ground for Ω,
 * and explains wrong use in plain words. Values are checked against hand calculations.
 */

type Spec = readonly [designator: string, type: string, props?: Record<string, number | string>];

function circuit(
  parts: readonly Spec[],
  nets: readonly (readonly string[])[],
  { ground = true } = {},
): CircuitInput {
  const circuitParts: CircuitPart[] = parts.map(([designator, type, props = {}]) => ({
    id: designator.toLowerCase(),
    type,
    designator,
    pins: requireComponent(type).pins.map((p) => p.id),
    props,
  }));
  if (ground) {
    circuitParts.push({ id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} });
  }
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

const METER = "instrument.multimeter";
const METER_MODES_LIST: MeterMode[] = ["voltage", "current", "resistance"];
const meter = (mode: MeterMode, props: Record<string, number | string> = {}): Spec => [
  "XMM1",
  METER,
  { mode, ...props },
];

function solve(input: CircuitInput): Extract<DcResult, { ok: true }> {
  const result = solveCircuitDc(input, componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  return result;
}

const reading = (result: Extract<DcResult, { ok: true }>, mode: MeterMode, name = "XMM1") => {
  const value = result.parts
    .find((p) => p.designator === name)
    ?.readouts.find((r) => r.key === mode)?.value;
  if (value === undefined) throw new Error(`${name} has no ${mode} reading`);
  return value;
};

/** 10 V across R1 = R2 = 10 kΩ; the meter is added by each test. */
const divider: Spec[] = [
  ["V1", "source.dc-voltage", { voltage: 10 }],
  ["R1", "resistor", { resistance: 10e3 }],
  ["R2", "resistor", { resistance: 10e3 }],
];

describe("multimeter part", () => {
  it("is a valid part with one symbol per mode", () => {
    const part = requirePart(METER);
    expect(checkPart(part)).toEqual([]);
    expect(part.category).toBe("instrument");
    expect(part.designatorPrefix).toBe("XMM");
    expect(part.symbol.states?.map((s) => s.value)).toEqual(["current", "resistance"]);
    // The mode letter stays upright when the meter is turned: one mark set per mode.
    const marks = METER_MODES_LIST.map((mode) => JSON.stringify(uprightFor(part.symbol, { mode })));
    expect(new Set(marks).size).toBe(3);
    expect(marks.every((m) => m !== "[]")).toBe(true);
  });
});

describe("voltage (V)", () => {
  const nets = [
    ["V1.+", "R1.1"],
    ["R1.2", "R2.1", "XMM1.+"],
    ["V1.-", "R2.2", "XMM1.com", "0"],
  ];

  it("reads the voltage across a part (1 GΩ input barely loads it)", () => {
    const result = solve(circuit([...divider, meter("voltage")], nets));
    expect(reading(result, "voltage")).toBeCloseTo(5, 4);
    expect(formatMeter("voltage", reading(result, "voltage"))).toBe("5.000 V");
  });

  it("reads a negative voltage with the probes swapped", () => {
    const swapped = [
      ["V1.+", "R1.1"],
      ["R1.2", "R2.1", "XMM1.com"],
      ["V1.-", "R2.2", "XMM1.+", "0"],
    ];
    const result = solve(circuit([...divider, meter("voltage")], swapped));
    expect(formatMeter("voltage", reading(result, "voltage"))).toBe("−5.000 V");
  });

  it("shows loading with a low input resistance, as a real 10 MΩ meter would on 10 MΩ parts", () => {
    const parts: Spec[] = [
      ["V1", "source.dc-voltage", { voltage: 10 }],
      ["R1", "resistor", { resistance: 10e6 }],
      ["R2", "resistor", { resistance: 10e6 }],
      meter("voltage", { inputResistance: 10e6 }),
    ];
    // R2 ∥ 10 MΩ = 5 MΩ: 10 V · 5 / 15 = 3.333 V instead of 5 V.
    expect(reading(solve(circuit(parts, nets)), "voltage")).toBeCloseTo(10 / 3, 6);
  });

  it("follows a capacitor charging while the circuit runs (transient)", () => {
    const parts: Spec[] = [
      ["V1", "source.dc-voltage", { voltage: 5 }],
      ["R1", "resistor", { resistance: 1e3 }],
      ["C1", "capacitor", { capacitance: 1e-6 }],
      meter("voltage"),
    ];
    const rc = [
      ["V1.+", "R1.1"],
      ["R1.2", "C1.1", "XMM1.+"],
      ["V1.-", "C1.2", "XMM1.com", "0"],
    ];
    const start = createCircuitTransient(circuit(parts, rc), componentFor);
    if (!start.ok) throw new Error("transient did not start");
    for (const t of [0.5e-3, 1e-3, 3e-3]) {
      expect(start.run.advanceTo(t).ok).toBe(true);
      const value = start.run
        .sample()
        .parts.find((p) => p.designator === "XMM1")
        ?.readouts.find((r) => r.key === "voltage")?.value;
      expect(value).toBeCloseTo(5 * (1 - Math.exp(-t / 1e-3)), 3);
    }
  });
});

describe("current (A)", () => {
  /** 5 V, meter in series with 1 kΩ: 5 mA. */
  const parts: Spec[] = [
    ["V1", "source.dc-voltage", { voltage: 5 }],
    ["R1", "resistor", { resistance: 1e3 }],
    meter("current"),
  ];

  it("reads the current in series, positive when it enters the red probe", () => {
    const nets = [
      ["V1.+", "XMM1.+"],
      ["XMM1.com", "R1.1"],
      ["R1.2", "V1.-", "0"],
    ];
    const result = solve(circuit(parts, nets));
    expect(reading(result, "current")).toBeCloseTo(5e-3, 8);
    expect(formatMeter("current", reading(result, "current"))).toBe("5.000 mA");
    expect(result.issues).toEqual([]);
  });

  it("reads a negative current with the probes swapped", () => {
    const nets = [
      ["V1.+", "XMM1.com"],
      ["XMM1.+", "R1.1"],
      ["R1.2", "V1.-", "0"],
    ];
    expect(formatMeter("current", reading(solve(circuit(parts, nets)), "current"))).toBe(
      "−5.000 mA",
    );
  });

  it("warns when it is put across a supply: a short circuit that blows its fuse", () => {
    const across = [
      ["V1.+", "XMM1.+", "R1.1"],
      ["V1.-", "XMM1.com", "R1.2", "0"],
    ];
    const result = solve(circuit(parts, across));
    expect(formatMeter("current", reading(result, "current"))).toBe("OL");
    const misuse = result.issues.find((i) => i.code === "meter-misuse");
    expect(misuse?.severity).toBe("warning");
    expect(misuse?.message).toBe(
      "XMM1 is set to Current (A) but is connected across a voltage: 5 kA would flow and blow its fuse.",
    );
    expect(misuse?.hint).toContain("in series");
    expect(misuse?.parts).toEqual(["xmm1"]);
    const short = result.issues.find((i) => i.code === "short-circuit");
    expect(short?.message).toBe("V1 is short-circuited through XMM1: 5 kA would flow.");
  });
});

describe("resistance (Ω)", () => {
  const measure = (parts: Spec[], nets: (readonly string[])[], ground = false) =>
    reading(solve(circuit([...parts, meter("resistance")], nets, { ground })), "resistance");

  it("measures a resistor on its own, with no ground symbol (COM is the reference)", () => {
    for (const ohms of [1, 470, 4.7e3, 1e6, 47e6]) {
      const value = measure(
        [["R1", "resistor", { resistance: ohms }]],
        [
          ["R1.1", "XMM1.+"],
          ["R1.2", "XMM1.com"],
        ],
      );
      expect(value / ohms).toBeCloseTo(1, 9);
    }
    const value = measure(
      [["R1", "resistor", { resistance: 4.7e3 }]],
      [
        ["R1.1", "XMM1.+"],
        ["R1.2", "XMM1.com"],
      ],
    );
    expect(formatMeter("resistance", value)).toBe("4.700 kΩ");
  });

  it("measures series and parallel combinations, with or without a ground", () => {
    const parts: Spec[] = [
      ["R1", "resistor", { resistance: 1e3 }],
      ["R2", "resistor", { resistance: 2.2e3 }],
    ];
    const series = [
      ["XMM1.+", "R1.1"],
      ["R1.2", "R2.1"],
      ["R2.2", "XMM1.com"],
    ];
    expect(measure(parts, series)).toBeCloseTo(3200, 6);
    expect(measure(parts, [...series.slice(0, 2), ["R2.2", "XMM1.com", "0"]], true)).toBeCloseTo(
      3200,
      6,
    );
    const parallel = [
      ["XMM1.+", "R1.1", "R2.1"],
      ["XMM1.com", "R1.2", "R2.2"],
    ];
    expect(measure(parts, parallel)).toBeCloseTo((1e3 * 2.2e3) / 3.2e3, 6);
  });

  it("shows OL with nothing between the probes and 0 Ω with the probes joined", () => {
    const open = measure(
      [["R1", "resistor", { resistance: 1e3 }]],
      [
        ["R1.1", "XMM1.+"],
        ["R1.2", "R1.2"],
      ],
    );
    expect(meterDisplay("resistance", open)).toEqual({ digits: "OL", unit: "MΩ", overload: true });
    const result = solve(
      circuit(
        [["R1", "resistor", { resistance: 1e3 }], meter("resistance")],
        [
          ["XMM1.+", "XMM1.com", "R1.1"],
          ["R1.2", "0"],
        ],
      ),
    );
    expect(formatMeter("resistance", reading(result, "resistance"))).toBe("0.000 Ω");
    // Probes on one wire is not a "shorted part" for a meter.
    expect(result.issues.filter((i) => i.code === "shorted-part")).toEqual([]);
  });

  it("warns that the reading is wrong in a powered circuit", () => {
    const input = circuit(
      [...divider, meter("resistance")],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "R2.1", "XMM1.+"],
        ["V1.-", "R2.2", "XMM1.com", "0"],
      ],
    );
    const issues = checkCircuit(buildNetlist(input), componentFor);
    const misuse = issues.find((i) => i.code === "meter-misuse");
    expect(misuse?.message).toBe(
      "XMM1 is measuring resistance in a circuit with power (V1), so its reading is wrong.",
    );
    expect(misuse?.hint).toContain("Switch the power off");
  });

  it("does not warn when the measured part is not connected to the powered circuit", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1e3 }],
        ["R2", "resistor", { resistance: 2.2e3 }],
        meter("resistance"),
      ],
      [
        ["V1.+", "R1.1"],
        ["V1.-", "R1.2", "0"],
        ["R2.1", "XMM1.+"],
        ["R2.2", "XMM1.com"],
      ],
    );
    const result = solve(input);
    expect(result.issues.filter((i) => i.code === "meter-misuse")).toEqual([]);
    expect(reading(result, "resistance")).toBeCloseTo(2200, 6);
  });
});

describe("ground and reference", () => {
  it("still needs a ground for circuits without a meter", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1e3 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["V1.-", "R1.2"],
      ],
      { ground: false },
    );
    const result = solveCircuitDc(input, componentFor);
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain("no-ground");
  });

  it("measures a battery circuit with no ground from COM", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 9 }],
        ["R1", "resistor", { resistance: 1e3 }],
        ["R2", "resistor", { resistance: 2e3 }],
        meter("voltage"),
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "R2.1", "XMM1.+"],
        ["V1.-", "R2.2", "XMM1.com"],
      ],
      { ground: false },
    );
    expect(reading(solve(input), "voltage")).toBeCloseTo(6, 5);
  });

  it("does not change a grounded circuit (no tie where a ground already is)", () => {
    const nets = [
      ["V1.+", "R1.1"],
      ["R1.2", "R2.1", "XMM1.+"],
      ["V1.-", "R2.2", "0"],
      ["XMM1.com", "0"],
    ];
    const result = solve(circuit([...divider, meter("current")], nets));
    // The ammeter shorts R2: all of 10 V / 10 kΩ = 1 mA flows through it.
    expect(reading(result, "current")).toBeCloseTo(1e-3, 8);
  });
});

describe("meter display", () => {
  const cases: [MeterMode, number, string][] = [
    ["voltage", 5, "5.000 V"],
    ["voltage", 0.01234, "12.34 mV"],
    ["voltage", 0.99996, "1.000 V"],
    ["voltage", 123.456, "123.5 V"],
    ["voltage", 1e-9, "0.000 mV"],
    ["voltage", -1e-9, "0.000 mV"],
    ["voltage", -5, "−5.000 V"],
    ["voltage", 1500, "OL"],
    ["current", 0.005, "5.000 mA"],
    ["current", 2e-7, "0.200 µA"],
    ["current", 11, "OL"],
    ["resistance", 0, "0.000 Ω"],
    ["resistance", 1234, "1.234 kΩ"],
    ["resistance", 47e6, "47.00 MΩ"],
    ["resistance", 2e8, "OL"],
    ["resistance", -10, "OL"],
  ];
  it.each(cases)("%s %d → %s", (mode, value, text) => {
    expect(formatMeter(mode, value)).toBe(text);
  });

  it("goes over range exactly above the meter's limits", () => {
    expect(meterDisplay("voltage", METER_LIMITS.voltage).overload).toBe(false);
    expect(meterDisplay("current", METER_LIMITS.current * 1.0001).overload).toBe(true);
  });
});
