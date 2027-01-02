import { describe, expect, it } from "vitest";

import { explainEsp32 } from "./esp32-hints.ts";
import type { Diagnostic } from "./protocol.ts";

const error = (message: string, file: string | null = "a.ino"): Diagnostic => ({
  severity: "error",
  file,
  line: 3,
  column: 5,
  message,
  detail: "  code\n  ^",
});
const say = (message: string) => explainEsp32([error(message)], ["a.ino"])[0]!.message;
const unknown = (name: string) => say(`use of undeclared identifier '${name}'`);

describe("explainEsp32", () => {
  it("says what to write instead of a removed function, on the same line", () => {
    const [d] = explainEsp32([error("use of undeclared identifier 'ledcSetup'")], ["a.ino"]);
    expect(d).toEqual({
      ...error(""),
      message:
        "ledcSetup() was removed in version 3.0 of the ESP32 core: write ledcAttach(pin, frequency, bits) " +
        "instead of ledcSetup() and ledcAttachPin(), and give ledcWrite() the pin, not the channel.",
    });
    expect(unknown("timerAlarmEnable")).toContain("timerAlarm(timer, value, autoreload, count)");
    expect(unknown("hallRead")).toContain("not supported any more");
  });

  it.each([
    "ledcFadeWithInterrupt",
    "analogRead",
    "dacWrite",
    "Serial2",
    "Wire",
    "xTaskCreatePinnedToCore",
    "attachInterrupt",
    "RISING",
    "hw_timer_t",
    "esp_deep_sleep_start",
  ])("%s is not there yet", (name) => {
    expect(unknown(name)).toBe(`${name} is not available on the virtual ESP32 yet.`);
  });

  it("explains registers and headers of another chip", () => {
    expect(unknown("DDRB")).toContain("Arduino Uno's chip");
    expect(unknown("A1")).toContain("no pin A1");
    expect(unknown("GPIO")).toContain("no registers");
    expect(say("'avr/io.h' file not found")).toContain("Arduino Uno's chip");
    expect(say("'WiFi.h' file not found")).toBe(
      "WiFi.h is not available on the virtual ESP32 yet.",
    );
    expect(say("'My.h' file not found")).toBe("My.h is not available on the virtual ESP32.");
    expect(say("unknown type name 'hw_timer_t'")).toContain("yet");
  });

  it("leaves other errors alone, also names that only begin alike", () => {
    for (const name of [
      "digitalWrit",
      "timer",
      "analogWritten",
      "PORT",
      "changeMode",
      "constructor",
    ]) {
      const message = `use of undeclared identifier '${name}'`;
      expect(say(message)).toBe(message);
    }
    expect(say("expected ';' after expression")).toBe("expected ';' after expression");
  });

  it("drops the compiler's guess together with its message, and no other note", () => {
    const note = {
      ...error("'Serial' declared here", "HardwareSerial.h"),
      severity: "note" as const,
    };
    const guess = error("use of undeclared identifier 'Serial2'; did you mean 'Serial'?");
    expect(explainEsp32([guess, note, error("x"), note], ["a.ino"]).map((d) => d.message)).toEqual([
      "Serial2 is not available on the virtual ESP32 yet.",
      "x",
      "'Serial' declared here",
    ]);
  });

  it("names the trouble when the first error is inside a library", () => {
    const inside = error("use of undeclared identifier 'SOC_X'", "OneWire.h");
    const [first, second] = explainEsp32([inside], ["a.ino"]);
    expect(first).toMatchObject({ severity: "error", file: null, line: null });
    expect(first!.message).toContain("does not work on the virtual ESP32");
    expect(first!.message).toContain("OneWire.h");
    expect(second).toEqual(inside);
    expect(explainEsp32([inside, error("x")], ["a.ino"])).toHaveLength(3);
    expect(explainEsp32([error("x"), inside], ["a.ino"])).toHaveLength(2);
    expect(explainEsp32([], ["a.ino"])).toEqual([]);
  });

  it("names the ESP32's servo library when a sketch brings the Uno's", () => {
    const inside = error("use of undeclared identifier 'SOC_X'", "ServoTimers.h");
    const both = explainEsp32([inside, error("x")], ["a.ino"]);
    expect(both).toHaveLength(2); // the library's own error says nothing more
    expect(both[0]!.message).toBe(
      "An ESP32 uses another servo library: write #include <ESP32Servo.h> instead of #include <Servo.h>. The rest of the sketch can stay as it is.",
    );
    expect(explainEsp32([inside], ["ServoTimers.h"])[0]!.message).not.toContain("ESP32Servo");
  });
});
