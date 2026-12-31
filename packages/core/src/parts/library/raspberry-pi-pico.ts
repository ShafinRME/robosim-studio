/**
 * Raspberry Pi Pico (ADR 041, 042): the RP2040 at 3.3 V, running MicroPython or an Arduino sketch. Its pins go round the symbol
 * as they do round the board, power along the top; the breadboard shows the board itself. The LED
 * on the board (GP25, `Pin("LED")`) is drawn in the corner and lights with the program.
 */
import { edge, mcuBoardPart } from "../mcu-board";

const GP = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => `GP${from + Math.sign(to - from) * i}`);

/** Where the on-board LED sits in the symbol (mils from its middle). */
export const PICO_LED = { x: -230, y: -480 } as const;

export default mcuBoardPart({
  type: "board.raspberry-pi-pico",
  board: "raspberry-pi-pico",
  name: "Raspberry Pi Pico",
  description:
    "A small microcontroller board (RP2040, 3.3 V) that runs Python or Arduino sketches. It plugs into the breadboard.",
  keywords: [
    "raspberry",
    "pi",
    "pico",
    "rp2040",
    "micropython",
    "python",
    "arduino",
    "sketch",
    "microcontroller",
    "mcu",
    "board",
    "arm",
  ],
  title: ["RASPBERRY PI", "PICO"],
  designatorPrefix: "A",
  bodyX: 600,
  designatorX: 0,
  top: [
    { id: "VBUS", at: -500, text: "VBUS" },
    { id: "VSYS", at: -300, text: "VSYS" },
    { id: "EN3V3", at: -100, text: "3V3_EN" },
    { id: "V3V3", at: 100, text: "3V3" },
    { id: "AREF", at: 300, text: "VREF" },
    { id: "RUN", at: 500, text: "RUN" },
  ],
  left: edge(GP(0, 12), -500),
  right: edge([...GP(28, 26), ...GP(22, 13)], -500),
  bottom: [{ id: "GND", at: 0, text: "GND" }],
  led: { pin: "GP25", ...PICO_LED },
  power: [
    { id: "GND", name: "GND (0 V)", type: "power-out", ohms: 0, volts: 0 },
    { id: "VBUS", name: "VBUS (5 V from USB)", type: "power-out", ohms: 0.1, volts: 5 },
    // Behind the board's Schottky diode, which takes about 0.3 V.
    {
      id: "VSYS",
      name: "VSYS (1.8–5.5 V in, 4.7 V on USB)",
      type: "power-out",
      ohms: 1,
      volts: 4.7,
    },
    { id: "EN3V3", name: "3V3_EN (regulator on)", type: "input", ohms: 100e3, volts: 4.7 },
    { id: "V3V3", name: "3.3V (OUT)", type: "power-out", ohms: 0.05, volts: 3.3 },
    // The 200 Ω of the board's reference filter.
    { id: "AREF", name: "ADC_VREF (analog reference)", type: "power-out", ohms: 200, volts: 3.3 },
    { id: "RUN", name: "RUN (reset)", type: "input", ohms: 50e3, volts: 3.3 },
  ],
  ioName: (id) =>
    ["GP26", "GP27", "GP28"].includes(id) ? `${id} (ADC${Number(id.slice(2)) - 26})` : id,
  programs: ["python", "sketch", "py-blink", "py-button", "none"],
  defaultProgram: "py-blink",
  programLabels: { none: "No program: only the >>> prompt" },
});
