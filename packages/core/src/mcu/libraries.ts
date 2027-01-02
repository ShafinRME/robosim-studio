/**
 * The Arduino libraries a sketch can use (ADR 038): those installed on the compile service and the
 * two that come with the board's core. Plain data for the Code panel's Libraries window; the
 * libraries themselves are on the server only. `apps/compile/docker/libraries.txt` is what gets
 * installed; a test keeps this list the same.
 */

export type ArduinoLibrary = {
  /** Its name in Arduino's library index. */
  readonly name: string;
  /** Installed version; null: part of the board's core. */
  readonly version: string | null;
  readonly licence: string;
  /** What a sketch includes to use it, in order. */
  readonly headers: readonly string[];
  /** What it is for, one sentence. */
  readonly doc: string;
  /** What a sketch with it does in the studio today, one sentence. */
  readonly studio: string;
  /** Whether the studio has something for it to work with (a part, the Serial Monitor). */
  readonly ready: boolean;
  /** Works over I2C or SPI, which reach no part of the studio on a Pico yet (ADR 041 §9). */
  readonly bus?: true;
  /** Its example compiles for the virtual ESP32 (ADR 045). */
  readonly esp32?: true;
  /** A library of one board only: no other can use it. */
  readonly only?: "esp32";
  /** What an ESP32 uses in its place. */
  readonly instead?: string;
  /** Example to open (`exampleById`, `libraryExampleById`). */
  readonly example: string;
  /** Installed with it because it needs them; a sketch does not include them itself. */
  readonly brings?: readonly { readonly name: string; readonly version: string }[];
};

const NOT_YET = "is not a part yet: the sketch compiles and runs, but nothing answers it";

export const NO_BUS_ON_PICO =
  "On a Pico it compiles, but the studio's I2C and SPI parts do not answer it yet.";

export const NOT_ON_ESP32 = "Not available on the virtual ESP32 yet.";

/** Why a board cannot use a library, one sentence; null when it can. */
export function libraryProblem(library: ArduinoLibrary, esp32: boolean): string | null {
  if (library.only === "esp32") return esp32 ? null : "For an ESP32 only.";
  if (!esp32 || library.esp32) return null;
  return library.instead
    ? `An ESP32 uses ${library.instead} in its place, with the same functions.`
    : NOT_ON_ESP32;
}

export const ARDUINO_LIBRARIES: readonly ArduinoLibrary[] = [
  {
    name: "Servo",
    version: "1.3.0",
    licence: "LGPL-2.1",
    headers: ["Servo.h"],
    doc: "Turns hobby servos to an angle from 0° to 180°.",
    studio: "Turns the part Servo motor.",
    ready: true,
    instead: "ESP32Servo",
    example: "arduino-servo",
  },
  {
    name: "ESP32Servo",
    version: null,
    licence: "MIT",
    headers: ["ESP32Servo.h"],
    doc: "Turns hobby servos with an ESP32, with the functions of Servo. Ours, written for the virtual ESP32.",
    studio: "Turns the part Servo motor.",
    ready: true,
    esp32: true,
    only: "esp32",
    example: "esp32-servo",
  },
  {
    name: "LiquidCrystal_I2C",
    version: "2.0.0",
    licence: "MIT",
    headers: ["Wire.h", "LiquidCrystal_I2C.h"],
    doc: "Writes on a text display that has an I2C board on its back (two signal wires).",
    studio: "Writes on the part LCD 16×2 (I2C).",
    ready: true,
    bus: true,
    example: "arduino-lcd",
  },
  {
    name: "Adafruit SSD1306",
    version: "2.5.18",
    licence: "BSD",
    headers: ["Wire.h", "Adafruit_GFX.h", "Adafruit_SSD1306.h"],
    doc: "Drives small SSD1306 OLED displays over I2C or SPI.",
    studio: "Draws on the parts OLED display, I2C and SPI.",
    ready: true,
    bus: true,
    example: "arduino-oled-spi",
    brings: [{ name: "Adafruit BusIO", version: "1.17.4" }],
  },
  {
    name: "Adafruit GFX Library",
    version: "2.0.1",
    licence: "BSD",
    headers: ["Adafruit_GFX.h"],
    doc: "Text, lines, circles and pictures for Adafruit's display libraries.",
    studio: "Used together with Adafruit SSD1306.",
    ready: true,
    bus: true,
    example: "arduino-oled-spi",
  },
  {
    name: "Wire",
    version: null,
    licence: "LGPL-2.1",
    headers: ["Wire.h"],
    doc: "Talks to I2C devices over two wires: SDA on A4 and SCL on A5 (Mega: 20 and 21; Pico: GP4 and GP5).",
    studio: "Talks to the I2C displays; the example lists who is on the bus.",
    ready: true,
    bus: true,
    example: "library-i2c-scanner",
  },
  {
    name: "SPI",
    version: null,
    licence: "LGPL-2.1",
    headers: ["SPI.h"],
    doc: "Talks to SPI devices: MOSI on D11, MISO on D12, SCK on D13 (Mega: 51, 50, 52; Pico: GP19, GP16, GP18).",
    studio: "Talks to the part OLED display (SPI).",
    ready: true,
    bus: true,
    example: "arduino-oled-spi",
  },
  {
    name: "Bounce2",
    version: "2.71.0",
    licence: "MIT",
    headers: ["Bounce2.h"],
    doc: "Reads push buttons without counting the contact's bounces.",
    studio: "Reads the part Push button.",
    ready: true,
    esp32: true,
    example: "library-bounce2",
  },
  {
    name: "Stepper",
    version: "1.1.3",
    licence: "LGPL-2.1",
    headers: ["Stepper.h"],
    doc: "Turns a stepper motor step by step on two or four pins.",
    studio: "Stepper motors are not a part yet: four LEDs show the steps.",
    ready: true,
    esp32: true,
    example: "library-stepper",
  },
  {
    name: "RTClib",
    version: "2.1.4",
    licence: "MIT",
    headers: ["Wire.h", "RTClib.h"],
    doc: "Date and time from a clock chip (DS1307, DS3231, PCF8523) or from millis().",
    studio: "Clock chips are not a part yet: the clock made from millis() works.",
    ready: true,
    example: "library-rtclib",
  },
  {
    name: "DHT sensor library",
    version: "1.4.7",
    licence: "MIT",
    headers: ["DHT.h"],
    doc: "Reads the DHT11 and DHT22 temperature and humidity sensors.",
    studio: `The sensor ${NOT_YET}.`,
    ready: false,
    example: "library-dht",
    brings: [{ name: "Adafruit Unified Sensor", version: "1.2.0" }],
  },
  {
    name: "DallasTemperature",
    version: "4.1.0",
    licence: "MIT",
    headers: ["OneWire.h", "DallasTemperature.h"],
    doc: "Reads DS18B20 temperature sensors, many on one wire.",
    studio: `The sensor ${NOT_YET}.`,
    ready: false,
    example: "library-dallas",
  },
  {
    name: "OneWire",
    version: "2.3.8",
    licence: "MIT",
    headers: ["OneWire.h"],
    doc: "Talks to 1-Wire devices, such as the DS18B20.",
    studio: `A 1-Wire device ${NOT_YET}.`,
    ready: false,
    example: "library-dallas",
  },
  {
    name: "LedControl",
    version: "1.0.6",
    licence: "MIT",
    headers: ["LedControl.h"],
    doc: "Drives 8×8 LED matrices and digit displays with a MAX7219.",
    studio: `The MAX7219 ${NOT_YET}.`,
    ready: false,
    example: "library-ledcontrol",
  },
  {
    name: "LiquidCrystal",
    version: "1.0.7",
    licence: "LGPL-2.1",
    headers: ["LiquidCrystal.h"],
    doc: "Writes on a text display wired straight to the board (six signal wires).",
    studio: `The display without an I2C board ${NOT_YET}.`,
    ready: false,
    esp32: true,
    example: "library-liquidcrystal",
  },
];

/** One way to match each character, so a hostile line costs no more than its length. */
const INCLUDE = /^\s*#\s*include\s*[<"]([^<>"]+)[>"]/;

/** Each line of `text`, and whether it starts inside a block comment. */
function commentLines(lines: readonly string[]): boolean[] {
  let inside = false;
  return lines.map((line) => {
    const started = inside;
    let at = 0;
    for (;;) {
      if (inside) {
        const end = line.indexOf("*/", at);
        if (end < 0) break;
        inside = false;
        at = end + 2;
      } else {
        const block = line.indexOf("/*", at);
        const rest = line.indexOf("//", at);
        if (block < 0 || (rest >= 0 && rest < block)) break;
        inside = true;
        at = block + 2;
      }
    }
    return started;
  });
}

/** The header files a sketch includes (not those in comments). */
export function includedHeaders(text: string): ReadonlySet<string> {
  const lines = text.split(/\r?\n/);
  const comment = commentLines(lines);
  return new Set(
    lines.flatMap((line, i) => {
      const header = comment[i] ? undefined : INCLUDE.exec(line)?.[1]?.trim();
      return header ? [header] : [];
    }),
  );
}

/**
 * `text` with an `#include` line for each of `headers` it does not have yet: after its last
 * `#include`, else after the comment (and `#pragma once`) it starts with. Unchanged when it has
 * them all.
 */
export function addIncludes(text: string, headers: readonly string[]): string {
  const have = includedHeaders(text);
  const added = headers.filter((h) => !have.has(h)).map((h) => `#include <${h}>`);
  if (added.length === 0) return text;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const comment = commentLines(lines);

  const last = lines.findLastIndex((line, i) => !comment[i] && INCLUDE.test(line));
  if (last >= 0) {
    lines.splice(last + 1, 0, ...added);
    return lines.join(eol);
  }
  // The comment at the top: up to the first empty line or code.
  let top = 0;
  while (
    top < lines.length &&
    (comment[top] || /^\s*(\/\/|\/\*|#\s*pragma\s+once\b)/.test(lines[top] ?? ""))
  ) {
    top++;
  }
  const before = top > 0 ? [""] : [];
  const after = lines[top]?.trim() === "" || top >= lines.length ? [] : [""];
  lines.splice(top, 0, ...before, ...added, ...after);
  return lines.join(eol);
}
