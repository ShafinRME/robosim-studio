import { describe, expect, it } from "vitest";
import { AvrAssembler } from "./avr-asm";
import { MAX_SERIAL_INPUT, createAvrChip, type AvrChip } from "./avr-chip";
import { boardById } from "./boards";
import { serialEchoProgram as echoProgram } from "./programs";

/** The serial port (USART0, ADR 033) on the emulated ATmega328P. */

const UNO = boardById("arduino-uno")!;
const HZ = UNO.mcu.clockHz;
/** A program that never touches the serial port. */
function idleProgram(): Uint8Array {
  return new AvrAssembler().label("x").rjmp("x").bytes();
}

const ms = (chip: AvrChip, t: number) => chip.runTo(chip.cycles + Math.round(t * 1e-3 * HZ));
const text = (bytes: readonly { byte: number }[]) =>
  String.fromCharCode(...bytes.map((b) => b.byte));
/** One character on the line: start bit, 8 data bits, stop bit. */
const CHAR_CYCLES = (10 * HZ) / (HZ / (8 * (207 + 1)));

describe("serial port (USART0)", () => {
  it("is off until the program sets it up: no baud, nothing taken, D0 and D1 as programmed", () => {
    const chip = createAvrChip(UNO, idleProgram());
    ms(chip, 1);
    expect(chip.serial()).toEqual({ baud: null, transmitting: false, receiving: false });
    expect(chip.writeSerial([65])).toBe(0);
    expect(chip.takeSerial()).toEqual({ bytes: [], dropped: 0 });
    expect(chip.modes().get("D1")).toBe("input");
  });

  it("sends what the program writes, one character time apart, at the baud rate it set", () => {
    const chip = createAvrChip(UNO, echoProgram());
    ms(chip, 5);
    const state = chip.serial();
    expect(state.transmitting && state.receiving).toBe(true);
    expect(state.baud).toBe(9615); // 16 MHz / (8 × 208) = 9615.4: what "9600" really is
    const { bytes, dropped } = chip.takeSerial();
    expect(text(bytes)).toBe("Hi\n");
    expect(dropped).toBe(0);
    // The second and third byte wait for the line: about 1.04 ms (16 640 cycles) apart.
    expect(bytes[1]!.cycle - bytes[0]!.cycle).toBeGreaterThan(CHAR_CYCLES * 0.95);
    expect(bytes[2]!.cycle - bytes[1]!.cycle).toBeLessThan(CHAR_CYCLES * 1.1);
    expect(chip.takeSerial().bytes).toEqual([]); // taken once
  });

  it("owns its pins: TX (D1) drives HIGH, RX (D0) is an input", () => {
    const chip = createAvrChip(UNO, echoProgram());
    ms(chip, 1);
    expect(chip.modes().get("D1")).toBe("output-high");
    expect(chip.modes().get("D0")).toBe("input");
  });

  it("feeds typed bytes at the baud rate; the program reads and answers each", () => {
    const chip = createAvrChip(UNO, echoProgram());
    ms(chip, 5);
    chip.takeSerial();
    expect(chip.writeSerial([..."abc"].map((c) => c.charCodeAt(0)))).toBe(3);
    ms(chip, 1.5); // one character time: only the first has arrived
    expect(text(chip.takeSerial().bytes)).toBe("b");
    ms(chip, 4);
    const rest = chip.takeSerial().bytes;
    expect(text(rest)).toBe("cd");
    expect(rest[1]!.cycle - rest[0]!.cycle).toBeGreaterThan(CHAR_CYCLES * 0.95);
  });

  it("takes at most the input limit; a reset drops what was still on the way", () => {
    const chip = createAvrChip(UNO, echoProgram());
    ms(chip, 5);
    chip.takeSerial();
    expect(chip.writeSerial(new Array(MAX_SERIAL_INPUT + 10).fill(65))).toBe(MAX_SERIAL_INPUT);
    // The first byte is already on the line, which frees one place.
    expect(chip.writeSerial([65, 65])).toBe(1);
    expect(chip.writeSerial([65])).toBe(0);
    ms(chip, 3);
    chip.reset();
    chip.takeSerial();
    ms(chip, 5); // the program starts again: "Hi\n", and none of the old "A"s
    expect(text(chip.takeSerial().bytes)).toBe("Hi\n");
    ms(chip, 5);
    expect(chip.takeSerial().bytes).toEqual([]);
  });
});
