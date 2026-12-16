import { componentFor, requireComponent, type CircuitInput } from "@robosim/core";
import { describe, expect, it } from "vitest";
import {
  controlsOf,
  formatControlValue,
  sliderPosition,
  sliderValue,
  withHeld,
} from "./part-control-values";

const prop = (type: string, key: string) => {
  const found = requireComponent(type).properties.find((p) => p.key === key);
  if (!found) throw new Error(`${type} has no ${key}`);
  return found;
};

describe("part controls (ADR 017)", () => {
  it("gives each interactive part the right control, others none", () => {
    const kinds = (type: string) => controlsOf(componentFor(type)).map((c) => `${c.key}:${c.kind}`);
    expect(kinds("switch.spst")).toEqual(["closed:toggle"]);
    expect(kinds("switch.push-button")).toEqual(["pressed:press"]);
    expect(kinds("switch.push-button-nc")).toEqual(["pressed:press"]);
    expect(kinds("resistor.potentiometer")).toEqual(["position:slider"]);
    expect(kinds("sensor.ldr")).toEqual(["light:slider"]);
    expect(kinds("sensor.ntc-thermistor")).toEqual(["temperature:slider"]);
    expect(kinds("resistor")).toEqual([]);
  });

  it("a pot's slider is linear, to 0.1 %", () => {
    const wiper = prop("resistor.potentiometer", "position");
    expect(sliderPosition(wiper, 0.25)).toBeCloseTo(0.25);
    expect(sliderValue(wiper, 0.12345)).toBe(0.123);
    expect(sliderValue(wiper, -1)).toBe(0);
    expect(sliderValue(wiper, 2)).toBe(1);
    expect(formatControlValue(wiper, 0.5)).toBe("50 %");
  });

  it("light is logarithmic: 0 lx at the left, 1 lx … 100 klx across", () => {
    const light = prop("sensor.ldr", "light");
    expect(sliderValue(light, 0)).toBe(0);
    expect(sliderValue(light, 0.2)).toBe(10);
    expect(sliderValue(light, 0.4)).toBe(100);
    expect(sliderValue(light, 1)).toBe(100_000);
    expect(sliderPosition(light, 1000)).toBeCloseTo(0.6);
    expect(sliderPosition(light, 0)).toBe(0);
    // Round trip: a step moves the value, never sticks.
    expect(sliderValue(light, sliderPosition(light, 100) + 0.01)).toBe(112);
    expect(formatControlValue(light, 500)).toBe("500 lx");
    expect(formatControlValue(light, 20_000)).toBe("20 klx");
  });

  it("temperature is linear from −40 to 125 °C, to 0.1 °C", () => {
    const temperature = prop("sensor.ntc-thermistor", "temperature");
    expect(sliderValue(temperature, 0)).toBe(-40);
    expect(sliderValue(temperature, 1)).toBe(125);
    expect(sliderPosition(temperature, 25)).toBeCloseTo(65 / 165);
    expect(formatControlValue(temperature, 25)).toBe("25 °C");
  });

  it("held buttons are added to the drawing without touching the rest", () => {
    const input: CircuitInput = {
      parts: [
        { id: "sw1", type: "switch.push-button", designator: "SW1", pins: ["1", "2"], props: {} },
        { id: "r1", type: "resistor", designator: "R1", pins: ["1", "2"], props: {} },
      ],
      connections: [],
      labels: [],
    };
    expect(withHeld(input, new Map())).toBe(input);
    const held = withHeld(input, new Map([["sw1", new Set(["pressed"])]]));
    expect(held.parts[0]?.props).toEqual({ pressed: true });
    expect(held.parts[1]).toBe(input.parts[1]);
    expect(input.parts[0]?.props).toEqual({});
  });
});
