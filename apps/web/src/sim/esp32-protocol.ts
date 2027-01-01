/** Messages between the ESP32 page and its worker (ADR 045). */
export type Esp32Request = { readonly type: "start"; readonly program: Uint8Array };

export type Esp32Report = {
  /** Text printed since the last report. */
  readonly text: string;
  /** Simulated time, in µs. */
  readonly timeUs: number;
  /** For how much of the time since the last report the board's LED (GPIO 2) was on, 0 to 1. */
  readonly led: number;
  /** Why the sketch ended; null while it runs. */
  readonly error: string | null;
};
