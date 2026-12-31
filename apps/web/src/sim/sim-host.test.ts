import { BUILT_IN_PROGRAMS, serialEchoProgram, toIntelHex, type SimModel } from "@robosim/core";
import { describe, expect, it } from "vitest";
import {
  SNAPSHOT_MS,
  SimHostError,
  TICK_MS,
  createSimHost,
  type HostClock,
  type HostSnapshot,
} from "./sim-host";

/** A clock whose time only moves when the test says so. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const clock: HostClock = {
    now: () => now,
    setTimer: (callback, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimer: (handle) => void timers.delete(handle as number),
  };
  /** Moves time forward, firing due timers in order. */
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = end;
  };
  return { clock, advance, pending: () => timers.size };
}

const counter = (): SimModel[] => [
  {
    id: "test.counter",
    signals: [{ name: "count", kind: "number" }],
    reset: () => {},
    step: (_t, _dt, bus) => bus.write("count", bus.readNumber("count") + 1),
  },
];

function setup() {
  const time = fakeClock();
  const host = createSimHost({ counter }, time.clock);
  const snapshots: HostSnapshot[] = [];
  host.subscribe((s) => snapshots.push(s));
  return { host, snapshots, ...time };
}

describe("simulation host", () => {
  it("reports an empty state before a model is loaded", () => {
    const { host, snapshots } = setup();
    expect(snapshots[0]).toMatchObject({ model: null, state: "stopped", steps: 0 });
    expect(() => host.run()).toThrow(SimHostError);
  });

  it("loads a model by id and returns its signals", () => {
    const { host, snapshots } = setup();
    expect(host.load("counter")).toEqual([{ name: "count", kind: "number", initial: 0 }]);
    expect(snapshots.at(-1)).toMatchObject({ model: "counter", signals: { count: 0 } });
  });

  it.each(["nope", "__proto__", "constructor", 42, null])("refuses the model id %j", (id) => {
    const { host } = setup();
    expect(() => host.load(id)).toThrow(/unknown simulation model/);
  });

  it("runs in real time from its own timer: 1 s → 1000 steps", () => {
    const { host, advance } = setup();
    host.load("counter");
    host.run();
    advance(1000);
    expect(host.snapshot()).toMatchObject({ state: "running", steps: 1000 });
    expect(host.snapshot().stepsPerSecond).toBe(1000);
  });

  it("sends snapshots at display rate, not once per step", () => {
    const { host, snapshots, advance } = setup();
    host.load("counter");
    const before = snapshots.length;
    host.run();
    advance(1000);
    const sent = snapshots.length - before;
    expect(sent).toBeGreaterThan(1000 / SNAPSHOT_MS / 2);
    expect(sent).toBeLessThan(1000 / TICK_MS / 4); // far fewer than ticks, let alone steps
  });

  it("pauses (stops its timer), steps and resets", () => {
    const { host, advance, pending } = setup();
    host.load("counter");
    host.run();
    advance(100);
    host.pause();
    expect(pending()).toBe(0);
    const steps = host.snapshot().steps;
    advance(500);
    expect(host.snapshot().steps).toBe(steps);
    expect(host.step(5)).toBe(5);
    expect(host.snapshot().steps).toBe(steps + 5);
    host.reset();
    expect(host.snapshot()).toMatchObject({ state: "stopped", steps: 0, signals: { count: 0 } });
  });

  it("changes the rate", () => {
    const { host, advance } = setup();
    host.load("counter");
    host.setRate(2);
    host.run();
    advance(100);
    expect(host.snapshot().steps).toBe(200);
  });

  it("checks every argument from the main thread", () => {
    const { host } = setup();
    host.load("counter");
    expect(() => host.step("5")).toThrow(SimHostError);
    expect(() => host.step(-1)).toThrow();
    expect(() => host.setRate("fast")).toThrow(SimHostError);
    expect(() => host.setRate(1000)).toThrow();
    expect(() => host.watch("count")).toThrow(SimHostError);
    expect(() => host.watch(Array.from({ length: 101 }, () => "count"))).toThrow(SimHostError);
    host.watch(["count", 5, "missing"]);
    expect(Object.keys(host.snapshot().signals)).toEqual(["count"]);
  });

  it("sends fewer snapshots with a longer interval, and checks the interval", () => {
    const { host, snapshots, advance } = setup();
    host.load("counter");
    host.setSnapshotInterval(100);
    const before = snapshots.length;
    host.run();
    advance(1000);
    expect(snapshots.length - before).toBeLessThanOrEqual(12);
    for (const bad of [5, 5000, Number.NaN, "33"]) {
      expect(() => host.setSnapshotInterval(bad)).toThrow(SimHostError);
    }
  });

  it("stops everything on dispose", () => {
    const { host, advance, pending } = setup();
    host.load("counter");
    host.run();
    advance(10);
    host.dispose();
    expect(pending()).toBe(0);
    expect(host.snapshot().model).toBeNull();
  });

  it("does not run two timers when run() is called twice", () => {
    const { host, advance } = setup();
    host.load("counter");
    host.run();
    host.run();
    advance(100);
    expect(host.snapshot().steps).toBe(100);
  });
});

describe("circuit model (ADR 014)", () => {
  /** 5 V, 1 kΩ, 1 µF: τ = 1 ms, so Run shows 2 ms of circuit time per second. */
  const rc = {
    parts: [
      {
        id: "v1",
        type: "source.dc-voltage",
        designator: "V1",
        pins: ["+", "-"],
        props: { voltage: 5 },
      },
      {
        id: "r1",
        type: "resistor",
        designator: "R1",
        pins: ["1", "2"],
        props: { resistance: 1000 },
      },
      { id: "c1", type: "capacitor", designator: "C1", pins: ["1", "2"], props: {} },
      { id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} },
    ],
    connections: [
      [
        { part: "v1", pin: "+" },
        { part: "r1", pin: "1" },
      ],
      [
        { part: "r1", pin: "2" },
        { part: "c1", pin: "1" },
      ],
      [
        { part: "c1", pin: "2" },
        { part: "gnd", pin: "1" },
      ],
      [
        { part: "v1", pin: "-" },
        { part: "gnd", pin: "1" },
      ],
    ],
    labels: [],
  };
  const c1Voltage = (snapshot: HostSnapshot) =>
    snapshot.circuit?.parts.find((p) => p.designator === "C1")?.readouts[0]?.value ?? Number.NaN;

  it("plays the circuit at its time scale; values follow 5·(1 − e^(−t/RC))", () => {
    const time = fakeClock();
    const host = createSimHost({}, time.clock);
    expect(host.loadCircuit(rc)).toEqual({ scale: 2e-3, missing: [] });
    host.run();
    time.advance(1_000); // 1 s of real time = 2 ms of circuit time
    const snapshot = host.snapshot();
    expect(snapshot.model).toBe("circuit");
    expect(snapshot.circuit?.time).toBeCloseTo(2e-3, 9);
    // 4.3233 V, within the engine's accuracy (ADR 014: well under 1 mV on 5 V).
    expect(Math.abs(c1Voltage(snapshot) - 5 * (1 - Math.exp(-2)))).toBeLessThan(6e-4);
    host.reset();
    expect(host.snapshot().circuit?.time).toBe(0);
    expect(c1Voltage(host.snapshot())).toBeCloseTo(0, 6);
  });

  it("sends what an oscilloscope recorded with each snapshot (every accepted step, ADR 016)", () => {
    const scoped = {
      ...rc,
      parts: [
        ...rc.parts,
        {
          id: "s1",
          type: "instrument.oscilloscope",
          designator: "XSC1",
          pins: ["a", "b", "c", "d", "com"],
          props: {},
        },
      ],
      connections: [
        ...rc.connections,
        [
          { part: "s1", pin: "a" },
          { part: "c1", pin: "1" },
        ],
        [
          { part: "s1", pin: "com" },
          { part: "gnd", pin: "1" },
        ],
      ],
    };
    const time = fakeClock();
    const host = createSimHost({}, time.clock);
    host.loadCircuit(scoped);
    host.run();
    time.advance(500);
    const first = host.snapshot().circuit?.trace;
    expect(first?.parts[0]?.id).toBe("s1");
    const times = first?.times ?? [];
    const a = first?.parts[0]?.values["a"] ?? [];
    expect(times.length).toBeGreaterThan(10);
    expect(times[0]).toBe(0);
    expect(a.length).toBe(times.length);
    // Channel A is C1 charging: 5·(1 − e^(−t/1 ms)) at every recorded step (10 MΩ input: 0.01 %).
    times.forEach((t, i) =>
      expect(Math.abs((a[i] as number) - 5 * (1 - Math.exp(-t / 1e-3)))).toBeLessThan(2e-3),
    );
    // The next snapshot carries only what came after.
    time.advance(100);
    const next = host.snapshot().circuit?.trace?.times ?? [];
    expect(next[0]).toBeGreaterThan(times[times.length - 1] as number);
  });

  it("refuses a circuit that cannot run, with the plain-word reason, and untrusted junk", () => {
    const host = createSimHost({}, fakeClock().clock);
    const noGround = {
      ...rc,
      parts: rc.parts.filter((p) => p.type !== "ground"),
      connections: rc.connections.filter((c) => c.every((pin) => pin.part !== "gnd")),
    };
    expect(() => host.loadCircuit(noGround)).toThrow(/no ground/);
    expect(() => host.loadCircuit({ parts: "nope" })).toThrow(SimHostError);
    expect(host.snapshot().circuit).toBeNull();
  });
  it("takes live values while running and keeps them across Stop (ADR 017)", () => {
    const pot = {
      parts: [
        {
          id: "v1",
          type: "source.dc-voltage",
          designator: "V1",
          pins: ["+", "-"],
          props: { voltage: 5 },
        },
        {
          id: "rv1",
          type: "resistor.potentiometer",
          designator: "RV1",
          pins: ["1", "2", "w"],
          props: { resistance: 10_000, position: 0.5 },
        },
        { id: "gnd", type: "ground", designator: "GND1", pins: ["1"], props: {} },
      ],
      connections: [
        [
          { part: "v1", pin: "+" },
          { part: "rv1", pin: "1" },
        ],
        [
          { part: "v1", pin: "-" },
          { part: "rv1", pin: "2" },
        ],
        [
          { part: "rv1", pin: "2" },
          { part: "gnd", pin: "1" },
        ],
      ],
      labels: [],
    };
    const wiper = (snapshot: HostSnapshot | undefined) =>
      snapshot?.circuit?.parts.find((p) => p.id === "rv1")?.readouts.find((r) => r.key === "wiper")
        ?.value;
    const time = fakeClock();
    const host = createSimHost({}, time.clock);
    const snapshots: HostSnapshot[] = [];
    host.subscribe((s) => snapshots.push(s));
    host.loadCircuit(pot);
    host.run();
    time.advance(200);
    expect(wiper(host.snapshot())).toBeCloseTo(2.5, 6);
    const before = host.snapshot().time;
    expect(host.setLive([{ part: "rv1", key: "position", value: 0.2 }])).toBe(true);
    // A snapshot goes out at once with the new value, and time did not go back.
    expect(wiper(snapshots.at(-1))).toBeCloseTo(4, 6);
    expect(host.snapshot().time).toBeGreaterThanOrEqual(before);
    // Not a live value / junk: refused or rejected, nothing changes.
    expect(host.setLive([{ part: "rv1", key: "resistance", value: 1 }])).toBe(false);
    expect(() => host.setLive([{ part: "rv1", key: "position", value: Number.NaN }])).toThrow(
      SimHostError,
    );
    expect(() => host.setLive("nope")).toThrow(SimHostError);
    // Stop starts again from what the control shows.
    host.reset();
    expect(wiper(host.snapshot())).toBeCloseTo(4, 6);
  });

  it("runs an Arduino program in real time: the LED on D13 blinks (ADR 029)", () => {
    const pins = (id: string, type: string, list: string[], props = {}) => ({
      id,
      type,
      designator: id.toUpperCase(),
      pins: list,
      props,
    });
    const blink = {
      parts: [
        pins("a1", "board.arduino-uno", [
          "GND",
          "V5",
          "V3V3",
          "VIN",
          "IOREF",
          "AREF",
          "RESET",
          ...Array.from({ length: 14 }, (_, i) => `D${i}`),
          ...Array.from({ length: 6 }, (_, i) => `A${i}`),
        ]),
        pins("r1", "resistor", ["1", "2"], { resistance: 220 }),
        pins("d1", "led", ["a", "k"]),
      ],
      connections: [
        [
          { part: "a1", pin: "D13" },
          { part: "r1", pin: "1" },
        ],
        [
          { part: "r1", pin: "2" },
          { part: "d1", pin: "a" },
        ],
        [
          { part: "d1", pin: "k" },
          { part: "a1", pin: "GND" },
        ],
      ],
      labels: [],
    };
    const led = (snapshot: HostSnapshot) =>
      snapshot.circuit?.parts.find((p) => p.id === "d1")?.readouts.find((r) => r.key === "current")
        ?.value ?? Number.NaN;
    const time = fakeClock();
    const host = createSimHost({}, time.clock);
    expect(host.loadCircuit(blink)).toEqual({ scale: 1, missing: [] });
    host.run();
    time.advance(500);
    expect(host.snapshot().circuit?.time).toBeCloseTo(0.5, 2);
    expect(led(host.snapshot())).toBeGreaterThan(0.011);
    time.advance(700); // 1.2 s: off since 1.000 s
    expect(led(host.snapshot())).toBeLessThan(1e-6);
    // Measured over 5 s, after at least 3 s: keeping up (the fake clock never runs late) is 1.
    expect(host.snapshot().circuit?.speed).toBeNull();
    time.advance(2_000);
    expect(host.snapshot().circuit?.speed).toBeCloseTo(1, 2);
    // 220 Ω and a wired GND: nothing to warn about.
    expect(host.snapshot().circuit?.warnings).toEqual([]);
    // The studio cannot set the pins; only the program does.
    expect(host.setLive([{ part: "a1", key: "drive", value: 0 }])).toBe(false);
    host.reset(); // the chip starts again from reset
    expect(host.snapshot().circuit?.time).toBe(0);
    host.run();
    time.advance(100);
    expect(led(host.snapshot())).toBeGreaterThan(0.011);
    // The board's reset button: dark at once, Blink starts again, time goes on.
    const before = host.snapshot().circuit?.time ?? 0;
    expect(host.resetBoard("a1")).toBe(true);
    expect(led(host.snapshot())).toBeLessThan(1e-6);
    expect(host.snapshot().circuit?.time).toBeGreaterThanOrEqual(before);
    time.advance(50);
    expect(led(host.snapshot())).toBeGreaterThan(0.011);
    expect(host.resetBoard("r1")).toBe(false);
    expect(() => host.resetBoard(42)).toThrow(SimHostError);

    // A program file: given → it runs; missing → named, pins stay inputs; junk → refused.
    const fromFile = {
      ...blink,
      parts: blink.parts.map((p) => (p.id === "a1" ? { ...p, props: { program: "file" } } : p)),
    };
    expect(host.loadCircuit(fromFile)).toEqual({ scale: 1, missing: ["A1"] });
    const hex = BUILT_IN_PROGRAMS[0]!.hex();
    expect(host.loadCircuit(fromFile, { a1: hex })).toEqual({ scale: 1, missing: [] });
    host.run();
    time.advance(100);
    expect(led(host.snapshot())).toBeGreaterThan(0.011);
    expect(() => host.loadCircuit(fromFile, { a1: 42 })).toThrow(SimHostError);
    expect(() => host.loadCircuit(fromFile, ["x"])).toThrow(SimHostError);
    expect(() => host.loadCircuit(fromFile, { a1: ":00000001FE" })).toThrow(/A1: Checksum error/);

    // Serial (ADR 033): what the program sends comes with the snapshots, once, with its chip time;
    // typed text reaches it at its baud rate; the port says its baud rate.
    expect(host.loadCircuit(fromFile, { a1: toIntelHex(serialEchoProgram()) })).toEqual({
      scale: 1,
      missing: [],
    });
    host.run();
    time.advance(20);
    const first = host.snapshot().circuit!;
    expect(first.serialPorts).toEqual([{ part: "a1", baud: 9615, receiving: true, usb: false }]);
    const greeting = first.serial.find((c) => c.part === "a1")!;
    expect(String.fromCharCode(...greeting.bytes)).toBe("Hi\n");
    expect(greeting.times[0]).toBeGreaterThan(0);
    expect(greeting.times[0]).toBeLessThan(0.005);
    expect(host.snapshot().circuit!.serial).toEqual([]); // taken once
    expect(host.writeSerial("a1", "ok\n")).toBe(3);
    time.advance(20);
    const answer = host.snapshot().circuit!.serial.flatMap((c) => c.bytes);
    expect(String.fromCharCode(...answer)).toBe("pl\n");
    expect(host.writeSerial("r1", "x")).toBe(0); // not a board
    expect(() => host.writeSerial("a1", "x".repeat(1025))).toThrow(SimHostError);
    expect(() => host.writeSerial("a1", 42)).toThrow(SimHostError);

    // GND left unwired: the board drives nothing (the circuit check reports the open GND).
    const floating = {
      ...blink,
      connections: blink.connections.map((pair) =>
        pair.map((end) =>
          end.part === "a1" && end.pin === "GND" ? { part: "d1", pin: "k" } : end,
        ),
      ),
    };
    host.loadCircuit(floating);
    host.run();
    time.advance(20);
    expect(host.snapshot().circuit?.warnings).toEqual([]);
    expect(Math.abs(led(host.snapshot()))).toBeLessThan(1e-9);
  }, 30_000);
});
