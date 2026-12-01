"use client";

/**
 * The multimeter's display on the schematic (ADR 015): an LCD panel under each meter with its live
 * reading — 4 digits, autoranging, "OL" over range — from the DC results, or at time t while Run
 * plays the circuit. Drawn inside the part's group, so it moves with the meter while dragging.
 */
import {
  METER_MODES,
  meterDisplay,
  meterReading,
  partBounds,
  type DcResult,
  type MeterMode,
  type Part,
} from "@robosim/core";
import { memo } from "react";

export const MULTIMETER_TYPE = "instrument.multimeter";

/** What one meter shows: its mode and reading, or null while there is no value. */
export type MeterShown = { readonly mode: MeterMode; readonly value: number | null };

export function meterModeOf(part: Part): MeterMode {
  const mode = part.props.mode;
  return (METER_MODES as readonly unknown[]).includes(mode) ? (mode as MeterMode) : "voltage";
}

/** Every meter's mode and reading (all meters are listed, even with no result yet). */
export function meterReadings(
  result: DcResult | null,
  parts: readonly Part[],
): ReadonlyMap<string, MeterShown> {
  const shown = new Map<string, MeterShown>();
  const byId = result?.ok ? new Map(result.parts.map((p) => [p.id, p])) : null;
  for (const part of parts) {
    if (part.type !== MULTIMETER_TYPE) continue;
    const mode = meterModeOf(part);
    const readouts = byId?.get(part.id)?.readouts ?? [];
    shown.set(part.id, { mode, value: meterReading(mode, readouts) });
  }
  return shown;
}

/**
 * Panel size (mils): narrower than the 400-mil span of the probe pins, so wires running straight
 * down from the probes never cross it.
 */
const WIDTH = 340;
const HEIGHT = 150;
const GAP = 40;
const HEADER = 36;

const MODE_TITLE: Readonly<Record<MeterMode, string>> = {
  voltage: "VOLTAGE",
  current: "CURRENT",
  resistance: "RESISTANCE",
};

/** The LCD panel of one meter, centred under the part (world units, always upright). */
export const MeterPanel = memo(function MeterPanel({
  part,
  meter,
}: {
  part: Part;
  meter: MeterShown;
}) {
  const b = partBounds(part);
  // Lying meter: under it, between the probe pins. Upright meter: its probes run up and down, so
  // the panel sits beside it, under the designator.
  const upright = part.rotation % 180 !== 0;
  const x = upright ? b.maxX + 30 : (b.minX + b.maxX) / 2 - WIDTH / 2;
  const y = upright ? (b.minY + b.maxY) / 2 + 70 : b.maxY + GAP;
  const display = meter.value === null ? null : meterDisplay(meter.mode, meter.value);
  const digits = display?.digits ?? "----";
  const unit = display?.unit ?? "";
  const ink = display?.overload ? "var(--warning)" : "var(--foreground)";
  return (
    <g
      data-testid="meter-display"
      data-meter={part.name}
      data-mode={meter.mode}
      data-reading={display ? `${display.digits}${display.unit ? ` ${display.unit}` : ""}` : ""}
      style={{ pointerEvents: "none" }}
    >
      <rect
        x={x}
        y={y}
        width={WIDTH}
        height={HEIGHT}
        rx={22}
        style={{
          fill: "var(--surface-2)",
          stroke: "var(--schematic-ink)",
          strokeWidth: "var(--schematic-pin-stroke)",
        }}
      />
      <rect
        x={x + 10}
        y={y + HEADER}
        width={WIDTH - 20}
        height={HEIGHT - HEADER - 10}
        rx={12}
        style={{ fill: "var(--canvas)", stroke: "var(--border)", strokeWidth: 3 }}
      />
      <text
        x={x + 18}
        y={y + HEADER / 2 + 1}
        dominantBaseline="central"
        fontSize={24}
        style={{
          fill: "var(--muted-foreground)",
          fontFamily: "var(--font-sans)",
          fontWeight: 600,
          letterSpacing: 2,
        }}
      >
        {MODE_TITLE[meter.mode]}
      </text>
      <text
        x={x + WIDTH - 80}
        y={y + HEADER + (HEIGHT - HEADER - 10) / 2}
        textAnchor="end"
        dominantBaseline="central"
        fontSize={66}
        style={{
          fill: display ? ink : "var(--faint-foreground)",
          fontFamily: "var(--font-mono)",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {digits}
      </text>
      <text
        x={x + WIDTH - 18}
        y={y + HEADER + (HEIGHT - HEADER - 10) / 2}
        textAnchor="end"
        dominantBaseline="central"
        fontSize={40}
        style={{ fill: ink, fontFamily: "var(--font-mono)", fontWeight: 500 }}
      >
        {unit}
      </text>
    </g>
  );
});
