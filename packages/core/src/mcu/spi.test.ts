import { describe, expect, it } from "vitest";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { createAvrChip } from "./avr-chip";
import { boardById } from "./boards";
import { accuracyFor, createCosim, startBoards } from "./cosim";
import { toIntelHex } from "./hex";
import { oledProgram } from "./oled-program";
import type { SpiBus } from "./spi-wiring";

/** SPI (ADR 037 §2): the chip's port, and the bus as the drawing wires it. */

const UNO = boardById("arduino-uno")!;
const [DDRB, PORTB] = [0x04, 0x05];
const [SPCR, SPSR, SPDR] = [0x4c, 0x4d, 0x4e];

function chipWith(asm: AvrAssembler, quiet?: ReadonlySet<string>) {
  const log: { what: string; cycle: number }[] = [];
  const chip = createAvrChip(UNO, asm.bytes());
  const bus: SpiBus = {
    transfer: (byte) => void log.push({ what: byte.toString(16), cycle: chip.cycles }),
    edge: (pin, high) => void log.push({ what: `${pin}${high ? "+" : "-"}`, cycle: chip.cycles }),
  };
  chip.connectSpi(bus, quiet);
  return { chip, log };
}

describe("the chip's SPI port", () => {
  const send = (control: number, double: number) => {
    const asm = new AvrAssembler();
    asm.sbi(DDRB, 2).sbi(DDRB, 3).sbi(DDRB, 5);
    asm.ldi(16, control).sts(SPCR, 16).ldi(16, double).sts(SPSR, 16);
    asm.ldi(16, 0xa1).sts(SPDR, 16);
    asm.label("wait").lds(17, SPSR).sbrs(17, 7).rjmp("wait").lds(18, SPDR);
    asm.ldi(16, 0x12).sts(SPDR, 16);
    asm.label("end").rjmp("end");
    return chipWith(asm);
  };

  it("sends a byte in eight clocks, at the frequency the program sets", () => {
    for (const [control, double, frequency] of [
      [0x50, 1, 8e6],
      [0x50, 0, 4e6],
      [0x51, 0, 1e6],
      [0x53, 0, 125e3],
    ] as const) {
      const { chip, log } = send(control, double);
      chip.runTo(10_000);
      expect(chip.spi()).toEqual({ frequency });
      const bytes = log.filter((l) => !/[+-]/.test(l.what));
      expect(bytes.map((b) => b.what)).toEqual(["a1", "12"]);
      const clocks = (8 * 16e6) / frequency;
      const gap = bytes[1]!.cycle - bytes[0]!.cycle;
      expect(gap).toBeGreaterThanOrEqual(clocks);
      expect(gap).toBeLessThan(clocks + 20); // the program's own instructions
    }
  });

  it("DORD sends the lowest bit first; a slave or a switched-off port sends nothing", () => {
    const { chip, log } = send(0x70, 1);
    chip.runTo(2000);
    expect(log.map((l) => l.what)).toEqual(expect.arrayContaining(["85", "48"]));
    for (const control of [0x40, 0x10]) {
      const off = send(control, 1);
      off.chip.runTo(2000);
      expect(off.chip.spi()).toBeNull();
      expect(off.log.filter((l) => !/[+-]/.test(l.what))).toEqual([]);
    }
  });

  it("tells the bus every change of a quiet pin, and its caller only the last one", () => {
    const asm = new AvrAssembler();
    asm.sbi(DDRB, 1).sbi(DDRB, 2);
    for (let i = 0; i < 5; i++) asm.sbi(PORTB, 1).cbi(PORTB, 1);
    asm.sbi(PORTB, 1).label("end").rjmp("end");
    const { chip, log } = chipWith(asm, new Set(["D9"]));
    const first = chip.runTo(1000, true); // stops for D10, not for D9
    expect(first.changes.map((c) => c.pin).sort()).toEqual(["D10", "D9"]);
    const rest = chip.runTo(1000, true);
    expect(rest.changes.map((c) => `${c.pin} ${c.mode}`)).toEqual(["D9 output-high"]);
    expect(chip.cycles).toBeGreaterThanOrEqual(1000);
    expect(log.filter((l) => l.what === "D9+")).toHaveLength(6);
  });
});

type Part = Parameters<typeof circuit>[0][number];
type Join = Parameters<typeof circuit>[1][number];
const WIRED: Record<string, Join> = {
  vcc: ["A1.V5", "DS1.vcc"],
  gnd: ["A1.GND", "DS1.gnd"],
  clk: ["A1.D13", "DS1.clk"],
  mosi: ["A1.D11", "DS1.mosi"],
  cs: ["A1.D10", "DS1.cs"],
  dc: ["A1.D9", "DS1.dc"],
  res: ["A1.D8", "DS1.res"],
};

function start(joins: Join[], more: Part[] = [], hex = toIntelHex(oledProgram("spi"))) {
  const input = circuit(
    [
      ["A1", "board.arduino-uno", { program: "file" }],
      ["DS1", "display.oled-ssd1306-spi"],
      ...more,
    ],
    joins,
  );
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map([["a1", hex]]));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const pixels = (time: number) => {
    const moved = cosim.advanceTo(time);
    if (!moved.ok) throw new Error(moved.message);
    const parts = cosim.withChipReadouts(started.run.sample().parts);
    return parts.find((p) => p.designator === "DS1")!.readouts.find((r) => r.key === "pixels")!
      .value;
  };
  return { run: started.run, pixels, said: () => cosim.warnings().map((w) => w.message) };
}
const without = (...pins: string[]) =>
  Object.entries(WIRED).flatMap(([pin, join]) => (pins.includes(pin) ? [] : [join]));

describe("an OLED on the Uno's SPI pins", { timeout: 20_000 }, () => {
  it("shows the same picture as on I2C, also through resistors and with CS on GND", () => {
    const { pixels, said } = start(without());
    expect(pixels(0.1)).toBe(327);
    expect(said()).toEqual([]);
    const inLine = start(
      [...without("mosi"), ["A1.D11", "R1.1"], ["R1.2", "DS1.mosi"]],
      [["R1", "resistor", { resistance: 220 }]],
    );
    expect(inLine.pixels(0.1)).toBe(327);
    expect(start([...without("cs"), ["DS1.cs", "A1.GND"]]).pixels(0.1)).toBe(327);
    expect(start(without("res")).pixels(0.1)).toBe(327); // its pull-up keeps it out of reset
  });

  it("stays dark and says why: a missing or swapped wire, no power, held in reset", () => {
    const cases: [Join[], RegExp][] = [
      [without("cs"), /wire CS of DS1/],
      [without("dc"), /wire DC of DS1/],
      [without("vcc"), /wire VCC and GND of DS1/],
      [without("clk"), /wire CLK of DS1 to D13 and MOSI to D11/],
      [
        [...without("clk", "mosi"), ["A1.D13", "DS1.mosi"], ["A1.D11", "DS1.clk"]],
        /CLK and MOSI of DS1 are swapped/,
      ],
      [[...without("res"), ["DS1.res", "A1.GND"]], /RES of DS1 is LOW/],
      [[...without("cs"), ["DS1.cs", "A1.V5"]], /CS of DS1 stays HIGH/],
    ];
    for (const [joins, message] of cases) {
      const { pixels, said } = start(joins);
      expect(pixels(0.05), String(message)).toBe(0);
      expect(said(), String(message)).toHaveLength(1);
      expect(said()[0]).toMatch(message);
    }
  });

  it("a reset button on RES switches it off until the sketch sets it up again", () => {
    const { pixels, run } = start(
      [...without("res"), ["DS1.res", "SW1.1"], ["SW1.2", "A1.GND"]],
      [["SW1", "switch.spst", { closed: false }]],
    );
    expect(pixels(0.1)).toBe(327);
    run.setProps([{ part: "sw1", key: "closed", value: true }]);
    expect(pixels(0.15)).toBe(0);
    run.setProps([{ part: "sw1", key: "closed", value: false }]);
    expect(pixels(0.2)).toBe(0);
  });

  it("software SPI on other pins: bits clocked out by the program itself", () => {
    // MOSI D8, CLK D9, DC D10, CS D11: charge pump and display on, then every pixel on.
    const [MOSI, CLK, DC, CS] = [0, 1, 2, 3];
    const asm = new AvrAssembler();
    asm.ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16);
    asm.sbi(PORTB, CS);
    for (const pin of [MOSI, CLK, DC, CS]) asm.sbi(DDRB, pin);
    asm.cbi(PORTB, CS);
    for (const byte of [0x8d, 0x14, 0xaf, 0xa5]) asm.ldi(16, byte).call("byte");
    asm.sbi(PORTB, CS).label("end").rjmp("end");
    asm.label("byte").ldi(18, 8);
    asm.label("bit").cbi(PORTB, CLK).sbrs(16, 7).cbi(PORTB, MOSI).sbrc(16, 7).sbi(PORTB, MOSI);
    asm.sbi(PORTB, CLK).add(16, 16).dec(18).brne("bit").ret();
    const joins: Join[] = [
      WIRED.vcc!,
      WIRED.gnd!,
      ["A1.D8", "DS1.mosi"],
      ["A1.D9", "DS1.clk"],
      ["A1.D10", "DS1.dc"],
      ["A1.D11", "DS1.cs"],
    ];
    const { pixels, said } = start(joins, [], toIntelHex(asm.bytes()));
    expect(pixels(0.01)).toBe(128 * 64);
    expect(said()).toEqual([]);
  });
});
