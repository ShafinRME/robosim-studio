/**
 * Board definitions (ADR 028 §1): one JSON file per board says which pins it has, what each pin can
 * do, its logic voltage and which chip (and emulator) runs it. The studio draws the board, wires its
 * pins into the circuit and starts the emulator from this file alone, so adding a board (Nano and
 * Mega on Day 44, Pico on Day 46) is data, not code.
 *
 * Files are validated with zod before use (a board file may one day come from a user), and the
 * cross-field rules (unique pins, a PWM pin has its timer, a duplicate header pin points at a real
 * pin…) are checked in one place.
 */
import { z } from "zod";

export const BOARD_FORMAT = "robosim.board/1";
export const MAX_BOARD_PINS = 128;

/** What a pin can be used for in a sketch. */
export const PIN_FUNCTIONS = [
  "digital",
  "pwm",
  "adc",
  "interrupt",
  "uart-rx",
  "uart-tx",
  "i2c-sda",
  "i2c-scl",
  "spi-mosi",
  "spi-miso",
  "spi-sck",
  "spi-ss",
] as const;
export type PinFunction = (typeof PIN_FUNCTIONS)[number];

/**
 * - `io`: a chip pin (port + bit) that sketches can use.
 * - `power`: a supply pin (5V, 3V3, VIN, IOREF). `ground`: GND. `reset`, `aref`: those chip pins.
 * - `same-as`: a second header pin wired to another pin on the board (Uno R3: SDA / SCL next to
 *   AREF are A4 / A5). It joins the same net.
 */
export const PIN_KINDS = ["io", "power", "ground", "reset", "aref", "same-as"] as const;
export type PinKind = (typeof PIN_KINDS)[number];

const pinIdSchema = z.string().regex(/^[A-Z][A-Z0-9_]{0,15}$/, "pin id: A-Z, 0-9, _ (≤ 16)");
const nameSchema = z.string().trim().min(1).max(64);
const aliasSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/);

export const boardPinSchema = z.strictObject({
  /** Unique within the board; also the circuit pin id (`U1.D13`). */
  id: pinIdSchema,
  /** As printed on the board ("13", "A0", "~9", "5V"). */
  label: z.string().min(1).max(8),
  kind: z.enum(PIN_KINDS),
  /** Names a sketch may use for it (`LED_BUILTIN`, `SDA`). */
  aliases: z.array(aliasSchema).max(8).default([]),
  /** The chip port and bit (io pins). */
  port: z
    .strictObject({ name: z.string().regex(/^[A-Z]$/), bit: z.int().min(0).max(31) })
    .optional(),
  /** Arduino pin number (`digitalWrite(13, …)`), io pins of Arduino boards. */
  arduinoPin: z.int().min(0).max(255).optional(),
  functions: z.array(z.enum(PIN_FUNCTIONS)).max(PIN_FUNCTIONS.length).default([]),
  /** For `pwm`: which timer output and its frequency with the board's default core setup. */
  pwm: z
    .strictObject({
      timer: z.string().regex(/^[a-z0-9]{1,16}$/),
      channel: z.string().regex(/^[A-Z]$/),
      frequencyHz: z.number().positive().max(1e7),
    })
    .optional(),
  /** For `adc`: the ADC input channel. */
  adc: z.strictObject({ channel: z.int().min(0).max(31) }).optional(),
  /** For `interrupt`: the external interrupt number (`attachInterrupt(n, …)` / `digitalPinToInterrupt`). */
  interrupt: z.int().min(0).max(31).optional(),
  /** For `power`: the voltage it supplies (VIN: the input range lower end), and how much it may give. */
  supply: z
    .strictObject({
      volts: z.number().min(0).max(40),
      maxAmps: z.number().positive().max(10).optional(),
      direction: z.enum(["out", "in"]).default("out"),
    })
    .optional(),
  /** For `same-as`: the pin it is wired to. */
  sameAs: pinIdSchema.optional(),
});
export type BoardPin = z.infer<typeof boardPinSchema>;

export const boardSchema = z
  .strictObject({
    format: z.literal(BOARD_FORMAT),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
    name: nameSchema,
    vendor: nameSchema,
    mcu: z.strictObject({
      /** The chip as named on its datasheet. */
      part: nameSchema,
      /** Electrical profile (`mcu/electrical.ts`): output strength, input levels, current limits. */
      electrical: z.string().regex(/^[a-z0-9-]{1,32}$/),
      /** Which emulator runs it (ADR 028 §3). */
      emulator: z.enum(["avr8js", "rp2040js"]),
      clockHz: z.number().positive().max(1e9),
      flashBytes: z.int().positive(),
      sramBytes: z.int().positive(),
      eepromBytes: z.int().min(0).default(0),
    }),
    /** Logic level of the io pins (5 for the Uno, 3.3 for the Pico). */
    logicVolts: z.number().positive().max(12),
    /** The pin the on-board LED shows (`LED_BUILTIN`). */
    builtinLed: pinIdSchema.optional(),
    pins: z.array(boardPinSchema).min(1).max(MAX_BOARD_PINS),
  })
  .superRefine((board, ctx) => {
    const issue = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });
    const byId = new Map<string, BoardPin>();
    const ports = new Set<string>();
    const arduino = new Set<number>();
    const aliases = new Set<string>();
    board.pins.forEach((pin, i) => {
      const at = ["pins", i];
      if (byId.has(pin.id)) issue(`pin ${pin.id} is listed twice`, [...at, "id"]);
      byId.set(pin.id, pin);
      for (const alias of pin.aliases) {
        if (aliases.has(alias)) issue(`alias ${alias} is used twice`, [...at, "aliases"]);
        aliases.add(alias);
      }
      const io = pin.kind === "io";
      if (io !== (pin.port !== undefined)) issue(`port: only io pins have one, and they must`, at);
      if (!io && (pin.functions.length > 0 || pin.arduinoPin !== undefined))
        issue(`${pin.id}: only io pins have functions and an Arduino number`, at);
      if (pin.port) {
        const key = `${pin.port.name}${pin.port.bit}`;
        if (ports.has(key)) issue(`port ${key} is used by two pins`, [...at, "port"]);
        ports.add(key);
      }
      if (pin.arduinoPin !== undefined) {
        if (arduino.has(pin.arduinoPin))
          issue(`Arduino pin ${pin.arduinoPin} is used twice`, [...at, "arduinoPin"]);
        arduino.add(pin.arduinoPin);
      }
      const has = (f: PinFunction) => pin.functions.includes(f);
      if (has("pwm") !== (pin.pwm !== undefined)) issue(`${pin.id}: pwm needs its timer`, at);
      if (has("adc") !== (pin.adc !== undefined)) issue(`${pin.id}: adc needs its channel`, at);
      if (has("interrupt") !== (pin.interrupt !== undefined))
        issue(`${pin.id}: interrupt needs its number`, at);
      if ((pin.kind === "power") !== (pin.supply !== undefined))
        issue(`${pin.id}: power pins (only) have a supply`, at);
      if ((pin.kind === "same-as") !== (pin.sameAs !== undefined))
        issue(`${pin.id}: same-as pins (only) name the pin they join`, at);
    });
    board.pins.forEach((pin, i) => {
      if (pin.sameAs === undefined) return;
      const target = byId.get(pin.sameAs);
      if (!target || target.kind === "same-as")
        issue(`${pin.id}: same-as must name a real pin`, ["pins", i, "sameAs"]);
    });
    for (const alias of aliases)
      if (byId.has(alias)) issue(`alias ${alias} is also a pin id`, ["pins"]);
    if (board.builtinLed !== undefined && byId.get(board.builtinLed)?.kind !== "io")
      issue(`builtinLed must be an io pin`, ["builtinLed"]);
  });

export type BoardDefinition = z.infer<typeof boardSchema>;

export type BoardResult =
  | { readonly ok: true; readonly board: BoardDefinition }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Checks a board file (parsed JSON). Errors name the field, e.g. `pins.3.pwm: …`. */
export function parseBoard(data: unknown): BoardResult {
  const result = boardSchema.safeParse(data);
  if (result.success) return { ok: true, board: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join(".") || "board"}: ${i.message}`),
  };
}

/** The pin a sketch means by a number or a name (`13`, `"A0"`, `"LED_BUILTIN"`, `"D13"`). */
export function findBoardPin(board: BoardDefinition, key: number | string): BoardPin | undefined {
  const pin =
    typeof key === "number"
      ? board.pins.find((p) => p.arduinoPin === key)
      : board.pins.find((p) => p.id === key || p.aliases.includes(key));
  return pin?.kind === "same-as" ? board.pins.find((p) => p.id === pin.sameAs) : pin;
}

/** Pins that can do `fn`, in board order. */
export function pinsWith(board: BoardDefinition, fn: PinFunction): BoardPin[] {
  return board.pins.filter((p) => p.functions.includes(fn));
}
