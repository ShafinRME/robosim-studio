/**
 * Relay, SPDT (ADR 019 §5): a coil (A1, A2) that moves a changeover contact (COM to NC at rest, to
 * NO when pulled in). Defaults are a common 5 V sugar-cube relay: 70 Ω coil (71 mA), pulls in at
 * 75 % and drops out at 10 % of its rated coil voltage, 10 ms to operate, 5 ms to release, 10 A
 * contacts. The canvas draws the contact where the live results put it.
 */
import { numberProp } from "../../circuit/component";
import { RELAY_BRANCHES, RELAY_STATE_SIZE, createRelayDevice } from "../../circuit/relay";
import type { Primitive } from "../../schematic/symbols";
import { line } from "../draw";
import { definePart } from "../part";

/** Coil box, its leads, the fixed contacts and COM, and the dashed link from coil to blade. */
function relayBody(pulled: boolean): Primitive[] {
  const blade = pulled ? line(200, 60, 292, -84) : line(200, 60, 108, -84);
  const linkEnd = pulled ? 246 : 154;
  const dashes: Primitive[] = [];
  for (let x = -140; x < linkEnd - 10; x += 40) {
    dashes.push(line(x, -12, Math.min(x + 22, linkEnd), -12));
  }
  return [
    // Coil (IEC 60617 relay coil: a rectangle) between A1 (top) and A2 (bottom).
    line(-200, -200, -200, -100),
    { kind: "rect", x: -260, y: -100, width: 120, height: 200 },
    line(-200, 100, -200, 200),
    line(-260, 100, -140, -100),
    // Fixed contacts NC (left) and NO (right), COM up to the pivot, the blade.
    line(100, -200, 100, -80),
    line(300, -200, 300, -80),
    line(200, 200, 200, 60),
    { kind: "circle", cx: 200, cy: 60, r: 10 },
    blade,
    ...dashes,
  ];
}

const REST = relayBody(false);
const PULLED = relayBody(true);

export default definePart({
  type: "relay.spdt",
  name: "Relay (SPDT)",
  description:
    "An electrically worked switch: current in its coil flips the contact from NC to NO. Add a diode across the coil.",
  category: "electromechanical",
  keywords: ["relay", "coil", "spdt", "changeover", "contact", "switch", "no", "nc", "k"],
  designatorPrefix: "K",
  symbol: {
    bounds: { minX: -260, minY: -200, maxX: 300, maxY: 200 },
    pins: [
      { id: "a1", x: -200, y: -200 },
      { id: "a2", x: -200, y: 200 },
      { id: "com", x: 200, y: 200 },
      { id: "nc", x: 100, y: -200 },
      { id: "no", x: 300, y: -200 },
    ],
    body: { iec: REST, ansi: REST },
    labels: { designator: { x: -320, y: -60 }, value: { x: -320, y: 20 } },
    value: { key: "coilVoltage", quantity: "voltage" },
    // The live results add "energised" (never saved): the blade then lies on NO.
    states: [{ key: "energised", value: true, result: true, body: { iec: PULLED, ansi: PULLED } }],
  },
  model: {
    pins: [
      { id: "a1", name: "Coil A1", type: "passive" },
      { id: "a2", name: "Coil A2", type: "passive" },
      { id: "com", name: "Common (COM)", type: "passive" },
      // Most circuits use one of the two.
      { id: "nc", name: "Normally closed (NC)", type: "passive", optional: true },
      { id: "no", name: "Normally open (NO)", type: "passive", optional: true },
    ],
    properties: [
      {
        kind: "number",
        key: "coilVoltage",
        label: "Rated coil voltage",
        quantity: "voltage",
        default: 5,
        min: 0,
        exclusiveMin: true,
        max: 1000,
      },
      {
        kind: "number",
        key: "coilResistance",
        label: "Coil resistance",
        quantity: "resistance",
        default: 70,
        min: 0,
        exclusiveMin: true,
        max: 1e6,
      },
      {
        kind: "number",
        key: "coilInductance",
        label: "Coil inductance",
        quantity: "inductance",
        default: 0.1,
        min: 0,
        exclusiveMin: true,
        max: 100,
      },
      {
        kind: "number",
        key: "pullIn",
        label: "Pull-in (share of rated)",
        quantity: "percent",
        default: 0.75,
        min: 0.05,
        max: 1,
      },
      {
        kind: "number",
        key: "dropOut",
        label: "Drop-out (share of rated)",
        quantity: "percent",
        default: 0.1,
        min: 0.01,
        max: 0.95,
      },
      {
        kind: "number",
        key: "operateTime",
        label: "Operate time",
        quantity: "time",
        default: 0.01,
        min: 0,
        max: 10,
      },
      {
        kind: "number",
        key: "releaseTime",
        label: "Release time",
        quantity: "time",
        default: 0.005,
        min: 0,
        max: 10,
      },
      {
        kind: "number",
        key: "contactResistance",
        label: "Contact resistance",
        quantity: "resistance",
        default: 0.1,
        min: 1e-6,
        max: 1e3,
      },
      {
        kind: "number",
        key: "maxCurrent",
        label: "Contact rating",
        quantity: "current",
        default: 10,
        min: 0,
        exclusiveMin: true,
        max: 1e4,
      },
    ],
    branches: RELAY_BRANCHES,
    stateSize: RELAY_STATE_SIZE,
    // The coil; COM to NC and to NO (an open contact's 1 GΩ still ties them for the solver).
    dcPaths: [
      [0, 1],
      [2, 3],
      [2, 4],
    ],
    create({ props, nodes, branches, stateOffset }) {
      const rated = numberProp(props, "coilVoltage");
      const resistance = numberProp(props, "coilResistance");
      const pullIn = numberProp(props, "pullIn");
      // The drop-out stays below the pull-in, so the two thresholds always form a band.
      const dropOut = Math.min(numberProp(props, "dropOut"), 0.95 * pullIn);
      void numberProp(props, "maxCurrent"); // a rating only (checked after the solve)
      return createRelayDevice(
        {
          coilResistance: resistance,
          coilInductance: numberProp(props, "coilInductance"),
          pullInCurrent: (pullIn * rated) / resistance,
          dropOutCurrent: (dropOut * rated) / resistance,
          contactResistance: numberProp(props, "contactResistance"),
          operateTime: numberProp(props, "operateTime"),
          releaseTime: numberProp(props, "releaseTime"),
        },
        nodes,
        branches,
        stateOffset,
      );
    },
  },
});
