/** Messages between the ESP32 page and its worker (ADR 045). */
export type Esp32Request = { readonly type: "start"; readonly program: Uint8Array };

export type Esp32Report = {
  /** Text printed since the last report. */
  readonly text: string;
  /** Simulated time, in µs. */
  readonly timeUs: number;
  /** Why the sketch ended; null while it runs. */
  readonly error: string | null;
};
