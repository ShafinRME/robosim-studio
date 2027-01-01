import { expect, it } from "vitest";
import { PinShare } from "./pin-share";

it("gives the share of the time a pin was HIGH, anew after each call", () => {
  const pin = new PinShare();
  expect(pin.take(0)).toBe(0);
  pin.set(1, 250);
  expect(pin.take(1000)).toBe(0.75);
  expect(pin.take(1000)).toBe(1);
  expect(pin.take(2000)).toBe(1);
  pin.set(0, 2100);
  pin.set(1, 2200);
  pin.set(null, 2300);
  expect(pin.take(3000)).toBeCloseTo(0.2);
  expect(pin.take(4000)).toBe(0);
});
