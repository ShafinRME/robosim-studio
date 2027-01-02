/**
 * What a student may have overlooked (ADR 043 §7), told on the block before anything is compiled: pins the
 * board does not have or that cannot do this, and blocks that need the same pin or the same timer.
 */
import type { BoardDefinition } from "../mcu/board";
import { ROOT_BLOCK, blockArgs, blockDefinition, pinChoices } from "./definitions";
import type { BlockNode, BlockProgram } from "./program";

export type BlockHint = { readonly block: string; readonly text: string };

/** The blocks that make code, each once: those in the program, not the ones lying loose. */
function* working(program: BlockProgram): Generator<BlockNode> {
  const waiting = program.blocks.filter((block) => block.type === ROOT_BLOCK);
  for (let block = waiting.pop(); block; block = waiting.pop()) {
    yield block;
    if (block.next) waiting.push(block.next.block);
    for (const input of Object.values(block.inputs ?? {})) {
      const inside = input.block ?? input.shadow;
      if (inside) waiting.push(inside);
    }
  }
}

const list = (names: readonly string[]) =>
  names.length > 8 ? `${names.slice(0, 7).join(", ")} …` : names.join(", ");

export function blockHints(program: BlockProgram, board: BoardDefinition): readonly BlockHint[] {
  const hints: BlockHint[] = [];
  const blocks = [...working(program)];
  const pinOf = (block: BlockNode) => String(block.fields?.PIN ?? "");
  const has = (...types: string[]) => blocks.some((block) => types.includes(block.type));
  const pinsOf = (...types: string[]) =>
    new Set(blocks.filter((block) => types.includes(block.type)).map(pinOf));

  const written = pinsOf("pin_write", "analog_write", "servo_write", "play_note", "play_tone");
  const serial = has("serial_print", "serial_value");
  const avr = board.mcu.emulator === "avr8js";
  const label = (value: string) =>
    [...pinChoices(board, "analog"), ...pinChoices(board, "digital")].find((p) => p.value === value)
      ?.label ?? value;
  /** The pins that dim with one of the chip's timers. */
  const onTimer = (timer: string) =>
    new Set(
      board.pins.filter((pin) => pin.pwm?.timer === timer).map((pin) => pin.id.replace(/^D/, "")),
    );
  // The Servo library and tone() take a timer for themselves (the core's and the library's sources).
  const servoTimer = onTimer(board.id === "arduino-mega-2560" ? "timer5" : "timer1");
  const toneTimer = onTimer("timer2");

  for (const block of blocks) {
    const definition = blockDefinition(block.type);
    const arg = definition && blockArgs(definition).find((a) => a.type === "field_pin");
    if (arg?.type !== "field_pin") continue;
    const pin = pinOf(block);
    const add = (text: string) => hints.push({ block: block.id, text });
    const able = pinChoices(board, arg.use);
    if (!able.some((choice) => choice.value === pin)) {
      const known = (["digital", "analog"] as const).some((use) =>
        pinChoices(board, use).some((choice) => choice.value === pin),
      );
      const others = list(able.map((choice) => choice.label));
      const flash = board.pins.some((p) => p.caution === "flash" && p.id === `IO${pin}`);
      add(
        flash
          ? `Pin ${pin} belongs to the flash memory of the ${board.name}. Choose one of these: ${others}.`
          : able.length === 0
            ? `The virtual ${board.name} cannot do this yet.`
            : !known
              ? `The ${board.name} has no pin ${pin}. Choose one of these: ${others}.`
              : arg.use === "pwm"
                ? `Pin ${label(pin)} can only be on or off, not dimmed. These can: ${others}.`
                : `Pin ${label(pin)} cannot measure a voltage. These can: ${others}.`,
      );
      continue;
    }
    const readOnly = board.pins.some((p) => p.caution === "input-only" && p.id === `IO${pin}`);
    if (readOnly && !["pin_read", "button"].includes(block.type)) {
      add(`Pin ${label(pin)} can only be read, not switched.`);
    }
    if (["pin_read", "button"].includes(block.type) && written.has(pin)) {
      add(
        `Pin ${label(pin)} is switched by another block. A pin that is read needs to be left alone.`,
      );
    }
    if (avr && serial && (pin === "0" || pin === "1")) {
      add("Pins 0 and 1 are the way to the Serial Monitor. Use another pin, or no Serial blocks.");
    }
    if (avr && block.type === "analog_write") {
      if (has("servo_write") && servoTimer.has(pin)) {
        const free = able.filter((p) => !servoTimer.has(p.value)).map((p) => p.label);
        add(
          `A servo in the program needs the timer that dims pin ${pin}. These still dim: ${list(free)}.`,
        );
      } else if (has("play_note", "play_tone") && toneTimer.has(pin)) {
        const free = able.filter((p) => !toneTimer.has(p.value)).map((p) => p.label);
        add(
          `A sound in the program needs the timer that dims pin ${pin}. These still dim: ${list(free)}.`,
        );
      }
    }
  }
  return hints;
}
