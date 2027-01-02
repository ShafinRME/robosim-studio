/**
 * Chip–circuit co-simulation (ADR 028 §3, ADR 029): the microcontroller boards in a circuit run in
 * their emulators and their pins drive the circuit, in one worker, on one clock — the chips' cycle
 * counters. The chips lead and the circuit follows: each chip runs one input quantum (1 ms) ahead,
 * and every pin change it made is applied to the circuit at the time it happened (the circuit runs
 * exactly to that time, then takes the new drive). Before each quantum the chips read the circuit
 * back (Day 35, the pin bridge): every input pin's voltage against the board's GND goes through
 * the chip's Schmitt trigger (`readPin`), so `digitalRead` sees a button within one quantum.
 */
import type { Readout } from "../circuit/component";
import type { DcPart } from "../circuit/dc";
import type { CircuitInput } from "../circuit/netlist";
import type { TransientAccuracy, TransientRun } from "../circuit/transient";
import { modeLetter, type PinChunk } from "./logic";
import { driveProps, encodePins, pinModeOf, type Drive } from "../parts/pin-drive";
import { componentFor } from "../parts/registry";
import { ChipError, createAvrChip, type McuChip } from "./avr-chip";
import { ioPinsOf } from "./board";
import { boardById } from "./boards";
import { ATMEGA328P, electricalProfile, readPin, type ElectricalProfile } from "./electrical";
import { startDevices, wireI2c, type DeviceRun } from "./i2c-wiring";
import { pinWarnings, referenceWarning, type PinWarning } from "./pin-warnings";
import { misuseWarnings, startWarnings } from "./pin-cautions";
import { screenPixels } from "./devices/device";
import { parseIntelHex } from "./hex";
import { builtInProgram } from "./programs";
import { createEsp32BoardChip } from "./esp32/board-chip";
import { esp32Program, readEsp32Program } from "./esp32/programs";
import { picoFlash } from "./rp2040/micropython";
import { createPicoChip } from "./rp2040/pico-chip";
import { picoProgram } from "./rp2040/programs";
import type { SketchFile } from "./sketch";
import { quietPins, wireSpi, type SpiMaster } from "./spi-wiring";

/** Part type → board file id, for the board parts that run a program. */
export const BOARD_PARTS: Readonly<Record<string, string>> = {
  "board.arduino-uno": "arduino-uno",
  "board.arduino-nano": "arduino-nano",
  "board.arduino-mega-2560": "arduino-mega-2560",
  "board.raspberry-pi-pico": "raspberry-pi-pico",
  "board.esp32-devkit": "esp32-devkit",
};

/** Whether a part is a board that can run MicroPython. */
export const runsPython = (type: string): boolean =>
  boardById(BOARD_PARTS[type] ?? "")?.mcu.emulator === "rp2040js";

type ProgramPart = {
  readonly type: string;
  readonly props?: Readonly<Record<string, unknown>> | undefined;
};

/** The program a board part is set to; one saved without a choice runs the default, as the Inspector shows. */
const programOf = (part: ProgramPart): unknown =>
  part.props?.program ??
  componentFor(part.type)?.properties.find((p) => p.key === "program")?.default;

/** Whether a circuit has a board running MicroPython: its firmware has to be loaded first. */
export const needsMicroPython = (parts: readonly ProgramPart[]): boolean =>
  parts.some((part) => runsPython(part.type) && programOf(part) !== "sketch");

/**
 * How closely the circuit of `input` is followed (ADR 036 §1): with a board in it, by what a person
 * can see and a chip can measure, so thousands of PWM edges a second stay near real time. The
 * input may still be unchecked (the run itself validates it): anything odd counts as no board.
 */
export function accuracyFor(input: CircuitInput): TransientAccuracy {
  const parts: unknown = (input as { parts?: unknown } | null)?.parts;
  const board = (part: { type?: unknown } | null) =>
    typeof part?.type === "string" && Object.hasOwn(BOARD_PARTS, part.type);
  return Array.isArray(parts) && parts.some(board) ? "interactive" : "reference";
}

/** Longest stretch (s) a chip runs before the circuit catches up (the input quantum). */
export const INPUT_QUANTUM = 1e-3;
/**
 * The same while a voltage on an input pin is on its way to the pin's threshold (ADR 036 §3): the
 * program sees the crossing at most this late. A source's edges are met
 * exactly, unless they come closer than MIN_EDGE_GAP (no program answers that fast).
 */
export const INTERRUPT_QUANTUM = 20e-6;
const MIN_EDGE_GAP = 2e-6;
/** A pin that moved less than this (V) since the last look is standing still. */
const STILL_VOLTS = 1e-6;
/**
 * Pin changes closer than this (s, 8 cycles at 16 MHz) to the change before them are applied
 * together with it: `pinMode` then `digitalWrite` a few instructions apart is one edge to every
 * part we model, and each live change costs the circuit a restart. The shortest PWM pulse
 * (`analogWrite(…, 1)` at 980 Hz: 4 µs) stays whole.
 */
export const COALESCE_SECONDS = 0.5e-6;
/** Most boards one circuit may hold (each runs its own emulator in the worker). */
export const MAX_MCU_BOARDS = 4;
/** Most pin warnings one run keeps (each is a Console line). */
export const MAX_WARNINGS = 32;
/** How many harmless states of a board's pins a run remembers. */
const FINE_STATES = 4;
/** A device's supply current goes into the circuit at most this often (s), and from this change (A). */
const LOAD_INTERVAL = 0.02;
const LOAD_STEP = 0.1e-3;

const ARDUINO_WORDS: NonNullable<McuChip["words"]> = {
  read: "analogRead",
  write: "analogWrite",
  writeTop: 255,
};

/** What an input pin read at the last quantum. */
export type InputRead = {
  /** Volts against the board's GND. */
  readonly volts: number;
  readonly level: boolean;
  /** False inside the band where a real chip may read either value (0.3–0.6 Vcc). */
  readonly defined: boolean;
};

export type BoardRun = {
  readonly part: string;
  readonly designator: string;
  /**
   * False when the board's GND joins nothing while other pins are wired. Its program runs, but its
   * pins stay inputs in the circuit: with no way for current back into the board, a real one
   * drives nothing (and a floating board would show meaningless voltages). The circuit check says
   * that GND is not connected.
   */
  readonly grounded: boolean;
  readonly chip: McuChip;
  /** The board pin with the supply its `analogRead` compares with by default. */
  readonly supplyPin: string;
  /** The Arduino's reference pin joins the chip's own reference: wiring it can do harm. */
  readonly checksReference: boolean;
  /** Its I/O pins, in the order of the part's drive. */
  readonly ioPins: readonly string[];
  /** What its chip's pins can take. */
  readonly profile: ElectricalProfile;
  /** Index of each board pin in the part's pin list ("GND" → 0, "D2" → …). */
  readonly pinIndex: ReadonlyMap<string, number>;
  /** Pins with something joined to them in the circuit. */
  readonly wiredPins: ReadonlySet<string>;
  /** The input pins as last read (input and INPUT_PULLUP pins only). */
  readonly inputs: Map<string, InputRead>;
  /** What is wrong at the moment the board starts. */
  readonly atStart: readonly PinWarning[];
  /** Circuit node of each pin; empty when the circuit has no virtual device. */
  readonly nodes: ReadonlyMap<string, number>;
};

/** What the circuit's Picos start with. */
export type MicroPythonSetup = {
  readonly firmware: Uint8Array;
  /** Part id → the files on its disk. */
  readonly files: ReadonlyMap<string, readonly SketchFile[]>;
};

export type BoardSetup =
  | {
      ok: true;
      boards: readonly BoardRun[];
      /** Boards set to run a program file that was not given ("A1"): their pins stay inputs. */
      missing: readonly string[];
      /** The circuit's virtual devices (a display…), for `createCosim` (ADR 037). */
      devices: readonly DeviceRun[];
    }
  | { ok: false; message: string };

/**
 * Starts a chip for every board part of the circuit, with its program: the built-in one the part
 * names, or for "Program file" and a sketch the Intel HEX text in `programs` (part id → text; for
 * an ESP32 its WebAssembly module in base64). A Pico
 * without a sketch needs `micropython`: the firmware file (`MICROPYTHON`) and the boards' Python files.
 */
export function startBoards(
  input: CircuitInput,
  programs: ReadonlyMap<string, string> = new Map(),
  micropython: MicroPythonSetup | null = null,
): BoardSetup {
  const parts = input.parts.filter((part) => Object.hasOwn(BOARD_PARTS, part.type));
  if (parts.length > MAX_MCU_BOARDS) {
    return { ok: false, message: `A circuit can run at most ${MAX_MCU_BOARDS} boards at once.` };
  }
  const boards: BoardRun[] = [];
  const missing: string[] = [];
  const { devices, nodes } = startDevices(input);
  for (const part of parts) {
    const board = boardById(BOARD_PARTS[part.type] ?? "");
    if (!board) return { ok: false, message: `${part.designator}: unknown board.` };
    const chosen = programOf(part);
    const pico = board.mcu.emulator === "rp2040js";
    let chip: McuChip;
    if (pico && chosen !== "sketch") {
      if (!micropython) {
        return { ok: false, message: `${part.designator}: MicroPython has not been loaded.` };
      }
      const own = chosen === "python" ? micropython.files.get(part.id) : undefined;
      if (chosen === "python" && !own) missing.push(part.designator);
      const files = own ?? picoProgram(String(chosen))?.files ?? [];
      const flash = picoFlash(micropython.firmware, files);
      if (!flash.ok) return { ok: false, message: `${part.designator}: ${flash.message}` };
      chip = createPicoChip(board, flash.pieces);
    } else {
      // A program file and an uploaded sketch both come with `programs` (the studio keeps them).
      const esp32 = board.mcu.emulator === "esp32-wasm";
      const fromStudio = chosen === "file" || chosen === "sketch";
      const text = fromStudio
        ? programs.get(part.id)
        : typeof chosen === "string" && chosen !== "none"
          ? esp32
            ? esp32Program(chosen)
            : builtInProgram(chosen)?.hex(board.id)
          : undefined;
      if (fromStudio && text === undefined) missing.push(part.designator);
      if (text === undefined) continue; // no program: the pins stay inputs, as on a blank chip
      if (esp32) {
        try {
          chip = createEsp32BoardChip(board, readEsp32Program(text));
        } catch (error) {
          if (!(error instanceof ChipError)) throw error;
          return { ok: false, message: `${part.designator}: ${error.message}` };
        }
      } else {
        const parsed = parseIntelHex(text, board.mcu.flashBytes, board.mcu.flashStart);
        if (!parsed.ok) return { ok: false, message: `${part.designator}: ${parsed.message}` };
        const program = parsed.image.flash.subarray(0, parsed.image.end);
        chip = pico
          ? createPicoChip(board, [{ offset: 0, data: program }], "arduino")
          : createAvrChip(board, program);
      }
    }
    const pins = componentFor(part.type)?.pins ?? [];
    const wired = (pin?: string) =>
      input.connections.some((pair) =>
        pair.some((end) => end.part === part.id && (pin === undefined || end.pin === pin)),
      ) ||
      input.labels.some((l) => l.pin.part === part.id && (pin === undefined || l.pin.pin === pin));
    const grounded = wired("GND") || !wired();
    const profile = electricalProfile(board.mcu.electrical) ?? ATMEGA328P;
    const wiredPins = new Set(pins.map((pin) => pin.id).filter((id) => wired(id)));
    boards.push({
      part: part.id,
      designator: part.designator,
      grounded,
      atStart: grounded ? startWarnings(input, part, board, profile, wiredPins) : [],
      chip,
      supplyPin: board.logicVolts === 5 ? "V5" : "V3V3",
      checksReference: board.mcu.emulator === "avr8js",
      ioPins: ioPinsOf(board),
      profile,
      pinIndex: new Map(pins.map((pin, index) => [pin.id, index])),
      wiredPins,
      inputs: new Map(),
      nodes: nodes.get(part.id) ?? new Map(),
    });
  }
  return { ok: true, boards, missing, devices };
}

export type CosimResult = { ok: true } | { ok: false; message: string };

/** What one board's program sent over serial since the last take (ADR 033). */
export type SerialChunk = {
  readonly part: string;
  /** The bytes, in order. */
  readonly bytes: readonly number[];
  /** Chip time (s) each byte was sent at. */
  readonly times: readonly number[];
  /** Bytes lost because nobody took them in time. */
  readonly dropped: number;
};

/** A board's serial port as its program set it up (ADR 033). */
export type SerialPort = {
  readonly part: string;
  /** Baud rate (`Serial.begin`), null while the port is off. */
  readonly baud: number | null;
  readonly receiving: boolean;
  /** USB: no baud rate that could be wrong. */
  readonly usb: boolean;
};

/** A pin's level change that `stepToChange` stopped at. */
export type PinStep = {
  readonly part: string;
  readonly pin: string;
  /** The new level. */
  readonly level: boolean;
  /** When (s). */
  readonly time: number;
};

export type Cosim = {
  /** Circuit time (s); the chips may be up to one instruction ahead. */
  readonly time: number;
  /**
   * Advances chips and circuit together to `target` (s). Circuit time and chip time are the same:
   * a board runs in real time (scale 1). Right after a pin change the circuit may stay up to
   * `COALESCE_SECONDS` short of `target`; the next call takes it on.
   */
  advanceTo(target: number): CosimResult;
  /**
   * The same, but no further than the first level change of one of a board's `pins` (all of them when
   * empty): circuit and chips then stand exactly there (ADR 040 §5). `change` is null when none came.
   */
  stepToChange(
    target: number,
    part: string,
    pins: readonly string[],
  ): CosimResult & { readonly change: PinStep | null };
  /**
   * Warnings about the boards' pins found so far in this run (over-current, clamp current,
   * unreliable input levels), each once, oldest first.
   */
  warnings(): readonly PinWarning[];
  /**
   * Presses a board's reset button at the present time: its program starts again and its pins go
   * back to inputs in the circuit at once. False when the part runs no program.
   */
  resetBoard(part: string): boolean;
  /** What every board sent over serial since the last call (boards that sent nothing left out). */
  takeSerial(): SerialChunk[];
  /** The level of every board's pins since the last call (ADR 040), for the Logic Analyzer. */
  takePins(): PinChunk[];
  /** Every board's serial port. */
  serialPorts(): SerialPort[];
  /** Bytes typed for a board's program; returns how many it took (see `AvrChip.writeSerial`). */
  writeSerial(part: string, bytes: ArrayLike<number>): number;
  /**
   * The board parts' readouts with what their timers drive added (ADR 034 §4): for each PWM pin its
   * duty and frequency, and the pin's average voltage (the run's `averages`), as Inspector rows.
   */
  withChipReadouts<T extends DcPart>(parts: readonly T[]): T[];
};

export function createCosim(
  run: TransientRun,
  boards: readonly BoardRun[],
  devices: readonly DeviceRun[] = [],
): Cosim {
  /** Circuit time of the last pin change applied. */
  let changedAt = Number.NEGATIVE_INFINITY;

  /** The circuit to `time`, unless that is a sliver right after a change (see COALESCE_SECONDS). */
  const circuitTo = (time: number): CosimResult => {
    if (time <= run.time) return { ok: true };
    if (time - run.time < COALESCE_SECONDS && run.time - changedAt < COALESCE_SECONDS) {
      return { ok: true };
    }
    const advanced = run.advanceTo(time);
    return advanced.ok ? { ok: true } : { ok: false, message: advanced.issue.message };
  };

  /**
   * The level each board's chip holds for each pin (what `setInput` gave it last; a fresh chip
   * reads every pin low). Kept while a pin is an output, so it is right when the pin turns back.
   */
  const held = new Map(boards.map((board) => [board.part, new Map<string, boolean>()]));

  /** Pin changes the chips have made and the circuit has not reached yet. */
  let waiting: { at: number; part: string; drive: Drive }[] = [];
  /** Chips and circuit agree up to here (s). */
  let synced = Math.max(0, ...boards.map((board) => board.chip.time));

  const driveOf = (board: BoardRun) => encodePins(board.ioPins, board.chip.modes());

  /** Hands a waiting `analogRead` the voltages of the circuit as it is now (ADR 035 §2). */
  const answerSample = (board: BoardRun, pin: string) => {
    const volts = run.pinVoltages(board.part);
    const at = (id: string) => volts?.[board.pinIndex.get(id) ?? -1] ?? 0;
    const ground = at("GND");
    const supply = at(board.supplyPin) - ground;
    const aref = at("AREF") - ground;
    board.chip.sample({ pin: at(pin) - ground, supply, aref });
    const read = board.chip.analogReads().find((r) => r.pin === pin);
    const wrong = board.checksReference && read && referenceWarning(board, read, aref, supply);
    if (wrong) report(wrong);
  };

  /**
   * How long (s) until an input pin could change its level, from its slope since the
   * last read (half the way there, never past where the solver expects smooth values).
   */
  let crossing = Number.POSITIVE_INFINITY;
  let readAt = Number.NaN;

  /** Every board reads its input pins from the circuit as it is now. */
  const readInputs = () => {
    crossing = Number.POSITIVE_INFINITY;
    const span = run.time - readAt;
    readAt = run.time;
    for (const board of boards) {
      const watched = watches(board);
      const volts = run.pinVoltages(board.part);
      if (!volts) continue;
      const ground = volts[board.pinIndex.get("GND") ?? 0] ?? 0;
      const modes = board.chip.modes();
      const levels = held.get(board.part)!;
      for (const pin of board.chip.pins) {
        const mode = modes.get(pin.id);
        if (!mode?.startsWith("input")) {
          board.inputs.delete(pin.id);
          continue;
        }
        const index = board.pinIndex.get(pin.id);
        if (index === undefined) continue;
        const v = (volts[index] ?? 0) - ground;
        const previous = levels.get(pin.id) ?? false;
        const read = readPin(v, board.profile, previous);
        if (watched && (mode === "input-pullup" || board.wiredPins.has(pin.id))) {
          // At its present slope, when does it reach the level it would change at?
          const before = board.inputs.get(pin.id)?.volts;
          const slope = before === undefined || !(span > 0) ? Number.NaN : (v - before) / span;
          const levelAt = read.level ? board.profile.input.falling : board.profile.input.rising;
          const moving = !(Math.abs(v - (before ?? Number.NaN)) < STILL_VOLTS);
          if (moving) {
            const away = Math.abs(levelAt * board.profile.vcc - v) / Math.abs(slope);
            crossing = Math.min(crossing, run.smoothFor, Number.isFinite(away) ? away / 2 : 0);
          }
        }
        board.inputs.set(pin.id, { volts: v, level: read.level, defined: read.defined });
        if (read.level !== previous) {
          board.chip.setInput(pin.id, read.level);
          levels.set(pin.id, read.level);
        }
      }
    }
  };

  /**
   * The drive each board's pins have in the circuit now (the last one applied). The chip may
   * already be further: a quantum runs the chip to its end before the circuit catches up, so
   * pins are checked against what the circuit was given, never against the chip's later modes
   * (Day 36: the Arduino core's pinMode → LOW, digitalWrite → HIGH 4 µs later read as a short).
   */
  const appliedDrive = new Map<string, Drive>();

  /** Warnings reported this run (each key once), and how long inputs sat in the unreliable band. */
  const reported: PinWarning[] = [];
  const reportedKeys = new Set<string>();
  const bandSince = new Map<string, number>();
  const report = (warning: PinWarning) => {
    if (reportedKeys.has(warning.key) || reported.length >= MAX_WARNINGS) return;
    reportedKeys.add(warning.key);
    reported.push(warning);
  };

  for (const board of boards) board.atStart.forEach(report);

  // ─── Virtual devices (ADR 037) ─────────────────────────────────────────────────────────────────
  for (const board of boards) {
    const levels = held.get(board.part)!;
    const { sda, scl } = board.chip.bus;
    board.chip.connectI2c(
      wireI2c(
        {
          part: board.part,
          designator: board.designator,
          sda: { pin: sda, node: board.nodes.get(sda) },
          scl: { pin: scl, node: board.nodes.get(scl) },
          free: () => levels.get(sda) === true && levels.get(scl) === true,
          ground: () => run.pinVoltages(board.part)?.[board.pinIndex.get("GND") ?? 0] ?? 0,
        },
        devices,
        report,
      ),
    );
  }
  const spiBuses = boards.flatMap((board) => {
    if (!devices.some((d) => d.spec.spi)) return [];
    const io = new Set(board.chip.pins.map((pin) => pin.id));
    const master: SpiMaster = {
      part: board.part,
      designator: board.designator,
      sck: board.chip.bus.sck,
      mosi: board.chip.bus.mosi,
      nodes: new Map([...board.nodes].filter(([pin]) => io.has(pin))),
      driven: board.chip.driven,
      ground: () => run.pinVoltages(board.part)?.[board.pinIndex.get("GND") ?? 0] ?? 0,
    };
    const bus = wireSpi(
      master,
      devices,
      (d, pin) => run.pinVoltages(d.part)?.[d.pinIndex.get(pin) ?? -1] ?? 0,
      report,
    );
    board.chip.connectSpi(bus, quietPins(master, devices));
    return [bus];
  });
  let loadsAt = Number.NEGATIVE_INFINITY;
  const loads = new Map<string, number>();
  /** The devices at the circuit's present time: their supply, their own doings. */
  const lookAtDevices = () => {
    for (const item of devices) {
      const { part, device, spec, pinIndex } = item;
      const volts = run.pinVoltages(part);
      const at = (pin: string) => volts?.[pinIndex.get(pin) ?? -1] ?? 0;
      item.ground = at(spec.supply.minus);
      item.volts = at(spec.supply.plus) - item.ground;
      const powered = item.fed && item.volts >= spec.volts.min && item.volts <= spec.volts.max;
      if (powered && !item.powered) device.powerOn();
      item.powered = powered;
      if (powered) device.advance(run.time);
    }
    for (const bus of spiBuses) bus.look();
    for (const { chip, designator, part } of boards) {
      if (!chip.i2c()?.stuck) continue;
      report({
        key: `${part}:i2c:low`,
        part,
        severity: "warning",
        message: `${designator}'s I2C lines are not HIGH (${chip.bus.sda} = SDA, ${chip.bus.scl} = SCL): the sketch waits for them. Each needs a pull-up resistor (4.7 kΩ to 5 V) and no other connection that holds it LOW.`,
      });
    }
  };
  /** What each device draws from its supply, into the circuit. */
  const applyLoads = (): CosimResult => {
    if (devices.length === 0 || run.time - loadsAt < LOAD_INTERVAL) return { ok: true };
    const changes = devices.flatMap(({ part, device, powered }) => {
      const value = powered ? device.current() : 0;
      if (Math.abs(value - (loads.get(part) ?? 0)) < LOAD_STEP) return [];
      loads.set(part, value);
      return [{ part, key: "load", value }];
    });
    if (changes.length === 0) return { ok: true };
    loadsAt = run.time;
    const applied = run.setProps(changes);
    return applied.ok ? { ok: true } : { ok: false, message: applied.reason };
  };

  /**
   * Voltages and drives a board's pins had when nothing was wrong with them: PWM brings the same few back at
   * every edge (ADR 046 §4).
   */
  const fine = new Map<string, { volts: readonly number[]; drive: Drive | undefined }[]>();
  const alike = (a: readonly number[] = [], b: readonly number[] = []) =>
    a.length === b.length && a.every((value, i) => value === b[i]);

  /** The pins of every board as they are now, against the datasheet. */
  const checkPins = () => {
    for (const board of boards) {
      if (!board.grounded) continue; // it drives nothing
      const volts = run.pinVoltages(board.part);
      if (!volts) continue;
      const ground = volts[board.pinIndex.get("GND") ?? 0] ?? 0;
      const drive = appliedDrive.get(board.part);
      const before = fine.get(board.part) ?? [];
      if (drive && before.some((f) => alike(f.drive, drive) && alike(f.volts, volts))) {
        for (const pin of board.chip.pins) bandSince.delete(`${board.part}\u0000${pin.id}`);
        continue;
      }
      const modes = board.chip.modes();
      const onHeader = board.chip.pins.filter((pin) => board.pinIndex.has(pin.id));
      const pins = onHeader.map((pin) => ({
        id: pin.id,
        port: `${pin.port}${pin.bit}`,
        mode:
          drive === undefined
            ? (modes.get(pin.id) ?? "input")
            : pinModeOf(drive, board.ioPins.indexOf(pin.id)),
        volts: (volts[board.pinIndex.get(pin.id) ?? 0] ?? 0) - ground,
      }));
      let uncertain = false;
      for (const pin of pins) {
        const key = `${board.part}\u0000${pin.id}`;
        const input = pin.mode.startsWith("input");
        if (input && !readPin(pin.volts, board.profile, false).defined) {
          uncertain = true;
          if (!bandSince.has(key)) bandSince.set(key, run.time);
        } else bandSince.delete(key);
      }
      const analog = board.chip.analogOnly();
      const since = (pin: string) =>
        analog.has(pin) ? 0 : run.time - (bandSince.get(`${board.part}\u0000${pin}`) ?? run.time);
      const wrong = pinWarnings(board, pins, since, board.profile);
      wrong.forEach(report);
      if (drive && !uncertain && wrong.length === 0) {
        fine.set(board.part, [{ volts, drive }, ...before].slice(0, FINE_STATES));
      }
    }
  };

  /**
   * Whether the program may read a level its own pin change has just made (ADR 036 §2): it has an
   * input with a pull-up, or one wired to something. The circuit then answers at once, as wires
   * do: `pinMode(2, INPUT_PULLUP)` reads HIGH on the next line, a keypad's column follows its row.
   */
  const listens = (board: BoardRun) => {
    let analog: ReadonlySet<string> | null = null;
    for (const [pin, mode] of board.chip.modes()) {
      if (mode !== "input-pullup" && !(mode.startsWith("input") && board.wiredPins.has(pin)))
        continue;
      analog ??= board.chip.analogOnly();
      if (!analog.has(pin)) return true;
    }
    return false;
  };

  /**
   * The moment an input changes matters to the program: it may be interrupted by it, or be timing
   * it (`pulseIn`, a loop around `digitalRead` and `micros`).
   */
  const watches = (board: BoardRun) => board.chip.pinInterrupts() || listens(board);

  /** The last source edge the chips were stopped at. */
  let metEdge = Number.NEGATIVE_INFINITY;
  /** How far the chips may run before they look at their pins again (s, from `synced`). */
  const quantum = () => {
    if (!boards.some(watches)) return INPUT_QUANTUM;
    // Close looks only while a pin is on its way to its threshold, or just after a change (nothing
    // is known about where the values go yet).
    const near = run.smoothFor > 0 ? Math.max(INTERRUPT_QUANTUM, crossing) : INTERRUPT_QUANTUM;
    const look = run.steady ? INPUT_QUANTUM : Math.min(INPUT_QUANTUM, near);
    // An edge's new level is there just after it (a source gives the old one at the edge itself).
    const edge = run.nextEdge() + 1 / Math.max(...boards.map((board) => board.chip.clockHz));
    if (edge - synced > look) return look;
    // The circuit waits for a sliver after a pin change (COALESCE_SECONDS), so its next edge may lie
    // behind the chips: past the sliver it is met. Never less, or time would stand still.
    if (edge <= synced) return COALESCE_SECONDS;
    if (edge > metEdge && edge - metEdge < MIN_EDGE_GAP) return Math.min(look, INTERRUPT_QUANTUM);
    metEdge = edge;
    return edge - synced;
  };

  /** Pins whose next change ends the advance (`stepToChange`), with their levels so far. */
  let watch: { board: BoardRun; levels: Map<string, boolean> } | null = null;
  let found: PinStep | null = null;
  const changedPin = (board: BoardRun): boolean => {
    if (!watch || found || board !== watch.board) return false;
    for (const [pin, was] of watch.levels) {
      const level = board.chip.level(pin);
      if (level === was) continue;
      found = { part: board.part, pin, level, time: board.chip.time };
      return true;
    }
    return false;
  };

  return {
    get time() {
      return run.time;
    },
    warnings: () => reported,
    takeSerial() {
      const out: SerialChunk[] = [];
      for (const board of boards) {
        const { bytes, dropped } = board.chip.takeSerial();
        if (bytes.length === 0 && dropped === 0) continue;
        out.push({
          part: board.part,
          bytes: bytes.map((b) => b.byte),
          times: bytes.map((b) => b.cycle / board.chip.clockHz),
          dropped,
        });
      }
      return out;
    },
    takePins() {
      return boards.map(({ part, chip }) => {
        const { start, pins, cycles, lostFrom } = chip.takePins();
        const modes = chip.modes();
        return {
          part,
          until: chip.time,
          start,
          pins,
          times: cycles.map((cycle) => cycle / chip.clockHz),
          modes: chip.pins.map((pin) => modeLetter(modes.get(pin.id) ?? "input")).join(""),
          lostFrom: lostFrom === null ? null : lostFrom / chip.clockHz,
        };
      });
    },
    serialPorts() {
      return boards.map((board) => {
        const state = board.chip.serial();
        return {
          part: board.part,
          baud: state.baud,
          receiving: state.receiving,
          usb: state.usb ?? false,
        };
      });
    },
    withChipReadouts(parts) {
      return parts.map((part) => {
        const shown = devices.find((d) => d.part === part.id);
        if (shown?.device.screen) {
          const screen = shown.device.screen();
          const lit = shown.powered && screen.level > 0 ? screenPixels(screen) : 0;
          return {
            ...part,
            screen: shown.powered ? screen : { ...screen, bits: "", level: 0, text: undefined },
            readouts: [
              ...part.readouts,
              { key: "pixels", label: "Pixels lit", quantity: "count", value: lit },
            ],
          };
        }
        const board = boards.find((b) => b.part === part.id);
        if (!board || part.floating) return part;
        const outputs = board.chip.timerOutputs();
        const words = board.chip.words ?? ARDUINO_WORDS;
        const reads = board.chip.analogReads();
        const i2c = board.chip.i2c();
        const spi = board.chip.spi();
        if (outputs.length === 0 && reads.length === 0 && !i2c && !spi) return part;
        const extra: Readout[] = outputs.flatMap((output) => {
          const average = part.averages?.[`v_${output.pin}`];
          // Short labels: the Inspector's label column is narrow (owner test, Day 39).
          return [
            ...(output.kind === "pwm" && (words.writeTop ?? output.top) === output.top
              ? [
                  {
                    key: `analogWrite_${output.pin}`,
                    label: `${output.pin} ${words.write}`,
                    quantity: "count" as const,
                    value: output.value,
                  },
                ]
              : []),
            ...(output.kind === "pwm"
              ? [
                  {
                    key: `duty_${output.pin}`,
                    label: `${output.pin} PWM duty`,
                    quantity: "percent" as const,
                    value: output.duty,
                  },
                ]
              : []),
            {
              key: `frequency_${output.pin}`,
              label: `${output.pin} frequency`,
              quantity: "frequency" as const,
              value: output.frequency,
            },
            ...(average === undefined
              ? []
              : [
                  {
                    key: `average_${output.pin}`,
                    label: `${output.pin} average`,
                    quantity: "voltage" as const,
                    value: average,
                  },
                ]),
          ];
        });
        // What analogRead returned last, and the voltage it sampled (ADR 035 §3).
        const analog: Readout[] = reads.flatMap((read) => [
          {
            key: `analogRead_${read.pin}`,
            label: `${read.pin} ${words.read}`,
            quantity: "count" as const,
            value: read.value,
          },
          {
            key: `sampled_${read.pin}`,
            label: `${read.pin} voltage`,
            quantity: "voltage" as const,
            value: read.volts,
          },
          // Only when the sketch chose another reference than the 5 V supply.
          ...(read.source === "supply"
            ? []
            : [
                {
                  key: `reference_${read.pin}`,
                  label: `${read.pin} reference`,
                  quantity: "voltage" as const,
                  value: read.reference,
                },
              ]),
        ]);
        if (i2c) {
          extra.push({
            key: "i2c_frequency",
            label: "I2C clock (SCL)",
            quantity: "frequency",
            value: i2c.frequency,
          });
        }
        if (spi) {
          extra.push({
            key: "spi_frequency",
            label: "SPI clock (SCK)",
            quantity: "frequency",
            value: spi.frequency,
          });
        }
        return { ...part, readouts: [...analog, ...part.readouts, ...extra] };
      });
    },
    writeSerial(part, bytes) {
      return boards.find((b) => b.part === part)?.chip.writeSerial(bytes) ?? 0;
    },
    resetBoard(part) {
      const board = boards.find((b) => b.part === part);
      if (!board) return false;
      board.chip.reset();
      waiting = waiting.filter((change) => change.part !== part);
      // A fresh chip reads every pin low: the next read hands it every high level again.
      board.inputs.clear();
      held.get(part)?.clear();
      if (!board.grounded) return true;
      const drive = driveOf(board);
      const applied = run.setProps(driveProps(drive).map((prop) => ({ part, ...prop })));
      if (applied.ok) {
        changedAt = run.time;
        appliedDrive.set(part, drive);
      }
      return applied.ok;
    },
    stepToChange(target, part, pins) {
      const board = boards.find((b) => b.part === part);
      if (!board) return { ok: true, change: null };
      const ids = pins.length > 0 ? pins : board.ioPins;
      watch = { board, levels: new Map(ids.map((pin) => [pin, board.chip.level(pin)])) };
      found = null;
      const result = this.advanceTo(target);
      const change = found;
      watch = found = null;
      return { ...result, change };
    },
    advanceTo(target) {
      if (boards.length === 0) return circuitTo(target);
      while (synced < target) {
        readInputs();
        // An input that changed: the board stands at that moment now.
        if (watch && changedPin(watch.board)) return { ok: true };
        lookAtDevices();
        let until = Math.min(target, synced + quantum());
        // The chips stop short of `until`: a sample, or a change an input may show.
        let short = false;
        // Every chip runs to the end of the quantum, or to where an analogRead samples its pin or
        // its own change may come back to it: the circuit goes exactly there first (ADR 035 §2).
        for (const board of boards) {
          const { part, chip, grounded } = board;
          const watched = watches(board);
          while (!chip.sampling() && chip.cycles < Math.ceil(until * chip.clockHz)) {
            const { changes: changed, cycle } = chip.runTo(Math.ceil(until * chip.clockHz), true);
            if (changed.length && grounded) {
              waiting.push({ at: cycle / chip.clockHz, part, drive: driveOf(board) });
            }
            // It goes on only once the circuit has answered: its inputs may follow the change, or
            // interrupt it from here on.
            const answer = changed.length > 0 && grounded && listens(board);
            if (cycle / chip.clockHz < until && (answer || (!watched && watches(board)))) {
              until = cycle / chip.clockHz;
              short = true;
            }
            if (changedPin(board)) {
              until = cycle / chip.clockHz;
              short = true;
              break;
            }
          }
          const sample = chip.sampling();
          if (sample && sample.cycle / chip.clockHz <= until) {
            until = sample.cycle / chip.clockHz;
            short = true;
          }
        }
        // Pin changes go in in time order; those past a stop (another board's) wait their turn.
        waiting.sort((a, b) => a.at - b.at);
        const due = short ? waiting.findIndex((change) => change.at > until) : -1;
        const changes = due < 0 ? waiting : waiting.slice(0, due);
        waiting = due < 0 ? [] : waiting.slice(due);
        let index = 0;
        while (index < changes.length) {
          const first = changes[index]!;
          // Changes inside the window go in together: the last drive of each board wins.
          const latest = new Map<string, Drive>();
          while (index < changes.length && changes[index]!.at - first.at < COALESCE_SECONDS) {
            latest.set(changes[index]!.part, changes[index]!.drive);
            index++;
          }
          const reached = circuitTo(first.at);
          if (!reached.ok) return reached;
          const applied = run.setProps(
            [...latest].flatMap(([part, drive]) =>
              driveProps(drive).map((prop) => ({ part, ...prop })),
            ),
          );
          if (!applied.ok) return { ok: false, message: applied.reason };
          changedAt = run.time;
          for (const [part, drive] of latest) appliedDrive.set(part, drive);
          checkPins();
        }
        const reached = circuitTo(until);
        if (!reached.ok) return reached;
        if (short) {
          for (const board of boards) {
            const sample = board.chip.sampling();
            if (sample && sample.cycle / board.chip.clockHz <= until)
              answerSample(board, sample.pin);
          }
          synced = until;
        } else {
          checkPins();
          synced = Math.max(until, ...boards.map((b) => b.chip.time));
        }
        for (const board of boards) {
          const { chip, designator, part, grounded } = board;
          if (grounded) misuseWarnings(board).forEach(report);
          const why = chip.fault?.();
          if (why)
            report({
              key: `${part}:fault`,
              part,
              severity: "error",
              message: `${designator}: ${why}`,
            });
        }
        const loaded = applyLoads();
        if (!loaded.ok) return loaded;
        if (found) return { ok: true };
      }
      return { ok: true };
    },
  };
}
