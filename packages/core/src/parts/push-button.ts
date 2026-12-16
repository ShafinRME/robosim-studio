/**
 * Momentary push buttons (ADR 017): the normally-open and the normally-closed one share this model
 * and artwork; each has its own one-line part file in `library/`. The contact is the switch's
 * (1 mΩ made, 1 GΩ broken). *Pressed* is held only while a person holds the button: never saved.
 */
import { SWITCH_OFF_RESISTANCE, SWITCH_ON_RESISTANCE } from "./library/switch-spst";
import { line } from "./draw";
import { definePart, type PartDefinition } from "./part";
import type { Primitive } from "../schematic/symbols";
import { spiceNumber } from "../spice/format";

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
      ],
      branches: 0,
      stateSize: 0,
      dcPaths: [[0, 1]],
      spice({ element, nodes: [a = "0", b = "0"], props }) {
        const made = (props.pressed === true) === no;
        const r = made ? SWITCH_ON_RESISTANCE : SWITCH_OFF_RESISTANCE;
        return { lines: [`${element("R")} ${a} ${b} ${spiceNumber(r)}`] };
      },
      create({ props, nodes: [a = 0, b = 0] }) {
        const made = (props.pressed === true) === no;
        const g = 1 / (made ? SWITCH_ON_RESISTANCE : SWITCH_OFF_RESISTANCE);
        return {
          stamp(ctx) {
            ctx.conductance(a, b, g);
          },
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
