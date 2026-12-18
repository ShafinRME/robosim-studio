/**
 * Chip–circuit co-simulation (ADR 028 §3, ADR 029): the microcontroller boards in a circuit run in
 * their emulators and their pins drive the circuit, in one worker, on one clock — the chips' cycle
 * counters. The chips lead and the circuit follows: each chip runs one input quantum (1 ms) ahead,
 * and every pin change it made is applied to the circuit at the time it happened (the circuit runs
 * exactly to that time, then takes the new drive). Reading the circuit back into input pins at the
 * end of each quantum joins with the pin bridge on Day 35.
 */
import type { CircuitInput } from "../circuit/netlist";
import type { TransientRun } from "../circuit/transient";
import { encodeDrive } from "../parts/library/arduino-uno";
import { componentFor } from "../parts/registry";
import { createAvrChip, type AvrChip } from "./avr-chip";
import { boardById } from "./boards";
import { parseIntelHex } from "./hex";
import { builtInProgram } from "./programs";

/** Part type → board file id, for the board parts that run a program. */
export const BOARD_PARTS: Readonly<Record<string, string>> = {
  "board.arduino-uno": "arduino-uno",
};

/** Longest stretch (s) a chip runs before the circuit catches up (the input quantum). */
export const INPUT_QUANTUM = 1e-3;
/**
 * Pin changes closer than this (s, 8 cycles at 16 MHz) to the change before them are applied
 * together with it: `pinMode` then `digitalWrite` a few instructions apart is one edge to every
 * part we model, and each live change costs the circuit a restart. The shortest PWM pulse
 * (`analogWrite(…, 1)` at 980 Hz: 4 µs) stays whole.
 */
export const COALESCE_SECONDS = 0.5e-6;
/** Most boards one circuit may hold (each runs its own emulator in the worker). */
export const MAX_MCU_BOARDS = 4;

export type BoardRun = { readonly part: string; readonly chip: AvrChip };

export type BoardSetup =
  | {
      ok: true;
      boards: readonly BoardRun[];
      /** Boards set to run a program file that was not given ("A1"): their pins stay inputs. */
      missing: readonly string[];
    }
  | { ok: false; message: string };

/**
 * Starts a chip for every board part of the circuit, with its program: the built-in one the part
 * names, or for "Program file" the Intel HEX text in `programs` (part id → text).
 */
export function startBoards(
  input: CircuitInput,
  programs: ReadonlyMap<string, string> = new Map(),
): BoardSetup {
  const parts = input.parts.filter((part) => Object.hasOwn(BOARD_PARTS, part.type));
  if (parts.length > MAX_MCU_BOARDS) {
    return { ok: false, message: `A circuit can run at most ${MAX_MCU_BOARDS} boards at once.` };
  }
  const boards: BoardRun[] = [];
  const missing: string[] = [];
  for (const part of parts) {
    const board = boardById(BOARD_PARTS[part.type] ?? "");
    if (!board) return { ok: false, message: `${part.designator}: unknown board.` };
    // A part saved without a program choice runs the default one (as the Inspector shows it).
    const chosen =
      part.props.program ??
      componentFor(part.type)?.properties.find((p) => p.key === "program")?.default;
    const text =
      chosen === "file"
        ? programs.get(part.id)
        : typeof chosen === "string" && chosen !== "none"
          ? builtInProgram(chosen)?.hex()
          : undefined;
    if (chosen === "file" && text === undefined) missing.push(part.designator);
    if (text === undefined) continue; // no program: the pins stay inputs, as on a blank chip
    const parsed = parseIntelHex(text, board.mcu.flashBytes);
    if (!parsed.ok) return { ok: false, message: `${part.designator}: ${parsed.message}` };
    boards.push({
      part: part.id,
      chip: createAvrChip(board, parsed.image.flash.subarray(0, parsed.image.end)),
    });
  }
  return { ok: true, boards, missing };
}

export type CosimResult = { ok: true } | { ok: false; message: string };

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
   * Presses a board's reset button at the present time: its program starts again and its pins go
   * back to inputs in the circuit at once. False when the part runs no program.
   */
  resetBoard(part: string): boolean;
};

export function createCosim(run: TransientRun, boards: readonly BoardRun[]): Cosim {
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

  return {
    get time() {
      return run.time;
    },
    resetBoard(part) {
      const board = boards.find((b) => b.part === part);
      if (!board) return false;
      board.chip.reset();
      const drive = encodeDrive(board.chip.modes());
      const applied = run.setProps([{ part, key: "drive", value: drive }]);
      if (applied.ok) changedAt = run.time;
      return applied.ok;
    },
    advanceTo(target) {
      if (boards.length === 0) return circuitTo(target);
      let chipTime = Math.max(...boards.map((b) => b.chip.time));
      while (chipTime < target) {
        const until = Math.min(target, chipTime + INPUT_QUANTUM);
        // Every chip runs to the end of the quantum; its pin changes are applied in time order.
        const changes: { at: number; part: string; drive: number }[] = [];
        for (const { part, chip } of boards) {
          const end = Math.ceil(until * chip.clockHz);
          while (chip.cycles < end) {
            const { changes: changed, cycle } = chip.runTo(end, true);
            if (changed.length) {
              changes.push({ at: cycle / chip.clockHz, part, drive: encodeDrive(chip.modes()) });
            }
          }
        }
        changes.sort((a, b) => a.at - b.at);
        let index = 0;
        while (index < changes.length) {
          const first = changes[index]!;
          // Changes inside the window go in together: the last drive of each board wins.
          const latest = new Map<string, number>();
          while (index < changes.length && changes[index]!.at - first.at < COALESCE_SECONDS) {
            latest.set(changes[index]!.part, changes[index]!.drive);
            index++;
          }
          const reached = circuitTo(first.at);
          if (!reached.ok) return reached;
          const applied = run.setProps(
            [...latest].map(([part, drive]) => ({ part, key: "drive", value: drive })),
          );
          if (!applied.ok) return { ok: false, message: applied.reason };
          changedAt = run.time;
        }
        const reached = circuitTo(until);
        if (!reached.ok) return reached;
        chipTime = Math.max(until, ...boards.map((b) => b.chip.time));
      }
      return { ok: true };
    },
  };
}
