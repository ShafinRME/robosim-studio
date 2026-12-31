import { RP2040 } from "rp2040js";
import { describe, expect, it } from "vitest";
import { installBootRom } from "./bootrom";

/** Calls a floating-point routine the way firmware does: through the tables of the datasheet (§2.8.3). */
function rom() {
  const mcu = new RP2040();
  installBootRom(mcu);
  const { core } = mcu;
  const find = (letters: string): number => {
    let at = mcu.readUint16(0x16);
    for (; mcu.readUint16(at) !== 0; at += 4) {
      const code = mcu.readUint16(at);
      if (String.fromCharCode(code & 0xff, code >> 8) === letters) return mcu.readUint16(at + 2);
    }
    throw new Error(`no ${letters}`);
  };
  return (table: "SF" | "SD", offset: number, ...registers: number[]): Uint32Array => {
    core.registers.set(registers);
    core.LR = 0x20000001;
    core.PC = mcu.readUint32(find(table) + offset) & ~1;
    core.executeInstruction();
    core.executeInstruction();
    expect(core.PC).toBe(0x20000000);
    return core.registers.slice(0, 4);
  };
}

const bits = new DataView(new ArrayBuffer(8));
const words = (x: number): [number, number] => {
  bits.setFloat64(0, x);
  return [bits.getUint32(4), bits.getUint32(0)];
};
const number = (low = 0, high = 0) => {
  bits.setUint32(0, high);
  bits.setUint32(4, low);
  return bits.getFloat64(0);
};
const floatWord = (x: number) => {
  bits.setFloat32(0, x);
  return bits.getUint32(0);
};

describe("the boot ROM's double precision (a C++ sketch's sin, division, Serial.println(3.14))", () => {
  const call = rom();
  const two = (offset: number, a: number, b: number) =>
    number(...call("SD", offset, ...words(a), ...words(b)));
  const one = (offset: number, x: number) => number(...call("SD", offset, ...words(x)));

  it("adds, subtracts, multiplies, divides and takes roots exactly", () => {
    expect(two(0x00, 0.1, 0.2)).toBe(0.1 + 0.2);
    expect(two(0x04, 1, 1e-12)).toBe(1 - 1e-12);
    expect(two(0x08, -3.3, 1023)).toBe(-3.3 * 1023);
    expect(two(0x0c, 1, 3)).toBe(1 / 3);
    expect(one(0x18, 2)).toBe(Math.SQRT2);
  });

  it("knows sine, cosine, tangent, exponent, logarithm and arc tangent", () => {
    expect(one(0x40, 0.5)).toBe(Math.sin(0.5));
    expect(one(0x3c, 0.5)).toBe(Math.cos(0.5));
    expect(one(0x44, 0.5)).toBe(Math.tan(0.5));
    expect(one(0x4c, 1)).toBe(Math.E);
    expect(one(0x50, 10)).toBe(Math.LN10);
    expect(two(0x58, 1, -1)).toBe(Math.atan2(1, -1));
    const [sinLow, sinHigh, cosLow, cosHigh] = call("SD", 0x48, ...words(0.5));
    expect(number(sinLow, sinHigh)).toBe(Math.sin(0.5));
    expect(number(cosLow, cosHigh)).toBe(Math.cos(0.5));
  });

  it("changes to and from whole and fixed-point numbers", () => {
    expect(call("SD", 0x1c, ...words(-2.5))[0]! | 0).toBe(-3); // downwards, as the datasheet says
    expect(call("SD", 0x24, ...words(-1))[0]).toBe(0);
    expect(call("SD", 0x24, ...words(1e12))[0]).toBe(0xffffffff);
    expect(call("SD", 0x20, ...words(1.5), 8)[0]).toBe(384);
    expect(number(...call("SD", 0x2c, -7))).toBe(-7);
    expect(number(...call("SD", 0x34, 0xffffffff))).toBe(0xffffffff);
    expect(number(...call("SD", 0x30, -384, 8))).toBe(-1.5);
    expect(number(...call("SD", 0x5c, 0, -1))).toBe(-(2 ** 32));
    expect(number(...call("SD", 0x68, 0, 1, 8))).toBe(2 ** 24);
    expect([...call("SD", 0x6c, ...words(-1)).slice(0, 2)]).toEqual([0xffffffff, 0xffffffff]);
    expect([...call("SD", 0x74, ...words(2 ** 33 + 5)).slice(0, 2)]).toEqual([5, 2]);
  });

  it("gives the cosine with a float's sine, as sincosf expects it", () => {
    const [sine, cosine] = call("SF", 0x40, floatWord(0.5));
    expect([sine, cosine]).toEqual([floatWord(Math.sin(0.5)), floatWord(Math.cos(0.5))]);
  });

  it("goes between the two precisions, and the float table still does its own", () => {
    expect(call("SD", 0x7c, ...words(0.1))[0]).toBe(floatWord(0.1));
    expect(number(...call("SF", 0x7c, floatWord(0.1)))).toBe(Math.fround(0.1));
    expect(call("SF", 0x00, floatWord(1.5), floatWord(2.25))[0]).toBe(floatWord(3.75));
    expect(call("SF", 0x20, floatWord(1.5), 8)[0]).toBe(384);
  });
});
