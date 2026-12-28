/** Arduino Uno R3 (ADR 029). Pins follow its headers: power and analog left, digital right. */
import type { PinMode } from "../../mcu/electrical";
import { ALL_PROGRAMS, avrBoardPart, edge } from "../avr-board";
import { encodePins, pinModeOf } from "../pin-drive";

const DIGITAL = Array.from({ length: 14 }, (_, i) => `D${i}`);
const ANALOG = Array.from({ length: 6 }, (_, i) => `A${i}`);

/** The board's I/O pins in `drive` order (two bits each, D0 lowest). */
export const UNO_IO_PINS: readonly string[] = [...DIGITAL, ...ANALOG];

/** The `drive` value for a set of pin modes (pins not named are inputs). */
export const encodeDrive = (modes: ReadonlyMap<string, PinMode>): number =>
  encodePins(UNO_IO_PINS, modes)[0] ?? 0;

/** The mode of I/O pin `index` in a `drive` value. */
export const driveMode = (drive: number, index: number): PinMode => pinModeOf([drive], index);

export default avrBoardPart({
  type: "board.arduino-uno",
  board: "arduino-uno",
  name: "Arduino Uno R3",
  description:
    "A microcontroller board (ATmega328P, 5 V). It runs a program; its pins switch LEDs, read buttons and more.",
  keywords: ["arduino", "uno", "atmega328p", "microcontroller", "mcu", "board", "avr"],
  title: ["ARDUINO", "UNO R3"],
  bodyX: 500,
  left: [
    { id: "RESET", at: -700, text: "RESET" },
    { id: "IOREF", at: -600, text: "IOREF" },
    { id: "AREF", at: -500, text: "AREF" },
    { id: "V3V3", at: -400, text: "3V3" },
    { id: "V5", at: -300, text: "5V" },
    { id: "VIN", at: -200, text: "VIN" },
    ...edge(ANALOG, 0),
    { id: "GND", at: 700, text: "GND" },
  ],
  right: edge(DIGITAL, -700),
  programs: ALL_PROGRAMS,
});
