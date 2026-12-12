/**
 * Resistor colour code (IEC 60062), 4 bands: two digits, multiplier, tolerance (gold 5 %).
 * Used to draw a resistor on the breadboard as it really looks.
 */
export const BAND_COLORS = [
  "black",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "violet",
  "grey",
  "white",
] as const;
export type BandColor = (typeof BAND_COLORS)[number] | "gold" | "silver";

/** Bands of a resistance in ohms: e.g. 330 → orange, orange, brown, gold. Out of range: null. */
export function resistorBands(ohms: number): [BandColor, BandColor, BandColor, BandColor] | null {
  if (!Number.isFinite(ohms) || ohms < 0.1 || ohms >= 100e9) return null;
  // Two significant digits, rounded (E-series values are exact).
  let exponent = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exponent);
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exponent += 1;
  }
  const first = Math.floor(digits / 10);
  const second = digits % 10;
  const multiplier: BandColor =
    exponent === -1 ? "gold" : exponent === -2 ? "silver" : (BAND_COLORS[exponent] ?? "white");
  if (exponent < -2 || exponent > 9) return null;
  return [BAND_COLORS[first] ?? "black", BAND_COLORS[second] ?? "black", multiplier, "gold"];
}
