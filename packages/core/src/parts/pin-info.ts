/**
 * Pin-name tooltips (ADR 023 §1): one line naming a pin, the same in the schematic and on the
 * breadboard — `LED1 · k · Cathode · net GND · 0 V`.
 */
import { formatQuantity } from "../circuit/quantities";
import { componentFor } from "./registry";

export interface PinInfo {
  /** The part's designator ("LED1"). */
  readonly designator: string;
  readonly pin: string;
  /** The pin's name from the part model ("Cathode"); left out when it only repeats the id. */
  readonly name?: string;
  readonly net?: string;
  /** DC voltage of the pin's net (V), once a DC solution exists. */
  readonly voltage?: number;
}

/** The model's name for a pin, unless it just repeats the id ("1" / "Pin 1"). */
export function pinNameOf(type: string, pin: string): string | undefined {
  const name = componentFor(type)?.pins.find((p) => p.id === pin)?.name;
  if (!name) return undefined;
  const plain = name.toLowerCase();
  if (plain === pin.toLowerCase() || plain === `pin ${pin.toLowerCase()}`) return undefined;
  return name;
}

/** The tooltip line. */
export function pinInfoText(info: PinInfo): string {
  const out = [info.designator, info.pin];
  if (info.name) out.push(info.name);
  if (info.net) out.push(`net ${info.net}`);
  if (info.voltage !== undefined && Number.isFinite(info.voltage)) {
    out.push(formatQuantity(info.voltage, "voltage", 4));
  }
  return out.join(" · ");
}
