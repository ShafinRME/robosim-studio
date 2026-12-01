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

const WIDTH = 600;
const HEIGHT = 210;
const GAP = 50;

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
  const x = (b.minX + b.maxX) / 2 - WIDTH / 2;
  const y = b.maxY + GAP;
  const display = meter.value === null ? null : meterDisplay(meter.mode, meter.value);
  const digits = display?.digits ?? "- - - -";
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
        rx={28}
        style={{
          fill: "var(--surface-2)",
          stroke: "var(--schematic-ink)",
          strokeWidth: "var(--schematic-pin-stroke)",
        }}
      />
      <rect
        x={x + 18}
        y={y + 58}
        width={WIDTH - 36}
        height={HEIGHT - 76}
        rx={14}
        style={{ fill: "var(--canvas)", stroke: "var(--border)", strokeWidth: 4 }}
      />
      <text
        x={x + 26}
        y={y + 32}
        dominantBaseline="central"
        fontSize={38}
        style={{
          fill: "var(--muted-foreground)",
          fontFamily: "var(--font-sans)",
          fontWeight: 600,
          letterSpacing: 4,
        }}
      >
        {MODE_TITLE[meter.mode]}
      </text>
      <text
        x={x + WIDTH - 140}
        y={y + 58 + (HEIGHT - 76) / 2}
        textAnchor="end"
        dominantBaseline="central"
        fontSize={96}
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
        x={x + WIDTH - 36}
        y={y + 58 + (HEIGHT - 76) / 2}
        textAnchor="end"
        dominantBaseline="central"
        fontSize={60}
        style={{ fill: ink, fontFamily: "var(--font-mono)", fontWeight: 500 }}
      >
        {unit}
      </text>
    </g>
  );
});
