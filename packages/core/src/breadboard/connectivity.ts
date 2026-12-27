/**
 * Breadboard connectivity (ADR 021 §1–4): pins in the holes of one strip are connected; a jumper
 * joins the strips of its two ends. The result feeds the same netlist as the schematic.
 */
import type { PinRef } from "../circuit/netlist";
import type { Breadboard, Part } from "../project";
import { holeAt, holeIndex, type Hole } from "./board";
import { boardPinsOf, type BoardPin } from "./footprints";

export interface BoardConnectivity {
  /** Pin pairs to add to the netlist's connections. */
  readonly connections: readonly (readonly [PinRef, PinRef])[];
  /** The hole each pin sits in (`part\0pin` → hole); pins not in a hole are absent. */
  readonly pinHoles: ReadonlyMap<string, Hole>;
  /** Pins by hole name key `x,y`: two or more means leads share a hole. */
  readonly occupied: ReadonlyMap<string, readonly BoardPin[]>;
  /** Strip id → its connected group (strips joined by jumpers share a group). */
  readonly groupOfStrip: (strip: string) => string;
  /** Every placed pin (in a hole or not). */
  readonly pins: readonly BoardPin[];
}

const pinKey = (part: string, pin: string) => `${part}\u0000${pin}`;

export function breadboardConnectivity(
  parts: readonly Pick<Part, "id" | "type" | "board">[],
  breadboard: Breadboard,
): BoardConnectivity {
  const index = holeIndex(breadboard.boards);
  // Union-find over strip ids (jumpers join two strips).
  const parent = new Map<string, string>();
  const find = (s: string): string => {
    let root = s;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root) as string;
    let i = s;
    while (parent.has(i) && parent.get(i) !== root) {
      const next = parent.get(i) as string;
      parent.set(i, root);
      i = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    // Smaller id wins, so groups are stable whatever the order.
    if (ra < rb) parent.set(rb, ra);
    else parent.set(ra, rb);
  };
  for (const jumper of breadboard.jumpers) {
    const a = holeAt(index, jumper.a[0], jumper.a[1]);
    const b = holeAt(index, jumper.b[0], jumper.b[1]);
    if (a && b) union(a.strip, b.strip);
  }

  const pins = parts.flatMap(boardPinsOf);
  const pinHoles = new Map<string, Hole>();
  // A pin that comes out twice (a Nano's GND) joins its two strips like a jumper.
  const strips = new Map<string, string>();
  for (const pin of pins) {
    const strip = holeAt(index, pin.x, pin.y)?.strip;
    const other = strips.get(pinKey(pin.part, pin.pin));
    if (strip && other) union(strip, other);
    else if (strip) strips.set(pinKey(pin.part, pin.pin), strip);
  }
  const occupied = new Map<string, BoardPin[]>();
  const firstInGroup = new Map<string, BoardPin>();
  const connections: [PinRef, PinRef][] = [];
  for (const pin of pins) {
    const hole = holeAt(index, pin.x, pin.y);
    if (!hole) continue;
    const id = pinKey(pin.part, pin.pin);
    if (!pinHoles.has(id)) pinHoles.set(id, hole);
    const k = `${hole.x},${hole.y}`;
    occupied.set(k, [...(occupied.get(k) ?? []), pin]);
    const group = find(hole.strip);
    const first = firstInGroup.get(group);
    if (!first) firstInGroup.set(group, pin);
    else if (first.part !== pin.part || first.pin !== pin.pin)
      connections.push([
        { part: first.part, pin: first.pin },
        { part: pin.part, pin: pin.pin },
      ]);
  }
  return { connections, pinHoles, occupied, groupOfStrip: find, pins };
}
