import { describe, expect, it } from "vitest";
import { LED_COLORS, LED_FORWARD_VOLTAGE, ledSaturationCurrent } from "../parts/library/led";
import { componentFor, requireComponent } from "../parts/registry";
import { solveCircuitDc, type DcResult } from "./dc";
import { THERMAL_VOLTAGE } from "./junction";
import type { CircuitInput, CircuitPart, PinRef } from "./netlist";

/**
 * Day 17: diodes, Zeners and LEDs behave physically. Every value is checked against an independent
 * reference: the textbook implicit diode equation I + Is = Is·exp((V − I·Rs)/nVt) solved by plain
 * bisection (no Lambert W), then the circuit equation solved by bisection too.
 */

type PartSpec = readonly [
  designator: string,
  type: string,
  props?: Record<string, number | string>,
];

function circuit(parts: readonly PartSpec[], nets: readonly (readonly string[])[]): CircuitInput {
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

function solve(parts: readonly PartSpec[], nets: readonly (readonly string[])[]) {
  const result: DcResult = solveCircuitDc(circuit(parts, nets), componentFor);
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join("; "));
  const readout = (designator: string, key: string) => {
    const value = result.parts
      .find((p) => p.designator === designator)
      ?.readouts.find((r) => r.key === key)?.value;
    if (value === undefined) throw new Error(`no ${key} for ${designator}`);
    return value;
  };
  return { result, readout, messages: result.issues.map((i) => i.message) };
}

/** Bisection on a function that changes sign once in [lo, hi]. */
function bisect(f: (x: number) => number, lo: number, hi: number): number {
  let flo = f(lo);
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm === 0) return mid;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Reference forward current at V: solves I + Is − Is·exp((V − I·Rs)/nVt) = 0 for I. */
function referenceCurrent(v: number, is: number, n: number, rs: number): number {
  const a = n * THERMAL_VOLTAGE;
  return bisect((i) => i + is - is * Math.exp((v - i * rs) / a), -is, Math.max(0, v) / rs + 1);
}

/** Reference: source vs, series resistor r, junction to ground → junction voltage. */
function referenceSeries(vs: number, r: number, is: number, n: number, rs: number) {
  const v = bisect((x) => (vs - x) / r - referenceCurrent(x, is, n, rs), 0, vs);
  return { v, i: (vs - v) / r };
}

const rel = (actual: number, expected: number) => Math.abs(actual - expected) / Math.abs(expected);

const V = "source.dc-voltage";
const I = "source.dc-current";
const R = "resistor";
const D4148 = "diode.1n4148";
const D4007 = "diode.1n4007";
const ZENER = "diode.zener";
const LED = "led";

describe("diodes (1N4148, 1N4007)", () => {
  it("1N4148 forward: 5 V through 1 kΩ (≈ 0.65 V, 4.35 mA), as the reference", () => {
    const { readout, messages } = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["D1", D4148],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "V1.-", "0"],
      ],
    );
    const ref = referenceSeries(5, 1_000, 2.52e-9, 1.752, 0.568);
    expect(rel(readout("D1", "voltage"), ref.v)).toBeLessThan(1e-6);
    expect(rel(readout("D1", "current"), ref.i)).toBeLessThan(1e-6);
    expect(readout("D1", "voltage")).toBeGreaterThan(0.6);
    expect(readout("D1", "voltage")).toBeLessThan(0.7);
    expect(messages).toEqual([]);
  });

  it("1N4148 reversed blocks: only nanoamps of leakage", () => {
    const { readout } = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 1_000 }],
        ["D1", D4148],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.k"],
        ["D1.a", "V1.-", "0"],
      ],
    );
    expect(readout("D1", "current")).toBeLessThan(0);
    expect(readout("D1", "current")).toBeGreaterThan(-3e-9);
    expect(readout("D1", "voltage")).toBeCloseTo(-5, 4);
  });

  it("1N4007 at 1 A drops about 0.9 V; 9 V through 10 Ω gives the reference current", () => {
    const atOneAmp = solve(
      [
        ["I1", I, { current: 1 }],
        ["D1", D4007],
      ],
      [
        ["I1.out", "D1.a"],
        ["I1.in", "D1.k", "0"],
      ],
    );
    expect(atOneAmp.readout("D1", "voltage")).toBeGreaterThan(0.85);
    expect(atOneAmp.readout("D1", "voltage")).toBeLessThan(0.95);
    const { readout } = solve(
      [
        ["V1", V, { voltage: 9 }],
        ["R1", R, { resistance: 10, powerRating: 10 }],
        ["D1", D4007],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "V1.-", "0"],
      ],
    );
    const ref = referenceSeries(9, 10, 7.02767e-9, 1.80803, 0.0341512);
    expect(rel(readout("D1", "current"), ref.i)).toBeLessThan(1e-6);
  });

  it("a rectifier straight across a supply: short circuit and rating, never Infinity", () => {
    const { readout, messages } = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["D1", D4007],
      ],
      [
        ["V1.+", "D1.a"],
        ["D1.k", "V1.-", "0"],
      ],
    );
    const current = readout("D1", "current");
    expect(Number.isFinite(current)).toBe(true);
    expect(current).toBeGreaterThan(100); // limited only by its 34 mΩ bulk resistance
    expect(messages[0]).toMatch(/^V1 is short-circuited through D1: \d+(\.\d+)? A would flow\.$/);
    expect(messages[1]).toMatch(/^D1 is beyond its rating: \d+(\.\d+)? A of 1 A\.$/);
  });

  it("a bridge rectifier on 10 V DC: two diode drops, current in = current out", () => {
    const { readout } = solve(
      [
        ["V1", V, { voltage: 10 }],
        ["D1", D4007],
        ["D2", D4007],
        ["D3", D4007],
        ["D4", D4007],
        ["RL", R, { resistance: 1_000 }],
      ],
      [
        // AC side: V1+ to D1.a / D3.k, V1− to D2.a / D4.k; DC side: + = D1.k, D2.k; − = D3.a, D4.a.
        ["V1.+", "D1.a", "D3.k"],
        ["V1.-", "D2.a", "D4.k", "0"],
        ["D1.k", "D2.k", "RL.1"],
        ["D3.a", "D4.a", "RL.2"],
      ],
    );
    const load = readout("RL", "voltage");
    expect(load).toBeGreaterThan(8.6);
    expect(load).toBeLessThan(8.9);
    expect(rel(readout("D1", "current"), readout("RL", "current"))).toBeLessThan(1e-6);
    expect(Math.abs(readout("D2", "current"))).toBeLessThan(1e-6); // reverse-biased half
  });
});

describe("Zener diode", () => {
  it("regulates: 12 V through 470 Ω holds about 5.17 V (5.1 V at 5 mA + 7 Ω × the rest)", () => {
    const { readout, messages } = solve(
      [
        ["V1", V, { voltage: 12 }],
        ["R1", R, { resistance: 470 }],
        ["D1", ZENER],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.k"],
        ["D1.a", "V1.-", "0"],
      ],
    );
    // Reference: |I| = 5 mA·exp((Vz − (5.1 − 0.035) − |I|·7)/Vt), with |I| = (12 − Vz)/470.
    const vz = bisect(
      (x) => {
        const i = (12 - x) / 470;
        return Math.log(i) - (Math.log(5e-3) + (x - 5.065 - i * 7) / THERMAL_VOLTAGE);
      },
      5,
      6,
    );
    expect(rel(-readout("D1", "voltage"), vz)).toBeLessThan(1e-6);
    expect(-readout("D1", "voltage")).toBeGreaterThan(5.12);
    expect(-readout("D1", "voltage")).toBeLessThan(5.2);
    expect(readout("D1", "current")).toBeCloseTo(-(12 - vz) / 470, 9);
    expect(messages).toEqual([]);
  });

  it("follows its Zener voltage setting and warns above its power rating", () => {
    const { readout, messages } = solve(
      [
        ["V1", V, { voltage: 24 }],
        ["R1", R, { resistance: 100, powerRating: 10 }],
        ["D1", ZENER, { zenerVoltage: 12 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.k"],
        ["D1.a", "V1.-", "0"],
      ],
    );
    expect(-readout("D1", "voltage")).toBeGreaterThan(12.6); // 12 V + 7 Ω × ~115 mA
    expect(-readout("D1", "voltage")).toBeLessThan(12.9);
    expect(messages).toEqual([
      expect.stringMatching(/^D1 is beyond its rating: 1\.\d+ W of 500 mW\.$/),
    ]);
  });

  it("conducts forward like a silicon diode (≈ 0.7 V)", () => {
    const { readout } = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 470 }],
        ["D1", ZENER],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "V1.-", "0"],
      ],
    );
    expect(readout("D1", "voltage")).toBeGreaterThan(0.65);
    expect(readout("D1", "voltage")).toBeLessThan(0.75);
  });
});

describe("LED", () => {
  const ledCircuit = (vs: number, r: number, color = "red") =>
    solve(
      [
        ["V1", V, { voltage: vs }],
        ["R1", R, { resistance: r }],
        ["LED1", LED, { color }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "LED1.a"],
        ["LED1.k", "V1.-", "0"],
      ],
    );

  it("Day 17 done-when: a red LED with 220 Ω on 5 V carries 13–14 mA and glows ~70 %", () => {
    const { readout, messages } = ledCircuit(5, 220);
    const ref = referenceSeries(5, 220, ledSaturationCurrent(2.0), 2, 10);
    expect(rel(readout("LED1", "current"), ref.i)).toBeLessThan(1e-6);
    expect(readout("LED1", "current")).toBeGreaterThan(0.013);
    expect(readout("LED1", "current")).toBeLessThan(0.0142);
    expect(readout("LED1", "voltage")).toBeGreaterThan(1.85);
    expect(readout("LED1", "voltage")).toBeLessThan(1.95);
    expect(readout("LED1", "brightness")).toBeCloseTo(readout("LED1", "current") / 0.02, 12);
    expect(messages).toEqual([]);
  });

  it("each colour has its forward voltage at 20 mA exactly", () => {
    for (const color of LED_COLORS) {
      const { readout } = solve(
        [
          ["I1", I, { current: 0.02 }],
          ["LED1", LED, { color }],
        ],
        [
          ["I1.out", "LED1.a"],
          ["I1.in", "LED1.k", "0"],
        ],
      );
      expect(readout("LED1", "voltage"), color).toBeCloseTo(LED_FORWARD_VOLTAGE[color], 6);
      expect(readout("LED1", "brightness"), color).toBeCloseTo(1, 9);
    }
  });

  it("a blue LED needs more voltage: on 3 V with 100 Ω it glows far less than a red one", () => {
    const red = ledCircuit(3, 100, "red").readout("LED1", "current");
    const blue = ledCircuit(3, 100, "blue").readout("LED1", "current"); // ≈ 1.3 mA
    expect(red).toBeGreaterThan(0.008);
    expect(blue).toBeLessThan(red / 5);
    expect(blue).toBeGreaterThan(0);
  });

  it("reversed it stays dark (brightness 0, no warnings)", () => {
    const { readout, messages } = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 220 }],
        ["LED1", LED],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "LED1.k"],
        ["LED1.a", "V1.-", "0"],
      ],
    );
    expect(Math.abs(readout("LED1", "current"))).toBeLessThan(1e-9);
    expect(readout("LED1", "brightness")).toBe(0);
    expect(messages).toEqual([]);
  });

  it("too small a resistor (47 Ω) or none at all: the burn-out warning", () => {
    const small = ledCircuit(5, 47);
    expect(small.readout("LED1", "current")).toBeGreaterThan(0.05);
    expect(small.messages).toEqual([
      expect.stringMatching(/^LED1 is beyond its rating: \d+(\.\d+)? mA of 30 mA\.$/),
    ]);
    const none = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["LED1", LED],
      ],
      [
        ["V1.+", "LED1.a"],
        ["LED1.k", "V1.-", "0"],
      ],
    );
    // Limited only by its 10 Ω internal resistance: about 0.3 A, finite.
    expect(none.readout("LED1", "current")).toBeGreaterThan(0.25);
    expect(none.readout("LED1", "current")).toBeLessThan(0.35);
    expect(none.messages).toEqual([
      expect.stringMatching(/^LED1 is beyond its rating: \d+ mA of 30 mA\.$/),
    ]);
  });

  it("two LEDs in series (red + green on 9 V, 330 Ω) and two anti-parallel (only one lights)", () => {
    const series = solve(
      [
        ["V1", V, { voltage: 9 }],
        ["R1", R, { resistance: 330 }],
        ["LED1", LED, { color: "red" }],
        ["LED2", LED, { color: "green" }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "LED1.a"],
        ["LED1.k", "LED2.a"],
        ["LED2.k", "V1.-", "0"],
      ],
    );
    const i = series.readout("LED1", "current");
    expect(rel(series.readout("LED2", "current"), i)).toBeLessThan(1e-9);
    expect(i).toBeGreaterThan(0.013);
    expect(i).toBeLessThan(0.0155);
    const anti = solve(
      [
        ["V1", V, { voltage: 5 }],
        ["R1", R, { resistance: 220 }],
        ["LED1", LED],
        ["LED2", LED],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "LED1.a", "LED2.k"],
        ["LED1.k", "LED2.a", "V1.-", "0"],
      ],
    );
    expect(anti.readout("LED1", "brightness")).toBeGreaterThan(0.6);
    expect(anti.readout("LED2", "brightness")).toBe(0);
  });
});

describe("when Newton cannot settle", () => {
  it("says so in plain words, naming the non-linear part (never NaN)", () => {
    // A test-only element whose current is atan(v): it can never take the 2 A pushed into it.
    const resistor = requireComponent(R);
    const atan = {
      ...resistor,
      type: "test.atan",
      properties: [],
      create: ({ nodes: [a = 0, b = 0] }: { nodes: readonly number[] }) => ({
        stamp: () => undefined,
        stampNonlinear(
          ctx: Parameters<NonNullable<ReturnType<typeof resistor.create>["stampNonlinear"]>>[0],
          guess: Parameters<NonNullable<ReturnType<typeof resistor.create>["stampNonlinear"]>>[1],
        ) {
          const v = guess.voltage(a) - guess.voltage(b);
          const g = 1 / (1 + v * v);
          ctx.conductance(a, b, g);
          ctx.current(a, b, Math.atan(v) - g * v);
        },
        report: () => [],
      }),
    };
    const lookup = (type: string) => (type === "test.atan" ? atan : componentFor(type));
    const input = circuit([["I1", I, { current: 2 }]], [["I1.in", "0"]]);
    input.parts.push({
      id: "x1",
      type: "test.atan",
      designator: "X1",
      pins: ["1", "2"],
      props: {},
    });
    input.connections.push([
      { part: "x1", pin: "1" },
      { part: "i1", pin: "out" },
    ]);
    input.connections.push([
      { part: "x1", pin: "2" },
      { part: "gnd", pin: "1" },
    ]);
    const result = solveCircuitDc(input, lookup);
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toMatchObject({
      code: "no-convergence",
      message: "The circuit with X1 did not settle on an answer.",
      parts: ["x1"],
    });
  });
});

describe("examples behave physically (Day 17)", () => {
  it("the LED resistor rule R = (Vs − Vf) / 20 mA gives exactly 20 mA, every colour and supply", () => {
    for (const color of LED_COLORS) {
      for (const supply of [3.3, 5, 9, 12]) {
        const vf = LED_FORWARD_VOLTAGE[color];
        if (supply <= vf) continue;
        const { readout, messages } = solve(
          [
            ["V1", V, { voltage: supply }],
            ["R1", R, { resistance: (supply - vf) / 0.02, powerRating: 10 }],
            ["LED1", LED, { color }],
          ],
          [
            ["V1.+", "R1.1"],
            ["R1.2", "LED1.a"],
            ["LED1.k", "V1.-", "0"],
          ],
        );
        expect(readout("LED1", "current"), `${color} on ${supply} V`).toBeCloseTo(0.02, 8);
        expect(messages, `${color} on ${supply} V`).toEqual([]);
      }
    }
  });

  it("an LED stays dark below its turn-on voltage and gets brighter with the supply", () => {
    const brightness = (supply: number) =>
      solve(
        [
          ["V1", V, { voltage: supply }],
          ["R1", R, { resistance: 100 }],
          ["LED1", LED],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "LED1.a"],
          ["LED1.k", "V1.-", "0"],
        ],
      ).readout("LED1", "brightness");
    expect(brightness(1.2)).toBeLessThan(0.005); // under 0.1 mA: no glow in the studio
    const levels = [2, 2.5, 3, 4, 5].map(brightness);
    for (let k = 1; k < levels.length; k++)
      expect(levels[k]).toBeGreaterThan(levels[k - 1] as number);
  });

  it("reverse-polarity protection: a series 1N4007 passes 9 V less ~0.75 V, and blocks it reversed", () => {
    const load = (reversed: boolean) =>
      solve(
        [
          ["V1", V, { voltage: 9 }],
          ["D1", D4007],
          ["RL", R, { resistance: 1_000 }],
        ],
        [
          [reversed ? "V1.-" : "V1.+", "D1.a"],
          ["D1.k", "RL.1"],
          ["RL.2", reversed ? "V1.+" : "V1.-", "0"],
        ],
      ).readout("RL", "voltage");
    expect(load(false)).toBeGreaterThan(8.2);
    expect(load(false)).toBeLessThan(8.35);
    expect(Math.abs(load(true))).toBeLessThan(1e-5);
  });

  it("a Zener regulator holds its voltage from 10 kΩ to 1 kΩ load, and drops out at 100 Ω", () => {
    const output = (load: number) =>
      solve(
        [
          ["V1", V, { voltage: 12 }],
          ["R1", R, { resistance: 330 }],
          ["D1", ZENER],
          ["RL", R, { resistance: load }],
        ],
        [
          ["V1.+", "R1.1"],
          ["R1.2", "D1.k", "RL.1"],
          ["D1.a", "RL.2", "V1.-", "0"],
        ],
      ).readout("RL", "voltage");
    const light = output(10_000);
    const heavy = output(1_000);
    expect(light).toBeGreaterThan(5.1);
    expect(light - heavy).toBeLessThan(0.1); // load regulation
    expect(heavy).toBeGreaterThan(5.05);
    // 12 V through 330 Ω into 100 Ω is only 2.8 V: the Zener is off, plain divider.
    expect(output(100)).toBeCloseTo((12 * 100) / 430, 3);
  });
});
