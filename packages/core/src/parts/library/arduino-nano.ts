/**
 * Arduino Nano (ADR 039 §2): the Uno's chip on a small board that plugs into a breadboard, with two
 * more analog inputs, A6 and A7, which only `analogRead` can use.
 */
import { ALL_PROGRAMS, mcuBoardPart, edge } from "../mcu-board";

export default mcuBoardPart({
  type: "board.arduino-nano",
  board: "arduino-nano",
  name: "Arduino Nano",
  description:
    "The Uno's chip (ATmega328P, 5 V) on a small board that plugs into the breadboard, with two more analog pins, A6 and A7.",
  keywords: ["arduino", "nano", "atmega328p", "microcontroller", "mcu", "board", "avr", "small"],
  title: ["ARDUINO", "NANO"],
  bodyX: 400,
  left: [
    { id: "RESET", at: -700, text: "RESET" },
    { id: "AREF", at: -600, text: "AREF" },
    { id: "V3V3", at: -500, text: "3V3" },
    { id: "V5", at: -400, text: "5V" },
    { id: "VIN", at: -300, text: "VIN" },
    ...edge(
      Array.from({ length: 8 }, (_, i) => `A${i}`),
      -200,
    ),
    { id: "GND", at: 700, text: "GND" },
  ],
  right: edge(
    Array.from({ length: 14 }, (_, i) => `D${i}`),
    -700,
  ),
  programs: ALL_PROGRAMS,
});
