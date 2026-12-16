import { describe, expect, it } from "vitest";
import { COMPONENTS, componentFor } from "../parts/registry";
import type { ComponentDefinition, PropValue } from "./component";
import { solveCircuitDc, type DcResult } from "./dc";
import { createCircuitTransient } from "./transient";
import type { CircuitInput, CircuitPart, PinRef } from "./netlist";

/**
 * Day 16 "done when": beginner errors are explained, never NaN. Thousands of seeded random
 * circuits — every registered part, extreme and invalid values, shorts, loose pins, missing
 * grounds, parts joined only to each other — must each give either finite results or plain-word
 * problems. Never a throw, never NaN / Infinity, never an empty or "undefined" message, never "something went wrong inside the simulator".
 */

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) >>> 0;
    return s / 2 ** 32;
  };
}

const DEFINITIONS = COMPONENTS.filter((d) => d.pins.length > 0);

function randomValue(definition: ComponentDefinition, key: string, next: () => number): PropValue {
  const property = definition.properties.find((p) => p.key === key);
  if (!property) return 0;
  if (property.kind === "boolean") return next() < 0.5;
  if (property.kind === "choice")
    return property.options[Math.floor(next() * property.options.length)] ?? "";
  const roll = next();
  if (roll < 0.03) return -1; // below the minimum of most parts: must become "invalid value"
  if (roll < 0.15 && property.min !== undefined)
    return property.exclusiveMin ? property.min * 1.000001 || 1e-12 : property.min;
  if (roll < 0.25 && property.max !== undefined) return key === "frequency" ? 1e5 : property.max;
  if (roll < 0.4) return property.default;
  // Log-uniform across the allowed range (or 1 µ … 1 G when open-ended), random sign if allowed.
  // A generator is kept at or below 100 kHz: 1 ms of a 10 MHz square wave is 20 000 edges, a
  // speed test rather than a robustness one (Run itself scales time to the period).
  const low = Math.max(property.min ?? 1e-6, 1e-6);
  const high = Math.min(property.max ?? 1e9, 1e9, key === "frequency" ? 1e5 : Infinity);
  if (!(high > low)) return property.default;
  const value = low * (high / low) ** next();
  return property.min !== undefined && property.min >= 0 ? value : next() < 0.5 ? -value : value;
}

/** A random circuit of `size` parts with random wiring. */
function randomCircuit(seed: number, pool = DEFINITIONS, maxSize = 12): CircuitInput {
  const next = random(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] as T;
  const size = 1 + Math.floor(next() * maxSize);
  const parts: CircuitPart[] = [];
  const counts = new Map<string, number>();
  for (let i = 0; i < size; i++) {
    const definition = pick(pool);
    const n = (counts.get(definition.designatorPrefix) ?? 0) + 1;
    counts.set(definition.designatorPrefix, n);
    const props: Record<string, PropValue> = {};
    for (const property of definition.properties) {
      if (next() < 0.6) props[property.key] = randomValue(definition, property.key, next);
    }
    parts.push({
      id: `p${i}`,
      type: definition.type,
      // Now and then two parts share a name (a warning, never a crash).
      designator:
        next() < 0.03 ? `${definition.designatorPrefix}1` : `${definition.designatorPrefix}${n}`,
      pins: definition.pins.map((p) => p.id),
      props,
    });
  }
  // Most circuits have a ground (no ground is one of the mistakes, but not the only one).
  if (next() < 0.85)
    parts.push({ id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} });
  const pins: PinRef[] = parts.flatMap((part) => part.pins.map((pin) => ({ part: part.id, pin })));
  const connections: [PinRef, PinRef][] = [];
  const wires = Math.floor(next() * pins.length * 1.2);
  for (let w = 0; w < wires; w++) {
    const a = pick(pins);
    // Mostly between different pins; sometimes a pin of the same part (shorts).
    const b =
      next() < 0.1
        ? { part: a.part, pin: pick(parts.find((p) => p.id === a.part)?.pins ?? [a.pin]) }
        : pick(pins);
    if (a.part === b.part && a.pin === b.pin) continue;
    connections.push([a, b]);
  }
  return { parts, connections, labels: [] };
}

function problemsIn(result: DcResult): string[] {
  const problems: string[] = [];
  for (const issue of result.issues) {
    if (issue.code === "model-error") problems.push(`simulator fault: ${issue.message}`);
    // The checks and the floating-node tie leave no singular matrix for real parts (ADR 012).
    if (issue.code === "singular-matrix") problems.push(`singular: ${issue.message}`);
    if (!issue.message || /NaN|Infinity|undefined|null|\[object/.test(issue.message))
      problems.push(`bad message: ${JSON.stringify(issue.message)}`);
    if (issue.hint !== undefined && /NaN|Infinity|undefined|null|\[object/.test(issue.hint))
      problems.push(`bad hint: ${issue.hint}`);
  }
  if (result.ok) {
    if (result.issues.some((i) => i.severity === "error")) problems.push("solved with an error");
    for (const net of result.nets)
      if (!Number.isFinite(net.voltage)) problems.push(`net ${net.name} = ${net.voltage}`);
    for (const part of result.parts) {
      for (const r of part.readouts)
        if (!Number.isFinite(r.value)) problems.push(`${part.designator}.${r.key} = ${r.value}`);
      if (part.floating && part.readouts.length)
        problems.push(`${part.designator} floating with values`);
    }
  } else if (!result.issues.some((i) => i.severity === "error")) {
    problems.push("not solved, but no error says why");
  }
  return problems;
}

describe("never NaN: random circuits", () => {
  it(
    "3 000 random circuits: finite results or plain-word problems, never a throw",
    { timeout: 60_000 },
    () => {
      const outcomes = { solved: 0, refused: 0 };
      const codes = new Set<string>();
      for (let seed = 1; seed <= 3_000; seed++) {
        const input = randomCircuit(seed);
        let result: DcResult;
        try {
          result = solveCircuitDc(input, componentFor);
        } catch (error) {
          throw new Error(`seed ${seed} threw: ${String(error)}`);
        }
        const problems = problemsIn(result);
        expect(problems, `seed ${seed}`).toEqual([]);
        outcomes[result.ok ? "solved" : "refused"]++;
        for (const issue of result.issues) codes.add(issue.code);
      }
      // The generator really covers both outcomes and the beginner mistakes.
      expect(outcomes.solved).toBeGreaterThan(300);
      expect(outcomes.refused).toBeGreaterThan(300);
      for (const code of [
        "no-ground",
        "voltage-source-loop",
        "current-source-cutset",
        "floating-node",
        "invalid-value",
        "unconnected-pin",
        "shorted-part",
        "short-circuit",
      ]) {
        expect(codes, code).toContain(code);
      }
    },
  );

  it("extreme but valid values on every part still solve to finite numbers", () => {
    for (const definition of DEFINITIONS) {
      for (const pickValue of ["min", "max"] as const) {
        const props: Record<string, PropValue> = {};
        for (const property of definition.properties) {
          if (property.kind !== "number") continue;
          const value = property[pickValue];
          if (value === undefined) continue;
          props[property.key] = property.exclusiveMin && pickValue === "min" ? value + 1e-9 : value;
        }
        // The part across a 1 kΩ load and a 5 V supply, grounded.
        const input: CircuitInput = {
          parts: [
            {
              id: "v",
              type: "source.dc-voltage",
              designator: "V1",
              pins: ["+", "-"],
              props: { voltage: 5 },
            },
            { id: "r", type: "resistor", designator: "R1", pins: ["1", "2"], props: {} },
            {
              id: "x",
              type: definition.type,
              designator: "X1",
              pins: definition.pins.map((p) => p.id),
              props,
            },
            { id: "g", type: "ground", designator: "GND1", pins: ["1"], props: {} },
          ],
          connections: [
            [
              { part: "v", pin: "+" },
              { part: "r", pin: "1" },
            ],
            [
              { part: "v", pin: "-" },
              { part: "g", pin: "1" },
            ],
            ...definition.pins.map(
              (p, i) =>
                [
                  { part: "x", pin: p.id },
                  i === 0 ? { part: "r", pin: "2" } : { part: "g", pin: "1" },
                ] as [PinRef, PinRef],
            ),
          ],
          labels: [],
        };
        const result = solveCircuitDc(input, componentFor);
        expect(problemsIn(result), `${definition.type} at ${pickValue}`).toEqual([]);
      }
    }
  });
});

describe("never NaN: random circuits in time (transient)", () => {
  it(
    "500 random circuits run to 1 ms: finite values or a plain-word problem, never a throw",
    { timeout: 60_000 },
    () => {
      let ran = 0;
      for (let seed = 1; seed <= 500; seed++) {
        const started = createCircuitTransient(randomCircuit(seed), componentFor);
        if (!started.ok) {
          expect(started.issues.length, `seed ${seed}`).toBeGreaterThan(0);
          continue;
        }
        const advanced = started.run.advanceTo(1e-3);
        if (!advanced.ok) {
          expect(advanced.issue.message, `seed ${seed}`).toMatch(
            /^The simulation could not continue/,
          );
          continue;
        }
        ran++;
        const sample = started.run.sample();
        for (const net of sample.nets)
          expect(Number.isFinite(net.voltage), `seed ${seed}`).toBe(true);
        for (const part of sample.parts)
          for (const r of part.readouts)
            expect(Number.isFinite(r.value), `seed ${seed} ${part.designator}`).toBe(true);
      }
      expect(ran).toBeGreaterThan(100);
    },
  );
});

/**
 * Day 22: circuits made mostly of transistors, op-amps and diodes (with sources and resistors to
 * drive them) — the parts whose equations are the hardest to solve. Same rules: finite numbers or a
 * plain-word problem.
 */
const SEMICONDUCTOR_POOL = DEFINITIONS.filter((d) =>
  [
    "transistor.2n3904",
    "transistor.2n3906",
    "mosfet.2n7000",
    "mosfet.bs250",
    "opamp.ideal",
    "opamp.lm358",
    "led",
    "diode.1n4148",
    "resistor",
    "capacitor",
    "source.dc-voltage",
    "source.function-generator",
  ].includes(d.type),
);

describe("never NaN: random transistor and op-amp circuits", () => {
  it("the pool has every Day 22 part", () => {
    expect(SEMICONDUCTOR_POOL.map((d) => d.type)).toEqual(
      expect.arrayContaining(["transistor.2n3904", "mosfet.bs250", "opamp.lm358", "opamp.ideal"]),
    );
  });

  it("2 000 circuits in DC: finite results or plain-word problems", { timeout: 60_000 }, () => {
    const outcomes = { solved: 0, refused: 0, unsettled: 0 };
    for (let seed = 1; seed <= 2_000; seed++) {
      const result = solveCircuitDc(randomCircuit(seed, SEMICONDUCTOR_POOL, 10), componentFor);
      expect(problemsIn(result), `seed ${seed}`).toEqual([]);
      outcomes[result.ok ? "solved" : "refused"]++;
      if (result.issues.some((i) => i.code === "no-convergence")) outcomes.unsettled++;
    }
    expect(outcomes.solved).toBeGreaterThan(200);
    // Newton with Gmin and source stepping settles nearly every circuit that is well formed.
    expect(outcomes.unsettled / outcomes.solved).toBeLessThan(0.02);
  });

  it("400 circuits run to 1 ms: finite values or a plain-word problem", { timeout: 60_000 }, () => {
    let ran = 0;
    let stuck = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const started = createCircuitTransient(
        randomCircuit(seed, SEMICONDUCTOR_POOL, 10),
        componentFor,
      );
      if (!started.ok) continue;
      const advanced = started.run.advanceTo(1e-3);
      if (!advanced.ok) {
        expect(advanced.issue.message, `seed ${seed}`).toMatch(
          /^The simulation could not continue/,
        );
        stuck++;
        continue;
      }
      ran++;
      const sample = started.run.sample();
      for (const net of sample.nets)
        expect(Number.isFinite(net.voltage), `seed ${seed}`).toBe(true);
      for (const part of sample.parts)
        for (const r of part.readouts)
          expect(Number.isFinite(r.value), `seed ${seed} ${part.designator}`).toBe(true);
    }
    expect(ran).toBeGreaterThan(50);
    expect(stuck / (ran + stuck)).toBeLessThan(0.05);
  });
});

/** Day 24: random circuits of regulators, batteries and their loads (ADR 020). */
const POWER_POOL = DEFINITIONS.filter((d) =>
  [
    "regulator.7805",
    "regulator.ams1117-3v3",
    "source.battery",
    "source.dc-voltage",
    "resistor",
    "capacitor",
    "led",
    "diode.1n4007",
    "mosfet.2n7000",
    "fuse",
  ].includes(d.type),
);

describe("never NaN: random regulator and battery circuits", () => {
  it("the pool has every Day 24 part", () => {
    expect(POWER_POOL.map((d) => d.type)).toEqual(
      expect.arrayContaining(["regulator.7805", "regulator.ams1117-3v3", "source.battery", "fuse"]),
    );
  });

  it("2 000 circuits in DC: finite results or plain-word problems", { timeout: 60_000 }, () => {
    const outcomes = { solved: 0, unsettled: 0 };
    for (let seed = 1; seed <= 2_000; seed++) {
      const result = solveCircuitDc(randomCircuit(seed, POWER_POOL, 10), componentFor);
      expect(problemsIn(result), `seed ${seed}`).toEqual([]);
      if (result.ok) outcomes.solved++;
      if (result.issues.some((i) => i.code === "no-convergence")) outcomes.unsettled++;
    }
    expect(outcomes.solved).toBeGreaterThan(200);
    expect(outcomes.unsettled / outcomes.solved).toBeLessThan(0.02);
  });

  it("400 circuits run to 1 ms: finite values or a plain-word problem", { timeout: 60_000 }, () => {
    let ran = 0;
    let stuck = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const started = createCircuitTransient(randomCircuit(seed, POWER_POOL, 10), componentFor);
      if (!started.ok) continue;
      const advanced = started.run.advanceTo(1e-3);
      if (!advanced.ok) {
        expect(advanced.issue.message, `seed ${seed}`).toMatch(
          /^The simulation could not continue/,
        );
        stuck++;
        continue;
      }
      ran++;
      for (const part of started.run.sample().parts)
        for (const r of part.readouts)
          expect(Number.isFinite(r.value), `seed ${seed} ${part.designator}`).toBe(true);
    }
    expect(ran).toBeGreaterThan(50);
    expect(stuck / (ran + stuck)).toBeLessThan(0.05);
  });
});
