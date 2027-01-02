/**
 * Hobby servo (ADR 038 §2), a small 9 g one: GND, supply, and a signal wire on which the length of
 * a pulse, repeated about 50 times a second, says where to go. The defaults are what Arduino's
 * Servo library sends: 544 µs for 0°, 2400 µs for 180°. It measures the pulses in the circuit,
 * whoever makes them (a board, a function generator).
 *
 * It turns at its rated speed (in proportion to its supply) until it is there, drawing its running
 * current meanwhile, and stays where it is when the pulses stop. Not modelled: a load on the horn,
 * its inertia, the dead band (Day 75).
 */
import { numberProp } from "../../circuit/component";
import type { Solution } from "../../circuit/mna";
import type { Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";

/**
 * Where the horn turns in the symbol (mils, rotation 0), and how far it reaches. 0° points right and
 * it turns counterclockwise, as a servo does seen from its horn's side.
 */
export const SERVO_HORN = { x: 80, y: 0, radius: 150 } as const;
/** Where the horn stands before the first pulse. */
export const SERVO_REST_ANGLE = Math.PI / 2;

const RANGE = Math.PI;
/** Speed and currents are given at this supply. */
const RATED_VOLTS = 4.8;
/** Below this its electronics stop. */
export const SERVO_MIN_VOLTS = 3.5;
const IDLE_CURRENT = 6e-3;
const SIGNAL_OHMS = 100e3;
/** The signal counts as HIGH above the first voltage, as LOW below the second. */
const HIGH_VOLTS = 1.8;
const LOW_VOLTS = 1.2;
/** Pulses outside these are not a command. */
const SHORTEST = 0.3e-3;
const LONGEST = 3e-3;
/**
 * A change faster than this (V/s) is an edge: it came at the start of the solver's step. A slower one
 * crossed its threshold somewhere inside the step.
 */
const EDGE_SLOPE = 5e4;
/** With no new pulse for this long it stops driving its motor. */
const PULSE_TIMEOUT = 0.1;
/** The motor's current comes and goes with this time constant. */
const CURRENT_TAU = 8e-3;

/** State: signal HIGH, its last voltage, time HIGH, time since the rise, last pulse, angle, drive 0–1. */
const LEVEL = 0;
const VOLTS = 1;
const HIGH = 2;
const SINCE = 3;
const PULSE = 4;
const ANGLE = 5;
const DRIVE = 6;

const tick = (degrees: number): Primitive => {
  const a = (degrees * Math.PI) / 180;
  const { x, y, radius } = SERVO_HORN;
  const at = (r: number) => [x + r * Math.cos(a), y - r * Math.sin(a)] as const;
  const [x1, y1] = at(radius + 10);
  const [x2, y2] = at(radius + 35);
  return line(x1, y1, x2, y2);
};

const BODY: Primitive[] = [
  { kind: "rect", x: -300, y: -200, width: 600, height: 400 },
  { kind: "circle", cx: SERVO_HORN.x, cy: SERVO_HORN.y, r: 45 },
  ...[0, 45, 90, 135, 180].map(tick),
  ...[-100, 0, 100].map((y) => line(-400, y, -300, y)),
];

export default definePart({
  type: "motor.servo",
  name: "Servo motor",
  description:
    "Turns its arm to an angle from 0° to 180° and holds it: the library Servo (on an ESP32, ESP32Servo) tells it where to go.",
  category: "output",
  keywords: ["servo", "sg90", "motor", "angle", "arm", "robot", "pwm", "position", "actuator"],
  designatorPrefix: "M",
  symbol: {
    bounds: { minX: -400, minY: -200, maxX: 300, maxY: 200 },
    pins: [
      { id: "sig", x: -400, y: -100 },
      { id: "vcc", x: -400, y: 0 },
      { id: "gnd", x: -400, y: 100 },
    ],
    body: { iec: BODY, ansi: BODY },
    labels: { designator: { x: 0, y: -270 }, value: { x: 0, y: 270 } },
    pinText: [
      { text: "SIG", x: -245, y: -100 },
      { text: "V+", x: -245, y: 0 },
      { text: "GND", x: -245, y: 100 },
    ],
  },
  model: {
    pins: [
      { id: "sig", name: "Signal, orange wire (SIG)", type: "input" },
      { id: "vcc", name: "Supply, 5 V, red wire (V+)", type: "power-in" },
      { id: "gnd", name: "Ground, brown wire (GND)", type: "power-in" },
    ],
    properties: [
      {
        kind: "number",
        key: "pulse0",
        label: "Pulse at 0°",
        quantity: "time",
        default: 544e-6,
        min: SHORTEST,
        max: LONGEST,
      },
      {
        kind: "number",
        key: "pulse180",
        label: "Pulse at 180°",
        quantity: "time",
        default: 2400e-6,
        min: SHORTEST,
        max: LONGEST,
      },
      {
        kind: "number",
        key: "time60",
        label: "Time for 60°",
        quantity: "time",
        default: 0.12,
        min: 0.01,
        max: 10,
      },
      {
        kind: "number",
        key: "runningCurrent",
        label: "Running current",
        quantity: "current",
        default: 0.15,
        min: 0,
        max: 10,
      },
      {
        kind: "number",
        key: "maxVoltage",
        label: "Max voltage",
        quantity: "voltage",
        default: 6,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
    ],
    branches: 0,
    stateSize: 7,
    create({ props, nodes: [sig = 0, vcc = 0, gnd = 0], stateOffset }) {
      const pulse0 = numberProp(props, "pulse0");
      const pulse180 = numberProp(props, "pulse180");
      const speed = Math.PI / 3 / numberProp(props, "time60");
      const running = numberProp(props, "runningCurrent");
      void numberProp(props, "maxVoltage"); // a rating only (checked after the solve)
      const slot = (i: number) => stateOffset + i;
      const get = (state: Float64Array, i: number) => state[slot(i)] as number;
      const supply = (s: Solution) => s.voltage(vcc) - s.voltage(gnd);
      const conductance = (drive: number) => (IDLE_CURRENT + running * drive) / RATED_VOLTS;
      const driveOf = (state?: Float64Array) => (state ? get(state, DRIVE) : 0);
      const targetOf = (pulse: number) => {
        const span = pulse180 - pulse0;
        if (span === 0) return SERVO_REST_ANGLE;
        return Math.min(RANGE, Math.max(0, ((pulse - pulse0) / span) * RANGE));
      };
      return {
        settlingTime: numberProp(props, "time60") * 3,
        stamp(ctx) {
          ctx.conductance(vcc, gnd, conductance(0));
          ctx.conductance(sig, gnd, 1 / SIGNAL_OHMS);
        },
        stampTransient(ctx, state) {
          ctx.conductance(vcc, gnd, conductance(driveOf(state)));
          ctx.conductance(sig, gnd, 1 / SIGNAL_OHMS);
        },
        initialState(state) {
          for (let i = 0; i <= DRIVE; i++) state[slot(i)] = 0;
          state[slot(ANGLE)] = SERVO_REST_ANGLE;
        },
        accept(solution, state, dt) {
          const v = solution.voltage(sig) - solution.voltage(gnd);
          const was = get(state, LEVEL) > 0;
          const level = v > (was ? LOW_VOLTS : HIGH_VOLTS);
          // Where in this step a slowly changing signal crossed its threshold (0 = at its start).
          const before = get(state, VOLTS);
          const edge = Math.abs(v - before) > EDGE_SLOPE * dt;
          const share = ((was ? LOW_VOLTS : HIGH_VOLTS) - before) / (v - before || 1);
          const crossed = edge ? 0 : Math.min(1, Math.max(0, share));
          let since = get(state, SINCE) + dt;
          let high = get(state, HIGH);
          if (level && !was) since = high = dt * (1 - crossed);
          else if (level) high += dt;
          else if (was) {
            high += dt * crossed;
            if (high >= SHORTEST && high <= LONGEST) state[slot(PULSE)] = high;
          }
          state[slot(LEVEL)] = level ? 1 : 0;
          state[slot(VOLTS)] = v;
          state[slot(HIGH)] = high;
          state[slot(SINCE)] = since;

          const volts = supply(solution);
          const pulse = get(state, PULSE);
          const angle = get(state, ANGLE);
          const driven = pulse > 0 && since < PULSE_TIMEOUT && volts >= SERVO_MIN_VOLTS;
          const way = driven ? targetOf(pulse) - angle : 0;
          const reach = ((speed * volts) / RATED_VOLTS) * dt;
          state[slot(ANGLE)] =
            angle + (way === 0 ? 0 : Math.sign(way) * Math.min(Math.abs(way), reach));
          const moving = Math.abs(way) > reach ? 1 : 0;
          const drive = get(state, DRIVE);
          state[slot(DRIVE)] = moving + (drive - moving) * Math.exp(-dt / CURRENT_TAU);
        },
        report(solution, state) {
          const voltage = supply(solution);
          const current = voltage * conductance(driveOf(state));
          const angle = state ? get(state, ANGLE) : SERVO_REST_ANGLE;
          return [
            {
              key: "angle",
              label: "Angle",
              quantity: "angle",
              // At its stop: 0°, not the 10⁻⁷° a pulse is measured off by.
              value: Math.abs(angle) < 1e-5 ? 0 : angle,
            },
            {
              key: "pulse",
              label: "Pulse width",
              quantity: "time",
              value: state ? get(state, PULSE) : 0,
            },
            { key: "voltage", label: "Supply voltage", quantity: "voltage", value: voltage },
            { key: "current", label: "Supply current", quantity: "current", value: current },
            { key: "power", label: "Power", quantity: "power", value: voltage * current },
          ];
        },
        pinCurrents(solution, state) {
          const signal = (solution.voltage(sig) - solution.voltage(gnd)) / SIGNAL_OHMS;
          const current = supply(solution) * conductance(driveOf(state));
          return [signal, current, -signal - current];
        },
      };
    },
  },
});
