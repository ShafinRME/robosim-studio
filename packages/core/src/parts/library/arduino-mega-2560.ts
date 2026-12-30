/**
 * Arduino Mega 2560 R3 (ADR 039 §2): 54 digital and 16 analog pins, 256 KB of flash. The pins a
 * first sketch uses are where the Uno has them; the rest stand above and
 * below.
 */
import { mcuBoardPart, edge } from "../mcu-board";

const ids = (letter: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${letter}${from + i}`);

export default mcuBoardPart({
  type: "board.arduino-mega-2560",
  board: "arduino-mega-2560",
  name: "Arduino Mega 2560",
  description:
    "A large microcontroller board (ATmega2560, 5 V): 54 digital pins, 16 analog inputs and 8 times the Uno's program memory.",
  keywords: ["arduino", "mega", "2560", "atmega2560", "microcontroller", "mcu", "board", "avr"],
  title: ["ARDUINO", "MEGA 2560"],
  bodyX: 1700,
  left: [
    { id: "RESET", at: -700, text: "RESET" },
    { id: "IOREF", at: -600, text: "IOREF" },
    { id: "AREF", at: -500, text: "AREF" },
    { id: "V3V3", at: -400, text: "3V3" },
    { id: "V5", at: -300, text: "5V" },
    { id: "VIN", at: -200, text: "VIN" },
    ...edge(ids("A", 0, 7), -100),
    { id: "GND", at: 700, text: "GND" },
  ],
  right: edge(ids("D", 0, 13), -700),
  top: [...edge(ids("A", 8, 15), -1600), ...edge(ids("D", 14, 21), -600)],
  bottom: edge(ids("D", 22, 53), -1600),
  designatorX: 900,
  programs: ["sketch", "blink", "button", "serial", "file", "none"],
});
