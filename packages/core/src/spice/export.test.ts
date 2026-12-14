import { describe, expect, it } from "vitest";
import { circuit } from "../circuit/testing";
import { exportSpice, spiceFileName } from "./export";
import { spiceNumber } from "./format";
import { REFERENCE_CIRCUITS } from "./reference-circuits";

const deck = (id: string) => {
  const ref = REFERENCE_CIRCUITS.find((r) => r.id === id);
  if (!ref) throw new Error(id);
  return exportSpice(ref.input, { title: ref.title });
};

describe("SPICE netlist export (ADR 024 §3)", () => {
  it("writes a standard deck: title, elements, .op, .end; ground is node 0", () => {
    const { text, skipped } = deck("divider");
    const lines = text.trim().split("\n");
    expect(lines[0]).toBe("Voltage divider 10 V, 1 k / 2.2 k");
    expect(lines).toContain("V1 N_R1_1 0 DC 10");
    expect(lines).toContain("R1 N_R1_1 N_R1_2 1000");
    expect(lines).toContain("R2 N_R1_2 0 2200");
    expect(lines.slice(-2)).toEqual([".op", ".end"]);
    expect(skipped).toEqual([]);
  });

  it("every reference circuit exports with nothing left out", () => {
    for (const ref of REFERENCE_CIRCUITS) {
      const out = exportSpice(ref.input, { title: ref.title });
      expect(out.skipped, ref.id).toEqual([]);
      expect(out.text.endsWith(".end\n"), ref.id).toBe(true);
    }
  });

  it("names elements with their SPICE letter and models once", () => {
    const led = deck("battery-led").text;
    // Battery: EMF + internal resistance through an internal node.
    expect(led).toMatch(/^VBT1 N_\S+ BT1_r DC 9$/m);
    expect(led).toMatch(/^VBT1_int|^RBT1_int BT1_r 0 \S+$/m);
    expect(led).toMatch(/^DLED1 \S+ 0 D_DLED1$/m);
    expect(led).toMatch(/^\.model D_DLED1 D\(IS=\S+ N=2 RS=10\)$/m);
    // A junction with breakdown: its own reverse branch behind a voltage offset.
    const d = deck("rectifier-diodes").text;
    expect(d).toMatch(/^VD1_bv \S+ D1_bv DC \S+$/m);
    expect(d).toMatch(/^D1_bv D1_bv \S+ D_D1_BV$/m);
    const q = deck("npn-switch").text;
    expect(q).toMatch(/^Q1 \S+ \S+ 0 Q_Q1$/m);
    expect(q).toContain(".model Q_Q1 NPN(IS=6.734e-15 BF=200 BR=0.7371 VAF=74.03)");
    const m = deck("nmos-low-side").text;
    expect(m).toMatch(/^MQ1 \S+ \S+ 0 0 M_MQ1 W=1 L=1$/m);
    expect(m).toContain(".model M_MQ1 NMOS(LEVEL=1 VTO=2.1 KP=0.25 LAMBDA=0.02 IS=1e-30)");
    expect(m).toMatch(/^DQ1_body 0 \S+ D_DQ1_BODY$/m);
    expect(m).toMatch(/^VQ1_body_bv /m);
    const z = deck("zener-regulator").text;
    // Zener: breakdown 5.1 V − 5 mA·Rz, shifted by 30·V_T; its own series resistance Rz.
    expect(z).toMatch(/^VDZ1_bv \S+ DZ1_bv DC 4\.\d+$/m);
    expect(z).toMatch(/^\.model D_DZ1_BV D\(IS=\S+ N=1 RS=\S+\)$/m);
    const u = deck("opamp-noninverting").text;
    expect(u).toMatch(/^EU1 \S+ 0 \S+ \S+ 1000000$/m);
  });

  it("parts with no SPICE equivalent are named in a comment and reported", () => {
    const input = circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 9 }],
        ["U1", "regulator.7805"],
        ["R1", "resistor", { resistance: 100 }],
      ],
      [
        ["V1.+", "U1.in"],
        ["U1.out", "R1.1"],
        ["V1.-", "U1.gnd", "R1.2", "0"],
      ],
    );
    const out = exportSpice(input, { title: "Regulator" });
    expect(out.skipped).toEqual([
      { designator: "U1", type: "regulator.7805", reason: "no-spice-model" },
    ]);
    expect(out.text).toContain(
      "* U1 (regulator.7805): behavioural model with no SPICE equivalent, left out",
    );
    expect(out.text).toContain("R1 ");
  });

  it("a title cannot break the deck; numbers are plain SPICE numbers", () => {
    const out = exportSpice(REFERENCE_CIRCUITS[0]!.input, { title: "a\n.end\nR9 1 0 1" });
    expect(out.text.split("\n")[0]).toBe("a .end R9 1 0 1");
    expect(spiceNumber(0.000001)).toBe("0.000001");
    expect(spiceNumber(4.7e-9)).toBe("4.7e-9");
    expect(spiceNumber(1e15)).toBe("1000000000000000");
    expect(spiceNumber(1e22)).toBe("1e22");
    expect(spiceNumber(1 / 3)).toBe("0.333333333333");
    expect(() => spiceNumber(Number.NaN)).toThrow();
  });

  it("a waveform becomes a SPICE transient source with its average as DC", () => {
    const g = deck("generator-average").text;
    expect(g).toMatch(/^VXFG1 \S+ 0 DC 2 PULSE\(1 3 0 /m);
    expect(g).toMatch(/^C1 \S+ 0 0.000001 IC=0$/m);
  });
});

describe("spiceFileName", () => {
  it("slugs the project name, trimming dashes at both ends", () => {
    expect(spiceFileName("Transistor switch (Day 27)")).toBe("transistor-switch-day-27.cir");
    expect(spiceFileName('  My "test" / día 1  ')).toBe("my-test-d-a-1.cir");
    expect(spiceFileName("!!!")).toBe("circuit.cir");
    expect(spiceFileName("")).toBe("circuit.cir");
  });

  it("stays fast on a long run of punctuation (no slow regex)", () => {
    const start = Date.now();
    expect(spiceFileName(`${"-".repeat(100_000)}x${"-".repeat(100_000)}`)).toBe("x.cir");
    expect(Date.now() - start).toBeLessThan(200);
  });
});
