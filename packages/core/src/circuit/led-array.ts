/**
 * Several LEDs in one package that share a common pin (ADR 019 §6): a 7-segment display (8 LEDs)
 * and an RGB LED (3 LEDs). Every LED is the same junction model as the single LED (ADR 013), so
 * forward voltages, currents and brightness follow the same physics.
 *
 * Common cathode: each LED's anode is its own pin and every cathode is the common pin. Common anode:
 * the other way round.
 */
import type { Device, Readout } from "./component";
import { junctionCurrent, type JunctionModel } from "./junction";
import type { MnaContext, Solution } from "./mna";

export type CommonPin = "cathode" | "anode";
export const COMMON_PINS: readonly CommonPin[] = ["cathode", "anode"];

export interface LedChannel {
  /** Readout key of its brightness ("seg.a", "red"…). */
  readonly key: string;
  /** Readout label ("Segment a", "Red"). */
  readonly label: string;
  readonly model: JunctionModel;
}

export interface LedArrayOptions {
  readonly channels: readonly LedChannel[];
  readonly common: CommonPin;
  /** Current (A) at which an LED of the array is 100 % bright. */
  readonly ratedCurrent: number;
}

/**
 * The device: pins in definition order are the channels' own pins, then the common pin. Readouts:
 * every channel's brightness (current ÷ rated, 0 when dark), its current, the highest LED current
 * (checked against "maxCurrent") and the common pin's current.
 */
/** Below this an LED gives no visible light: shown as 0 %, not as a leakage figure like 4e-36 %. */
export const LED_DARK_CURRENT = 1e-9;

/** Brightness as a fraction of the rated current; 0 when reversed or below `LED_DARK_CURRENT`. */
export function ledBrightness(current: number, ratedCurrent: number): number {
  return current < LED_DARK_CURRENT ? 0 : current / ratedCurrent;
}

export function createLedArrayDevice(nodes: readonly number[], options: LedArrayOptions): Device {
  const { channels, common, ratedCurrent } = options;
  const commonNode = nodes[channels.length] ?? 0;
  const ends = channels.map((_, i) => {
    const own = nodes[i] ?? 0;
    return common === "cathode"
      ? { anode: own, cathode: commonNode }
      : { anode: commonNode, cathode: own };
  });
  const across = (s: Solution, i: number) => {
    const end = ends[i];
    return end ? s.voltage(end.anode) - s.voltage(end.cathode) : 0;
  };
  const currents = (s: Solution) =>
    channels.map((channel, i) => junctionCurrent(across(s, i), channel.model).i);

  return {
    stamp() {
      // Nothing linear: every LED is a Newton companion.
    },
    stampNonlinear(ctx: MnaContext, guess: Solution) {
      channels.forEach((channel, i) => {
        const end = ends[i];
        if (!end) return;
        const v0 = across(guess, i);
        const { i: current, g } = junctionCurrent(v0, channel.model);
        ctx.conductance(end.anode, end.cathode, g);
        ctx.current(end.anode, end.cathode, current - g * v0);
      });
    },
    report(solution) {
      const flowing = currents(solution);
      const readouts: Readout[] = channels.map((channel, i) => ({
        key: channel.key,
        label: channel.label,
        quantity: "percent",
        value: ledBrightness(flowing[i] ?? 0, ratedCurrent),
      }));
      const highest = flowing.reduce((max, i) => (Math.abs(i) > Math.abs(max) ? i : max), 0);
      const total = flowing.reduce((sum, i) => sum + i, 0);
      readouts.push(
        { key: "current", label: "Highest LED current", quantity: "current", value: highest },
        { key: "commonCurrent", label: "Common pin current", quantity: "current", value: total },
      );
      return readouts;
    },
    pinCurrents(solution) {
      // Into each own pin: + for common cathode (the anode is the own pin), − for common anode.
      const flowing = currents(solution);
      const sign = common === "cathode" ? 1 : -1;
      const own = flowing.map((i) => sign * i);
      return [...own, -own.reduce((sum, i) => sum + i, 0)];
    },
  };
}
