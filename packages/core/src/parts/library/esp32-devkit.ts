/**
 * ESP32 development board with an ESP32-WROOM-32 module (ADR 045): 3.3 V, 38 pins in the order of
 * Espressif's ESP32-DevKitC, and a blue LED on GPIO 2 as on the common boards of this shape. The pins to the
 * flash memory (GPIO 6 to 11) stand below, apart from the others: a sketch must leave them alone.
 */
import { edge, mcuBoardPart } from "../mcu-board";

const IO = (...numbers: number[]) => numbers.map((n) => `IO${n}`);

/** Where the on-board LED sits in the symbol (mils from its middle). */
export const ESP32_LED = { x: -230, y: -480 } as const;

const NOTES: Readonly<Record<string, string>> = {
  IO1: "TX, Serial",
  IO3: "RX, Serial",
  IO2: "LED on the board",
  IO0: "BOOT",
  IO12: "LOW at the start",
};

export default mcuBoardPart({
  type: "board.esp32-devkit",
  board: "esp32-devkit",
  name: "ESP32 DevKit",
  description:
    "A 3.3 V microcontroller board (ESP32-WROOM-32) with Wi-Fi and Bluetooth. It runs Arduino sketches.",
  keywords: [
    "esp32",
    "esp",
    "espressif",
    "wroom",
    "devkit",
    "devkitc",
    "nodemcu",
    "wifi",
    "wi-fi",
    "bluetooth",
    "iot",
    "arduino",
    "sketch",
    "microcontroller",
    "mcu",
    "board",
  ],
  title: ["ESP32", "DEVKIT"],
  designatorPrefix: "A",
  bodyX: 700,
  designatorX: 150,
  top: [
    { id: "V5", at: -300, text: "5V" },
    { id: "V3V3", at: 0, text: "3V3" },
    { id: "EN", at: 300, text: "EN" },
  ],
  left: edge(IO(36, 39, 34, 35, 32, 33, 25, 26, 27, 14, 12, 13), -500),
  right: edge(IO(23, 22, 1, 3, 21, 19, 18, 5, 17, 16, 4, 0, 2, 15), -700),
  bottom: [
    ...[6, 7, 8].map((n, i) => ({ id: `IO${n}`, at: -600 + 200 * i, text: `IO${n}` })),
    { id: "GND", at: 0, text: "GND" },
    ...[9, 10, 11].map((n, i) => ({ id: `IO${n}`, at: 200 + 200 * i, text: `IO${n}` })),
  ],
  led: { pin: "IO2", ...ESP32_LED },
  power: [
    { id: "GND", name: "GND (0 V)", type: "power-out", ohms: 0, volts: 0 },
    { id: "V5", name: "5V (from USB)", type: "power-out", ohms: 0.1, volts: 5 },
    { id: "V3V3", name: "3.3V (OUT)", type: "power-out", ohms: 0.1, volts: 3.3 },
    { id: "EN", name: "EN (reset)", type: "input", ohms: 10e3, volts: 3.3 },
  ],
  ioName: (id) => {
    const n = Number(id.slice(2));
    const note =
      n >= 34 ? "input only" : n >= 6 && n <= 11 ? "flash memory: do not use" : NOTES[id];
    return `GPIO ${n}${note ? ` (${note})` : ""}`;
  },
  programs: ["sketch", "esp-blink", "esp-button", "esp-fade", "esp-sweep", "none"],
  defaultProgram: "esp-blink",
});
