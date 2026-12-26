/**
 * Momentary push buttons (ADR 017): the normally-open and the normally-closed one share this model
 * and artwork; each has its own one-line part file in `library/`. The contact is the switch's
 * (1 mΩ made, 1 GΩ broken). *Pressed* is held only while a person holds the button: never saved.
 *
 * *Contact bounce* (ADR 036 §5, 0 = an ideal contact): metal contacts spring apart a few times
 * before they rest, on pressing and on letting go. During a run the contact then breaks and makes
 * again BOUNCE.length / 2 times within that time, always the same way, so a run can be repeated.
 */
import { SWITCH_OFF_RESISTANCE, SWITCH_ON_RESISTANCE } from "./library/switch-spst";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";
import { numberProp } from "../circuit/component";
import type { Primitive } from "../schematic/symbols";
import { spiceNumber } from "../spice/format";

/** When the contact changes again after a press or release, as shares of the bounce time. */
export const BOUNCE = [0.08, 0.2, 0.36, 0.52, 0.74, 1] as const;
/** Longest bounce (s); real buttons rest within about 1 to 10 ms. */
export const MAX_BOUNCE = 0.05;

/** The contact terminals: lines from the pins with small stubs (IEC) or open circles (ANSI). */
function terminals(stubY: number): { iec: Primitive[]; ansi: Primitive[] } {
  return {
    iec: [
      line(-200, 0, -80, 0),
      line(-80, 0, -80, stubY),
      line(80, 0, 200, 0),
      line(80, 0, 80, stubY),
    ],
    ansi: [
      line(-200, 0, -95, 0),
      { kind: "circle", cx: -80, cy: 0, r: 15 },
      { kind: "circle", cx: 80, cy: 0, r: 15 },
      line(95, 0, 200, 0),
    ],
  };
}

/** The moving bar at `barY` with its plunger and cap `travel` above it. */
function plunger(barY: number, capY: number): Primitive[] {
  return [line(-100, barY, 100, barY), line(0, barY, 0, capY), line(-45, capY, 45, capY)];
}

function artwork(barY: number, capY: number, stubY: number) {
  const ends = terminals(stubY);
  const moving = plunger(barY, capY);
  return { iec: [...ends.iec, ...moving], ansi: [...ends.ansi, ...moving] };
}

export function pushButton(kind: "no" | "nc"): PartDefinition {
  const no = kind === "no";
  // NO: the bar rests above the contacts and pressing pushes it onto them.
  // NC: the bar rests under the contacts (touching) and pressing pushes it away, downwards.
  const rest = no ? artwork(-70, -150, -20) : artwork(20, -130, 20);
  const pressed = no ? artwork(-20, -100, -20) : artwork(70, -80, 20);
  return definePart({
    type: no ? "switch.push-button" : "switch.push-button-nc",
    name: no ? "Push button (NO)" : "Push button (NC)",
    description: no
      ? "A momentary button: connects its pins only while you hold it down."
      : "A momentary button that is closed at rest and breaks the circuit while you hold it down.",
    category: "electromechanical",
    keywords: no
      ? ["button", "push", "pushbutton", "tactile", "momentary", "key", "no", "sw"]
      : ["button", "push", "pushbutton", "momentary", "nc", "normally closed", "stop", "sw"],
    designatorPrefix: "SW",
    symbol: {
      bounds: { minX: -200, minY: -170, maxX: 200, maxY: 90 },
      pins: [
        { id: "1", x: -200, y: 0 },
        { id: "2", x: 200, y: 0 },
      ],
      body: rest,
      labels: { designator: { x: 0, y: -200 }, value: { x: 0, y: 130 } },
      states: [{ key: "pressed", value: true, body: pressed }],
    },
    model: {
      pins: [
        { id: "1", name: "Pin 1", type: "passive" },
        { id: "2", name: "Pin 2", type: "passive" },
      ],
      properties: [
        {
          kind: "boolean",
          key: "pressed",
          label: "Pressed",
          default: false,
          live: true,
          momentary: true,
        },
        {
          kind: "number",
          key: "bounce",
          label: "Contact bounce",
          quantity: "time",
          default: 0,
          min: 0,
          max: MAX_BOUNCE,
        },
      ],
      branches: 0,
      stateSize: 0,
      dcPaths: [[0, 1]],
      spice({ element, nodes: [a = "0", b = "0"], props }) {
        const made = (props.pressed === true) === no;
        const r = made ? SWITCH_ON_RESISTANCE : SWITCH_OFF_RESISTANCE;
        return { lines: [`${element("R")} ${a} ${b} ${spiceNumber(r)}`] };
      },
      create({ props, nodes: [a = 0, b = 0], changedAt }) {
        const made = (props.pressed === true) === no;
        const conductance = (closed: boolean) =>
          1 / (closed ? SWITCH_ON_RESISTANCE : SWITCH_OFF_RESISTANCE);
        const bounce = numberProp(props, "bounce");
        const edges = changedAt !== undefined && bounce > 0 ? BOUNCE : [];
        const edge = (share: number) => (changedAt ?? 0) + share * bounce;
        /** Just above the rounding of a time: at an edge itself the contact is still as before. */
        const after = (time: number) => time - Math.max(1e-15, time * 1e-12);
        let g = conductance(made);
        return {
          stamp(ctx) {
            ctx.conductance(a, b, conductance(made));
          },
          ...(edges.length > 0
            ? {
                holds: true,
                stampTransient(ctx, _state, _dt, _method, time) {
                  const passed = edges.filter((share) => edge(share) < after(time)).length;
                  g = conductance(passed % 2 === 0 ? made : !made);
                  ctx.conductance(a, b, g);
                },
                nextBreakpoint(time) {
                  const next = edges.find((share) => after(edge(share)) > time);
                  return next === undefined ? Number.POSITIVE_INFINITY : edge(next);
                },
              }
            : {}),
          report(solution) {
            const voltage = solution.voltage(a) - solution.voltage(b);
            return [
              { key: "voltage", label: "Voltage", quantity: "voltage", value: voltage },
              { key: "current", label: "Current", quantity: "current", value: voltage * g },
            ];
          },
        };
      },
    },
  });
}
