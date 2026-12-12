import { describe, expect, it } from "vitest";
import { groupParts, searchParts } from "./catalog";
import { PARTS } from "./registry";

const types = (query: string) => searchParts(query).map((m) => m.part.type);

describe("parts catalogue", () => {
  it("groups every part once, sources first", () => {
    const groups = groupParts();
    expect(groups[0]?.label).toBe("Sources");
    expect(groups.flatMap((g) => g.parts)).toHaveLength(PARTS.length);
  });

  it("lists everything for an empty search", () => {
    expect(searchParts("  ")).toHaveLength(PARTS.length);
  });

  it("finds parts by name, prefix, keyword, designator and category", () => {
    expect(types("res")[0]).toBe("resistor");
    expect(types("pot")[0]).toBe("resistor.potentiometer");
    expect(types("battery")[0]).toBe("source.battery");
    expect(types("battery")).toContain("source.dc-voltage");
    expect(types("gnd")[0]).toBe("ground");
    expect(types("sw")[0]).toBe("switch.spst");
    expect(types("toggle")).toEqual(["switch.spst"]);
    expect(types("passives")).toEqual(
      expect.arrayContaining(["resistor", "resistor.potentiometer"]),
    );
  });

  it("needs every word to match", () => {
    // The name match comes first; parts whose description mentions both words follow.
    expect(types("dc current")[0]).toBe("source.dc-current");
    expect(types("dc current")).toEqual(expect.arrayContaining(["source.dc-current", "capacitor"]));
    expect(types("resistor banana")).toEqual([]);
    expect(types("Switch (SPST)")).toEqual(["switch.spst"]);
  });

  it("understands values: 10k → resistor (and pot) with 10 kΩ ready", () => {
    const [first] = searchParts("10k");
    expect(first?.part.type).toBe("resistor");
    expect(first?.preset).toEqual({ key: "resistance", value: 10_000, text: "10k" });
    expect(types("4k7")).toContain("resistor.potentiometer");
    expect(searchParts("9v")[0]).toMatchObject({
      part: { type: "source.dc-voltage" },
      preset: { key: "voltage", value: 9 },
    });
    expect(searchParts("resistor 220")[0]?.preset).toBeUndefined();
    // A current is also a fuse rating (Day 24): the source still comes first.
    expect(types("2mA")).toEqual(["source.dc-current", "fuse"]);
  });

  it("reads ohms written as a word or as RKM codes", () => {
    expect(searchParts("220R")[0]?.preset).toEqual({ key: "resistance", value: 220, text: "220R" });
    expect(searchParts("4R7")[0]?.preset?.value).toBeCloseTo(4.7);
    expect(searchParts("10kohm")[0]?.preset?.value).toBe(10_000);
    expect(searchParts("10k")[0]?.score).toBeLessThan(searchParts("10kohm")[0]?.score ?? 0);
  });

  it("ignores values a part cannot take", () => {
    expect(types("0r")).not.toContain("resistor");
  });
});

describe("search by part number (Day 22)", () => {
  it("a part number comes first even when it also reads as a value (2n3904 = 2.3904 n)", () => {
    for (const [query, type] of [
      ["2n3904", "transistor.2n3904"],
      ["2N3906", "transistor.2n3906"],
      ["2n7000", "mosfet.2n7000"],
      ["bs250", "mosfet.bs250"],
      ["lm358", "opamp.lm358"],
      ["1n4148", "diode.1n4148"],
    ] as const) {
      expect(searchParts(query)[0]?.part.type, query).toBe(type);
    }
  });

  it("values still find resistors first", () => {
    expect(searchParts("10k")[0]?.part.type).toBe("resistor");
    expect(searchParts("4k7")[0]?.part.type).toBe("resistor");
  });
});
