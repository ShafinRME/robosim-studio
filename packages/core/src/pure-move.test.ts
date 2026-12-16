import { describe, expect, it } from "vitest";
import { buildProject } from "./examples/build";
import { isPureMove } from "./project-store";

/** V1 → R1 → R2 → ground: three wires, two grounds. */
function divider() {
  return buildProject(
    "Divider",
    [
      { id: "v1", type: "source.dc-voltage", name: "V1", x: -500, y: 0, props: { voltage: 5 } },
      { id: "r1", type: "resistor", name: "R1", x: 0, y: -200 },
      { id: "r2", type: "resistor", name: "R2", x: 400, y: 0, rotation: 90 },
      { id: "g1", type: "ground", name: "GND1", x: -500, y: 400 },
      { id: "g2", type: "ground", name: "GND2", x: 400, y: 400 },
    ],
    [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "R2.1"],
      ["V1.-", "GND1.1"],
      ["R2.2", "GND2.1"],
    ],
  );
}

describe("isPureMove (Day 31: a drag that only shifts what is selected)", () => {
  it("everything selected: the whole drawing shifts", () => {
    const p = divider();
    const all = [...p.parts, ...p.wires, ...p.labels].map((item) => item.id);
    expect(isPureMove(p, all)).toBe(true);
  });

  it("one part with wires to the rest: the wires stretch, so it is not pure", () => {
    expect(isPureMove(divider(), ["r1"])).toBe(false);
  });

  it("selected wires move rigidly with the part, as the drop does (ADR 009): pure", () => {
    const p = divider();
    const r1Wires = p.wires.filter((_, i) => i < 2).map((w) => w.id);
    expect(isPureMove(p, ["r1", ...r1Wires])).toBe(true);
  });

  it("two parts joined by an unselected wire: that wire stretches, not pure", () => {
    expect(isPureMove(divider(), ["r1", "r2"])).toBe(false);
  });

  it("a loose part on its own is pure", () => {
    const p = buildProject("Loose", [{ id: "r1", type: "resistor", name: "R1", x: 0, y: 0 }], []);
    expect(isPureMove(p, ["r1"])).toBe(true);
  });

  it("an unknown id is not a move at all", () => {
    expect(isPureMove(divider(), ["nope"])).toBe(true);
  });
});
