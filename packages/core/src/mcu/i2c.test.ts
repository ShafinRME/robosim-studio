import { describe, expect, it } from "vitest";
import type { DcPart } from "../circuit/dc";
import { circuit } from "../circuit/testing";
import { createCircuitTransient } from "../circuit/transient";
import { componentFor } from "../parts/registry";
import { AvrAssembler } from "./avr-asm";
import { createAvrChip } from "./avr-chip";
import type { I2cBus } from "./avr-twi";
import { boardById } from "./boards";
import { accuracyFor, createCosim, startBoards } from "./cosim";
import { screenPixel, type DeviceScreen } from "./devices/device";
import { toIntelHex } from "./hex";
import { OLED_COUNTER, OLED_GREETING, OLED_LETTERS, OLED_SKETCH } from "./oled-program";

/** I2C (ADR 037 §2): the chip's port on a bus, and the bus as the drawing wires it. */

const UNO = boardById("arduino-uno")!;
const TWBR = 0xb8;
const TWSR = 0xb9;
const TWDR = 0xbb;
const TWCR = 0xbc;

/** A bus that writes down what happens on it, and when. */
function recorder(answers: Partial<I2cBus> = {}) {
  const log: { what: string; cycle: number }[] = [];
  let cycles = () => 0;
  const note = (what: string) => void log.push({ what, cycle: cycles() });
  const bus: I2cBus = {
    free: () => answers.free?.() ?? true,
    start: () => note("start"),
    address(address, read) {
      note(`${address.toString(16)}${read ? "r" : "w"}`);
      return answers.address?.(address, read) ?? true;
    },
    write(byte) {
      note(byte.toString(16));
      return answers.write?.(byte) ?? true;
    },
    read(ack) {
      note(ack ? "read+" : "read-");
      return answers.read?.(ack) ?? 0x5a;
    },
    stop: () => note("stop"),
  };
  return { bus, log, watch: (now: () => number) => (cycles = now) };
}

/** Puts `value` in TWCR and waits for TWINT; the status then goes to 0x100 + 2n, TWDR beside it. */
function step(asm: AvrAssembler, n: number, value: number, data?: number) {
  if (data !== undefined) asm.ldi(16, data).sts(TWDR, 16);
  asm.ldi(16, value).sts(TWCR, 16);
  asm.label(`w${n}`).lds(17, TWCR).sbrs(17, 7).rjmp(`w${n}`);
  asm.lds(16, TWSR).sts(0x100 + 2 * n, 16);
  asm.lds(16, TWDR).sts(0x101 + 2 * n, 16);
}

/** The status and data bytes `step` stored, sent out over serial at the end of the program. */
function report(asm: AvrAssembler, steps: number) {
  asm.ldi(16, 0x08).sts(0xc1, 16); // TXEN0
  for (let i = 0; i < 2 * steps; i++) {
    asm.label(`s${i}`).lds(17, 0xc0).sbrs(17, 5).rjmp(`s${i}`);
    asm.lds(16, 0x100 + i).sts(0xc6, 16);
  }
  asm.label("end").rjmp("end");
}

function chipWith(asm: AvrAssembler, bus: I2cBus) {
  const chip = createAvrChip(UNO, asm.bytes());
  chip.connectI2c(bus);
  return chip;
}

describe("the chip's I2C port", () => {
  it("writes, restarts and reads with the datasheet's status codes", () => {
    const asm = new AvrAssembler();
    asm.ldi(16, 72).sts(TWBR, 16); // 100 kHz
    step(asm, 0, 0xa4); // START
    step(asm, 1, 0x84, 0x50 << 1); // SLA+W
    step(asm, 2, 0x84, 0x12); // data
    step(asm, 3, 0xa4); // repeated START
    step(asm, 4, 0x84, (0x50 << 1) | 1); // SLA+R
    step(asm, 5, 0xc4); // read, ACK
    step(asm, 6, 0x84); // read, NACK
    asm.ldi(16, 0x94).sts(TWCR, 16); // STOP
    asm.label("stop").lds(17, TWCR).sbrc(17, 4).rjmp("stop");
    report(asm, 7);
    const { bus, log, watch } = recorder();
    const chip = chipWith(asm, bus);
    watch(() => chip.cycles);
    chip.runTo(200_000);
    const sent = chip.takeSerial().bytes.map((b) => b.byte);
    expect(sent.filter((_, i) => i % 2 === 0)).toEqual([0x08, 0x18, 0x28, 0x10, 0x40, 0x50, 0x58]);
    expect([sent[11], sent[13]]).toEqual([0x5a, 0x5a]);
    expect(log.map((e) => e.what)).toEqual([
      ...["start", "50w", "12", "start", "50r", "read+", "read-", "stop"],
    ]);
    // 160 cycles a clock: a byte and its ACK take nine clocks, plus the program's own cycles.
    const byte = log[2]!.cycle - log[1]!.cycle;
    expect(byte).toBeGreaterThanOrEqual(9 * 160);
    expect(byte).toBeLessThan(9 * 160 + 40);
    expect(chip.i2c()?.frequency).toBe(100_000);
  });

  it("nobody there: NACK for the address and for data", () => {
    const asm = new AvrAssembler();
    asm.ldi(16, 12).sts(TWBR, 16); // 400 kHz
    step(asm, 0, 0xa4);
    step(asm, 1, 0x84, 0x20 << 1);
    step(asm, 2, 0x84, 0x99);
    report(asm, 3);
    const { bus } = recorder({ address: () => false, write: () => false });
    const chip = chipWith(asm, bus);
    chip.runTo(100_000);
    const status = chip.takeSerial().bytes.filter((_, i) => i % 2 === 0);
    expect(status.map((b) => b.byte)).toEqual([0x08, 0x20, 0x30]);
    expect(chip.i2c()?.frequency).toBe(400_000);
  });

  it("a write to TWDR before the START is done is refused (TWWC), as Wire relies on", () => {
    const asm = new AvrAssembler();
    asm.ldi(16, 72).sts(TWBR, 16);
    asm.ldi(16, 0xa4).sts(TWCR, 16);
    asm.ldi(18, 0).label("again").inc(18).ldi(16, 0x78).sts(TWDR, 16);
    asm.lds(17, TWCR).sbrc(17, 3).rjmp("again"); // while (TWCR & _BV(TWWC))
    step(asm, 0, 0x84);
    asm.sts(0x101, 18);
    report(asm, 1);
    const { bus, log } = recorder();
    const chip = chipWith(asm, bus);
    chip.runTo(100_000);
    expect(log.map((e) => e.what)).toEqual(["start", "3cw"]);
    const [status, tries] = chip.takeSerial().bytes.map((b) => b.byte);
    expect(status).toBe(0x18);
    expect(tries).toBeGreaterThan(5);
  });

  it("waits for its START while a line is held LOW, then goes on", () => {
    let free = false;
    const asm = new AvrAssembler();
    step(asm, 0, 0xa4);
    asm.label("end").rjmp("end");
    const { bus, log } = recorder({ free: () => free });
    const chip = chipWith(asm, bus);
    chip.runTo(16_000);
    expect(log).toEqual([]);
    expect(chip.i2c()?.stuck).toBe(true);
    free = true;
    chip.runTo(32_000);
    expect(log.map((e) => e.what)).toEqual(["start"]);
    expect(chip.i2c()?.stuck).toBe(false);
  });

  it("interrupts at each step (not after STOP) and keeps its flag until the program clears it", () => {
    const asm = new AvrAssembler();
    for (let v = 0; v < 26; v++) asm.jmp(v === 24 ? "twi" : "reset");
    // First interrupt: SLA+W; second: STOP; then none.
    asm.label("twi").inc(20).cpi(20, 1).brne("stop");
    asm.ldi(16, 0x78).sts(TWDR, 16).ldi(16, 0x85).sts(TWCR, 16).reti();
    asm.label("stop").ldi(16, 0x95).sts(TWCR, 16).reti();
    asm.label("reset").ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16).clr(20);
    asm.ldi(16, 0xa5).sts(TWCR, 16).sei();
    asm.ldi(24, 0).ldi(25, 0x20).label("wait").sbiw(24, 1).brne("wait");
    asm.sts(0x100, 20).sts(0x101, 20);
    report(asm, 1);
    const { bus, log } = recorder();
    const chip = chipWith(asm, bus);
    chip.runTo(100_000);
    expect(log.map((e) => e.what)).toEqual(["start", "3cw", "stop"]);
    expect(chip.takeSerial().bytes[0]?.byte).toBe(2);
  });
});

// ─── In a circuit ────────────────────────────────────────────────────────────────────────────────

type Part = Parameters<typeof circuit>[0][number];
type Join = Parameters<typeof circuit>[1][number];
const BOARD: Part = ["A1", "board.arduino-uno", { program: "oled" }];
const WIRED: Join[] = [
  ["A1.V5", "DS1.vcc"],
  ["A1.GND", "DS1.gnd"],
  ["A1.A4", "DS1.sda"],
  ["A1.A5", "DS1.scl"],
];

function start(joins: Join[] = WIRED, props = {}, more: Part[] = [], hex?: string) {
  const board: Part = hex ? ["A1", "board.arduino-uno", { program: "file" }] : BOARD;
  const input = circuit([board, ["DS1", "display.oled-ssd1306", props], ...more], joins);
  const started = createCircuitTransient(input, componentFor, accuracyFor(input));
  if (!started.ok) throw new Error(started.issues[0]?.message);
  const boards = startBoards(input, new Map(hex ? [["a1", hex]] : []));
  if (!boards.ok) throw new Error(boards.message);
  const cosim = createCosim(started.run, boards.boards, boards.devices);
  const to = (time: number) => {
    const moved = cosim.advanceTo(time);
    if (!moved.ok) throw new Error(moved.message);
    const parts: readonly DcPart[] = cosim.withChipReadouts(started.run.sample().parts);
    const part = (id: string) => parts.find((p) => p.designator === id)!;
    const value = (id: string, key: string) => part(id).readouts.find((r) => r.key === key)?.value;
    return { screen: part("DS1").screen!, value };
  };
  return { run: started.run, cosim, to };
}

/** The text at (`x`, `y`), read back from the pixels with the program's own letters. */
function readText(screen: DeviceScreen, x: number, y: number, length: number): string {
  let text = "";
  for (let i = 0; i < length; i++) {
    const columns = [0, 1, 2, 3, 4].map((c) => {
      let bits = 0;
      for (let row = 0; row < 8; row++) {
        if (screenPixel(screen, x + 6 * i + c, y + row)) bits |= 1 << row;
      }
      return bits;
    });
    text +=
      Object.entries(OLED_LETTERS).find(([, l]) => l.every((v, c) => v === columns[c]))?.[0] ?? "?";
  }
  return text;
}

describe("the OLED program's letters", () => {
  it("cover every ASCII character, each one different, in the sketch too", () => {
    const letters = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    expect(Object.keys(OLED_LETTERS).sort()).toEqual([...letters].sort());
    expect(new Set(letters.map((l) => OLED_LETTERS[l]!.join())).size).toBe(95);
    const table = /FONT\[\]\[5\] = \{([^;]*)\};/.exec(OLED_SKETCH)![1]!;
    const bytes = (table.match(/0x../g) ?? []).map(Number);
    expect(bytes).toEqual(letters.flatMap((l) => [...OLED_LETTERS[l]!]));
  });
});

describe("an OLED on the Uno's I2C pins", { timeout: 20_000 }, () => {
  it("shows the greeting and counts the seconds", () => {
    const { to, cosim } = start();
    const first = to(0.2);
    expect(readText(first.screen, 10, 8, OLED_GREETING.length)).toBe(OLED_GREETING);
    expect(readText(first.screen, 10, 32, OLED_COUNTER.length + 2)).toBe(`${OLED_COUNTER}0 `);
    expect(first.value("A1", "i2c_frequency")).toBe(400_000);
    const later = to(1.2);
    expect(readText(later.screen, 10, 32, OLED_COUNTER.length + 2)).toBe(`${OLED_COUNTER}1 `);
    expect(cosim.warnings()).toEqual([]);
  });

  it("draws its supply current from the board: more with more pixels lit", () => {
    const { to } = start();
    const { value } = to(0.3);
    const lit = value("DS1", "pixels")!;
    expect(lit).toBeGreaterThan(200);
    // 1 mA and up to 19 mA more by lit pixels and contrast (0xCF), pull-ups at rest: no current.
    const expected = 1e-3 + 19e-3 * (lit / 8192) * (0xd0 / 256);
    expect(value("DS1", "current")).toBeCloseTo(expected, 4);
  });

  it("stays dark and says why: wrong address, swapped lines, no power, no wires", () => {
    const cases: [Join[], object, RegExp][] = [
      [WIRED, { address: "0x3D" }, /calls 0x3C .* DS1 is at 0x3D/],
      [
        [WIRED[0]!, WIRED[1]!, ["A1.A5", "DS1.sda"], ["A1.A4", "DS1.scl"]],
        {},
        /SDA and SCL of DS1 are swapped/,
      ],
      [[WIRED[0]!, WIRED[1]!], {}, /wire the device's SDA to A4 and SCL to A5/],
      [[WIRED[1]!, WIRED[2]!, WIRED[3]!], {}, /wire VCC and GND of DS1/],
    ];
    for (const [joins, props, message] of cases) {
      const { to, cosim } = start(joins, props);
      expect(to(0.2).screen.level, String(message)).toBe(0);
      const said = cosim.warnings().map((w) => w.message);
      expect(said, String(message)).toHaveLength(1);
      expect(said[0]).toMatch(message);
    }
  });

  it("a line shorted to GND: the sketch waits, and the Console says so", () => {
    const { to, cosim } = start([...WIRED, ["A1.A4", "A1.GND"]]);
    expect(to(0.1).screen.level).toBe(0);
    expect(cosim.warnings().map((w) => w.message)).toEqual([
      expect.stringMatching(/I2C lines are not HIGH/),
    ]);
  });

  it("loses its picture with its supply, and the running sketch does not bring it back", () => {
    const { to, run } = start([["A1.V5", "SW1.1"], ["SW1.2", "DS1.vcc"], ...WIRED.slice(1)], {}, [
      ["SW1", "switch.spst", { closed: true }],
    ]);
    expect(to(0.2).screen.level).toBeGreaterThan(0);
    run.setProps([{ part: "sw1", key: "closed", value: false }]);
    expect(to(0.4).screen.level).toBe(0);
    run.setProps([{ part: "sw1", key: "closed", value: true }]);
    expect(to(0.7).screen.level).toBe(0); // no set-up commands since: off, as after power-up
  });

  it("an I2C scanner (one try per address) finds it without a warning", () => {
    const asm = new AvrAssembler();
    asm.ldi(16, 0x08).out(0x3e, 16).ldi(16, 0xff).out(0x3d, 16);
    asm.sbi(0x08, 4).sbi(0x08, 5).ldi(16, 0x08).sts(0xc1, 16);
    asm.label("scan").ldi(20, 1);
    asm.label("next").ldi(16, 0xa4).sts(TWCR, 16).call("done");
    asm.mov(16, 20).add(16, 16).sts(TWDR, 16).ldi(16, 0x84).sts(TWCR, 16).call("done");
    asm.lds(16, TWSR).cpi(16, 0x18).brne("none").sts(0xc6, 20);
    asm.label("none").ldi(16, 0x94).sts(TWCR, 16);
    asm.label("stop").lds(17, TWCR).sbrc(17, 4).rjmp("stop");
    asm.inc(20).cpi(20, 127).brne("next").rjmp("scan");
    asm.label("done").lds(17, TWCR).sbrs(17, 7).rjmp("done").ret();
    const { to, cosim } = start(WIRED, {}, [], toIntelHex(asm.bytes()));
    to(0.05);
    const found = cosim.takeSerial().flatMap((c) => c.bytes);
    expect(found.length).toBeGreaterThan(1);
    expect(new Set(found)).toEqual(new Set([0x3c]));
    expect(cosim.warnings()).toEqual([]);
  });
});
