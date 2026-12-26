import { describe, expect, it } from "vitest";
import { BOUNCE, MAX_BOUNCE } from "../parts/push-button";
import { componentFor, requireComponent } from "../parts/registry";
import type { PropValue } from "./component";
import { liveChanges } from "./live";
import type { CircuitInput, CircuitPart, PinRef } from "./netlist";
import { createCircuitTransient, type TransientRun } from "./transient";

/** ADR 017: live values reach a running circuit without starting it again. */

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

function start(input: CircuitInput): TransientRun {
  const started = createCircuitTransient(input, componentFor);
  if (!started.ok) throw new Error(started.issues.map((i) => i.message).join("; "));
  return started.run;
}

const readout = (run: TransientRun, part: string, key: string): number => {
  const found = run
    .sample()
    .parts.find((p) => p.id === part)
    ?.readouts.find((r) => r.key === key);
  if (!found) throw new Error(`no ${key} on ${part}`);
  return found.value;
};

// 10 V → SW1 → R1 1 kΩ → C1 1 µF → ground (τ = 1 ms).
const rcWithSwitch = () =>
  circuit(
    [
      ["V1", "source.dc-voltage", { voltage: 10 }],
      ["SW1", "switch.spst", { closed: false }],
      ["R1", "resistor", { resistance: 1000 }],
      ["C1", "capacitor", { capacitance: 1e-6 }],
    ],
    [
      ["V1.+", "SW1.1"],
      ["SW1.2", "R1.1"],
      ["R1.2", "C1.1"],
      ["V1.-", "C1.2", "0"],
    ],
  );

// 5 V across a 10 kΩ pot; the wiper is read against ground.
const potDivider = (position = 0.5) =>
  circuit(
    [
      ["V1", "source.dc-voltage", { voltage: 5 }],
      ["RV1", "resistor.potentiometer", { resistance: 10_000, position }],
    ],
    [
      ["V1.+", "RV1.1"],
      ["V1.-", "RV1.2", "0"],
    ],
  );

describe("TransientRun.setProps (ADR 017)", () => {
  it("closing a switch mid-run charges the capacitor from that moment, without a restart", () => {
    const run = start(rcWithSwitch());
    expect(run.advanceTo(2e-3).ok).toBe(true);
    // Only the open contact's 10 nA leakage: 20 µV after 2 ms.
    expect(readout(run, "c1", "voltage")).toBeCloseTo(0, 3);
    expect(run.setProps([{ part: "sw1", key: "closed", value: true }])).toEqual({ ok: true });
    expect(run.time).toBe(2e-3); // time goes on, it does not jump back to 0
    for (const after of [0.5e-3, 1e-3, 2e-3, 5e-3]) {
      expect(run.advanceTo(2e-3 + after).ok).toBe(true);
      const expected = 10 * (1 - Math.exp(-after / 1e-3));
      expect(readout(run, "c1", "voltage")).toBeCloseTo(expected, 2);
    }
  });

  it("opening the switch again keeps the capacitor's charge", () => {
    const run = start(rcWithSwitch());
    run.setProps([{ part: "sw1", key: "closed", value: true }]);
    run.advanceTo(1e-3);
    const charged = readout(run, "c1", "voltage");
    expect(charged).toBeCloseTo(10 * (1 - Math.exp(-1)), 2);
    run.setProps([{ part: "sw1", key: "closed", value: false }]);
    run.advanceTo(3e-3);
    // Only the 1 GΩ open contact: τ = 1000 s, so it holds its charge.
    expect(readout(run, "c1", "voltage")).toBeCloseTo(charged, 4);
  });

  it("a turned pot shows its new wiper voltage at once, even before time moves (paused)", () => {
    const run = start(potDivider(0.5));
    run.advanceTo(1e-3);
    expect(readout(run, "rv1", "wiper")).toBeCloseTo(2.5, 6);
    run.setProps([{ part: "rv1", key: "position", value: 0.2 }]);
    // Wiper to pin 2 (ground) is the rest of the track: 5 V × (1 − 0.2).
    expect(readout(run, "rv1", "wiper")).toBeCloseTo(4, 6);
    run.advanceTo(2e-3);
    expect(readout(run, "rv1", "wiper")).toBeCloseTo(4, 6);
  });

  it("refuses what is not a live value and changes nothing", () => {
    const run = start(potDivider(0.5));
    expect(run.setProps([{ part: "rv1", key: "resistance", value: 1 }])).toMatchObject({
      ok: false,
    });
    expect(run.setProps([{ part: "nope", key: "position", value: 0.1 }])).toMatchObject({
      ok: false,
    });
    expect(run.setProps([{ part: "rv1", key: "position", value: 7 }])).toMatchObject({
      ok: false,
    });
    // A refused batch leaves even its valid changes out.
    expect(
      run.setProps([
        { part: "rv1", key: "position", value: 0.1 },
        { part: "rv1", key: "position", value: "x" },
      ]),
    ).toMatchObject({ ok: false });
    expect(readout(run, "rv1", "wiper")).toBeCloseTo(2.5, 6);
  });
});

describe("liveChanges (ADR 017)", () => {
  it("is empty when nothing changed", () => {
    expect(liveChanges(potDivider(0.5), potDivider(0.5), componentFor)).toEqual([]);
  });

  it("lists only the live values that changed", () => {
    expect(liveChanges(potDivider(0.5), potDivider(0.3), componentFor)).toEqual([
      { part: "rv1", key: "position", value: 0.3 },
    ]);
  });

  it("a live value removed from the props goes back to its default", () => {
    const before = potDivider(0.3);
    const after = potDivider(0.3);
    delete (after.parts[1] as { props: Record<string, PropValue> }).props.position;
    expect(liveChanges(before, after, componentFor)).toEqual([
      { part: "rv1", key: "position", value: 0.5 },
    ]);
  });

  it("is null (start again) when a design value, a wire or a part changed", () => {
    const base = potDivider(0.5);
    const resistance = potDivider(0.5);
    (resistance.parts[1] as { props: Record<string, PropValue> }).props.resistance = 1000;
    expect(liveChanges(base, resistance, componentFor)).toBeNull();
    const rewired = { ...base, connections: base.connections.slice(1) };
    expect(liveChanges(base, rewired, componentFor)).toBeNull();
    const fewer = { ...base, parts: base.parts.slice(1) };
    expect(liveChanges(base, fewer, componentFor)).toBeNull();
  });
});

describe("contact bounce of a push button (ADR 036 §5)", () => {
  // 5 V → R1 1 kΩ → D; the button joins D to ground. With C1 the solver takes real steps.
  const pulledUp = (type: string, bounce: number, capacitance?: number) =>
    circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["SW1", type, { bounce }],
        ...(capacitance ? ([["C1", "capacitor", { capacitance }]] as const) : []),
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "SW1.1", ...(capacitance ? ["C1.1"] : [])],
        ["V1.-", "SW1.2", "0", ...(capacitance ? ["C1.2"] : [])],
      ],
    );
  /** The contact (1 = made) between every two bounce edges, then at rest. */
  function levels(run: TransientRun, from: number, bounce: number) {
    const edges = [0, ...BOUNCE, 1.5];
    return edges.slice(1).map((edge, n) => {
      const middle = from + ((edges[n]! + edge) / 2) * bounce;
      expect(run.advanceTo(middle).ok).toBe(true);
      return readout(run, "sw1", "voltage") < 2.5 ? 1 : 0;
    });
  }

  for (const [name, capacitance] of [
    ["resistors only", undefined],
    ["with a 1 nF capacitor", 1e-9],
  ] as const) {
    it(`opens three times on pressing and closes three times on letting go: ${name}`, () => {
      const run = start(pulledUp("switch.push-button", 5e-3, capacitance));
      run.advanceTo(0.01);
      expect(run.setProps([{ part: "sw1", key: "pressed", value: true }])).toEqual({ ok: true });
      expect(levels(run, 0.01, 5e-3)).toEqual([1, 0, 1, 0, 1, 0, 1]);
      run.advanceTo(0.03);
      expect(run.setProps([{ part: "sw1", key: "pressed", value: false }])).toEqual({ ok: true });
      expect(levels(run, 0.03, 5e-3)).toEqual([0, 1, 0, 1, 0, 1, 0]);
    });
  }

  it("the NC button bounces the other way round", () => {
    const run = start(pulledUp("switch.push-button-nc", MAX_BOUNCE));
    run.advanceTo(0.01);
    run.setProps([{ part: "sw1", key: "pressed", value: true }]);
    expect(levels(run, 0.01, MAX_BOUNCE)).toEqual([0, 1, 0, 1, 0, 1, 0]);
  });

  it("0 (the default) is an ideal contact", () => {
    const run = start(pulledUp("switch.push-button", 0));
    run.advanceTo(0.01);
    run.setProps([{ part: "sw1", key: "pressed", value: true }]);
    expect(levels(run, 0.01, 5e-3)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
});
