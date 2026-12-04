/**
 * Live changes (ADR 017): what changed between the circuit that runs and the drawing now, when only
 * live values (a switch, a pot's wiper, light on an LDR) changed. Pure; the studio uses it to send
 * just those values to the running simulation instead of starting it again.
 */
import { liveKeys, type PropValue } from "./component";
import type { DefinitionLookup } from "./issues";
import type { CircuitInput } from "./netlist";
import type { LiveChange } from "./transient";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The live values that differ from `running` to `next`, or `null` when anything else changed (a
 * part, a pin, a wire, a label or a design value): then the circuit must start again. An empty list
 * means nothing that matters changed. A live value removed from the props goes back to its default.
 */
export function liveChanges(
  running: CircuitInput,
  next: CircuitInput,
  lookup: DefinitionLookup,
): LiveChange[] | null {
  if (running.parts.length !== next.parts.length) return null;
  if (!same(running.connections, next.connections) || !same(running.labels, next.labels)) {
    return null;
  }
  const changes: LiveChange[] = [];
  for (let i = 0; i < next.parts.length; i++) {
    const before = running.parts[i];
    const after = next.parts[i];
    if (!before || !after) return null;
    if (
      before.id !== after.id ||
      before.type !== after.type ||
      before.designator !== after.designator ||
      !same(before.pins, after.pins)
    ) {
      return null;
    }
    const definition = lookup(after.type);
    const live = liveKeys(definition);
    const keys = new Set([...Object.keys(before.props), ...Object.keys(after.props)]);
    for (const key of keys) {
      const a = Object.hasOwn(before.props, key) ? before.props[key] : undefined;
      const b = Object.hasOwn(after.props, key) ? after.props[key] : undefined;
      if (a === b) continue;
      if (!live.has(key)) return null;
      const property = definition?.properties.find((p) => p.key === key);
      const value: PropValue | undefined = b ?? property?.default;
      if (value === undefined) return null;
      changes.push({ part: after.id, key, value });
    }
  }
  return changes;
}
