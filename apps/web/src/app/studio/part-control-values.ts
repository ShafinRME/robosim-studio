/**
 * Pure helpers for the on-canvas part controls (ADR 017): which control a live property gets, how a
 * slider position maps to a value, and how values are shown. No React, unit-tested.
 */
import {
  formatQuantity,
  type CircuitInput,
  type ComponentDefinition,
  type PropertyDefinition,
} from "@robosim/core";

export type ControlKind = "toggle" | "press" | "slider";

export type PartControl = {
  readonly key: string;
  readonly kind: ControlKind;
  readonly property: PropertyDefinition;
};

/** The controls a part shows on the canvas: one per live property, in definition order. */
export function controlsOf(definition: ComponentDefinition | undefined): PartControl[] {
  return (definition?.properties ?? [])
    .filter((p) => p.live && !p.driven && (p.kind === "boolean" || p.kind === "number"))
    .map((property) => ({
      key: property.key,
      kind: property.kind === "number" ? "slider" : property.momentary ? "press" : "toggle",
      property,
    }));
}

/** Light spans five decades: the slider is logarithmic, 1 lx … 100 klx, with 0 at the far left. */
const LOG_DECADES = 5;

/** Slider position (0 … 1) of a value. */
export function sliderPosition(property: PropertyDefinition, value: number): number {
  if (property.kind !== "number") return 0;
  const min = property.min ?? 0;
  const max = property.max ?? 1;
  if (property.quantity === "illuminance") {
    if (!(value > 1)) return 0;
    return Math.min(1, Math.log10(value) / LOG_DECADES);
  }
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** The value at a slider position (0 … 1), rounded to what the control shows. */
export function sliderValue(property: PropertyDefinition, position: number): number {
  if (property.kind !== "number") return 0;
  const u = Math.min(1, Math.max(0, position));
  const min = property.min ?? 0;
  const max = property.max ?? 1;
  if (property.quantity === "illuminance") {
    if (u === 0) return 0;
    const lux = 10 ** (u * LOG_DECADES);
    return Math.min(max, Number(lux.toPrecision(lux < 10 ? 2 : 3)));
  }
  const raw = min + u * (max - min);
  // Percent to 0.1 %, temperature to 0.1 °C, anything else to 3 significant digits.
  if (property.quantity === "percent") return Math.round(raw * 1000) / 1000;
  if (property.quantity === "temperature") return Math.round(raw * 10) / 10;
  return Number(raw.toPrecision(3));
}

/** How far one arrow key / wheel notch moves a slider (in slider position). */
export const SLIDER_STEP = 0.01;
export const SLIDER_FINE_STEP = 0.001;
export const SLIDER_PAGE = 0.1;

/** A control's value as shown on the chip: "50 %", "500 lx", "25 °C". */
export function formatControlValue(property: PropertyDefinition, value: number): string {
  if (property.kind !== "number") return "";
  if (property.quantity === "percent") return `${Number((value * 100).toFixed(1))} %`;
  return formatQuantity(value, property.quantity, 3);
}

/**
 * The drawing with the buttons held right now (ADR 017): `held` maps part id → the momentary keys
 * held down. Parts and other props are shared, not copied.
 */
export function withHeld(
  input: CircuitInput,
  held: ReadonlyMap<string, ReadonlySet<string>>,
): CircuitInput {
  if (held.size === 0) return input;
  return {
    ...input,
    parts: input.parts.map((part) => {
      const keys = held.get(part.id);
      if (!keys || keys.size === 0) return part;
      const props = { ...part.props };
      for (const key of keys) props[key] = true;
      return { ...part, props };
    }),
  };
}
