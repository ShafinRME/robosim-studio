// The ESP32's compiler errors in words that help (ADR 045, docs/esp32-api.md): a function that release 3.0
// of the real core removed, one that our core does not have yet, and the registers of other chips.
// Only names the compiler did not find are explained, so a sketch may still use them for its own things,
// and a name is no longer "not yet here" from the Day our core declares it.

import { MAX_DIAGNOSTICS, type Diagnostic } from "./protocol.ts";

const LEDC =
  "write ledcAttach(pin, frequency, bits) instead of ledcSetup() and ledcAttachPin(), and give ledcWrite() the pin, not the channel";
const ALARM =
  "write timerAlarm(timer, value, autoreload, count) instead of timerAlarmWrite() and timerAlarmEnable()";

/** Removed in release 3.0 of the ESP32 core, and what to do instead. */
const REMOVED: ReadonlyMap<string, string> = new Map([
  ["ledcSetup", LEDC],
  ["ledcAttachPin", LEDC],
  ["ledcDetachPin", "write ledcDetach(pin)"],
  ["timerAlarmWrite", ALARM],
  ["timerAlarmEnable", ALARM],
  ["timerAlarmDisable", "write timerStop(timer)"],
  ["hallRead", "the Hall sensor is not supported any more"],
  ["adcAttachPin", "leave it out, analogRead(pin) prepares the pin by itself"],
  ["analogSetClockDiv", "leave it out"],
  ["analogSetVRefPin", "leave it out, and use analogReadMilliVolts(pin) for volts"],
]);

const NOT_YET = new RegExp(
  `^(?:${[
    "ledc[A-Z]\\w*|analog(?:Read|Set)\\w*|dac(?:Write|Disable)|touch(?:Read|Attach|Detach)\\w*",
    "Serial[12]|Wire1?|SPI|WiFi|BLEDevice|Preferences|Ticker",
    "x(?:Task|Queue|Semaphore|Port)\\w+|v(?:Task|Queue|Semaphore)\\w+|ulTask\\w+|pdMS_TO_TICKS|port[A-Z_]{4,}|(?:Task|Queue|Semaphore)Handle_t",
    "(?:at|de)tachInterrupt(?:Arg)?|digitalPinToInterrupt|RISING|FALLING|CHANGE|(?:no)?[iI]nterrupts",
    "timer[A-Z]\\w*|hw_timer_t|esp_(?:deep_|light_)?sleep_\\w+|RTC_DATA_ATTR|configTime|getLocalTime",
  ].join("|")})$`,
);

/** Headers of the real core that ours gets on a later Day. */
const HEADER_NOT_YET =
  /^(?:WiFi\w*|Network\w*|WebServer|HTTPClient|PubSubClient|BLE\w+|Preferences|Ticker|Wire|SPI)\.h$/;

/** Registers of the Uno's and the Mega's chip. */
const AVR_REGISTER =
  /^(?:(?:DDR|PORT|PIN)[A-L]|TCCR\d[ABC]|TCNT\d|OCR\d[ABC]?|ICR\d|TIMSK\d|TIFR\d|ADMUX|ADCSR[AB]|ADC[HL]?|EIMSK|EICRA|PCICR|PCMSK\d|SREG|sei|cli|ISR)$/;
const ESP32_REGISTER = /^(?:GPIO|REG_(?:READ|WRITE|SET_BIT|CLR_BIT)|(?:READ|WRITE)_PERI_REG)$/;

/** What clang says about a name or a header that it does not find. */
const UNKNOWN =
  /^(?:use of undeclared identifier|unknown type name|call to undeclared function) '(\w+)'/;
const NO_HEADER = /^'([\w./+-]+)' file not found/;

function hint(message: string): string | null {
  const header = NO_HEADER.exec(message)?.[1];
  if (header !== undefined) {
    return /^(?:avr|util)\//.test(header)
      ? `${header} belongs to the Arduino Uno's chip; an ESP32 does not have it.`
      : `${header} is not available on the virtual ESP32${HEADER_NOT_YET.test(header) ? " yet" : ""}.`;
  }
  const name = UNKNOWN.exec(message)?.[1];
  if (name === undefined) return null;
  const instead = REMOVED.get(name);
  if (instead !== undefined) {
    return `${name}() was removed in version 3.0 of the ESP32 core: ${instead}.`;
  }
  if (NOT_YET.test(name)) return `${name} is not available on the virtual ESP32 yet.`;
  if (/^A[1289]$/.test(name)) {
    return `This ESP32 board has no pin ${name}. Write the number of a GPIO, for example 34.`;
  }
  if (AVR_REGISTER.test(name)) {
    return `${name} belongs to the Arduino Uno's chip; an ESP32 does not have it. Use pinMode(), digitalWrite() and the other Arduino functions.`;
  }
  if (ESP32_REGISTER.test(name)) {
    return `${name}: the virtual ESP32 has no registers. Use pinMode(), digitalWrite() and the other Arduino functions.`;
  }
  return null;
}

/** The same errors, with those we can explain in plain words; `sketchFiles` are the user's own files. */
export function explainEsp32(
  diagnostics: readonly Diagnostic[],
  sketchFiles: readonly string[],
): Diagnostic[] {
  const out: Diagnostic[] = [];
  let explained = false;
  for (const d of diagnostics) {
    // The compiler's notes to an error we explained speak of its guess ("did you mean …").
    if (d.severity === "note" && explained) continue;
    const message = d.severity === "error" ? hint(d.message) : null;
    explained = message !== null;
    out.push(message === null ? d : { ...d, message });
  }
  const first = out.find((d) => d.severity === "error")?.file ?? null;
  const ofServo = (file: string | null) =>
    file !== null && /^Servo(?:Timers)?\.(?:h|cpp)$/.test(file) && !sketchFiles.includes(file);
  if (ofServo(first)) {
    // Arduino's own library: the commonest sketch to bring from an Uno. Its own errors say nothing more.
    const rest = out.filter((d) => !ofServo(d.file));
    out.splice(0, out.length, ...rest);
    out.unshift({
      severity: "error",
      file: null,
      line: null,
      column: null,
      message:
        "An ESP32 uses another servo library: write #include <ESP32Servo.h> instead of #include <Servo.h>. The rest of the sketch can stay as it is.",
      detail: "",
    });
  } else if (first !== null && !sketchFiles.includes(first)) {
    out.unshift({
      severity: "error",
      file: null,
      line: null,
      column: null,
      message: `A library that this sketch includes does not work on the virtual ESP32 (the error is in ${first}).`,
      detail: "",
    });
  }
  return out.slice(0, MAX_DIAGNOSTICS);
}
