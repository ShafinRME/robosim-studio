import { describe, expect, it } from "vitest";
import { pinInfoText, pinNameOf } from "./pin-info";

describe("pin tooltips (ADR 023 §1)", () => {
  it("names a pin with its net and voltage", () => {
    expect(
      pinInfoText({
        designator: "LED1",
        pin: "k",
        name: pinNameOf("led", "k"),
        net: "GND",
        voltage: 0,
      }),
    ).toBe("LED1 · k · Cathode · net GND · 0 V");
    expect(
      pinInfoText({
        designator: "LED1",
        pin: "a",
        name: "Anode",
        net: "N_LED1_a",
        voltage: 2.0128,
      }),
    ).toBe("LED1 · a · Anode · net N_LED1_a · 2.013 V");
  });
  it("leaves out names that only repeat the id, and a missing net or voltage", () => {
    expect(pinNameOf("resistor", "1")).toBeUndefined();
    expect(pinInfoText({ designator: "R1", pin: "1" })).toBe("R1 · 1");
    expect(
      pinInfoText({ designator: "Q1", pin: "b", name: pinNameOf("transistor.2n3904", "b") }),
    ).toBe("Q1 · b · Base");
  });
  it("knows nothing about unknown parts or pins", () => {
    expect(pinNameOf("no.such", "1")).toBeUndefined();
    expect(pinNameOf("led", "zz")).toBeUndefined();
  });
});
