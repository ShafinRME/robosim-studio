/**
 * Gallery examples made of blocks (ADR 043 §8). Each has the circuit of an Arduino example and its built-in
 * program, so Run works at once, also without the compile service; the blocks do the same, and Upload
 * puts them on the board.
 */
import { ROOT_BLOCK } from "../blocks/definitions";
import { generateSketch } from "../blocks/generate";
import type { BlockInput, BlockNode, BlockProgram, FieldValue } from "../blocks/program";
import type { ExampleSpec } from "./examples";

/** A block; `values` are its places: a number or a state stands in them as in the toolbox. */
const block = (
  id: string,
  type: string,
  fields: Record<string, FieldValue> = {},
  values: Record<string, number | "ON" | "OFF" | BlockNode> = {},
): BlockNode => {
  const filled = (name: string, value: number | "ON" | "OFF" | BlockNode): BlockInput => {
    if (typeof value === "object") return { block: value };
    const shadow = { id: `${id}-${name.toLowerCase()}` };
    return typeof value === "number"
      ? { shadow: { ...shadow, type: "number", fields: { NUM: value } } }
      : { shadow: { ...shadow, type: "state", fields: { STATE: value } } };
  };
  const inputs = Object.entries(values).map(([name, value]) => [name, filled(name, value)]);
  return {
    type,
    id,
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(inputs.length > 0 ? { inputs: Object.fromEntries(inputs) } : {}),
  };
};

const forever = (steps: readonly BlockNode[], variables: BlockProgram["variables"] = []) => {
  const first = [...steps].reduceRight((next, step) => ({ ...step, next: { block: next } }));
  const root = { type: ROOT_BLOCK, id: "program", x: 24, y: 24 };
  return {
    blocks: [{ ...root, inputs: { FOREVER: { block: first } } }],
    variables,
  } satisfies BlockProgram;
};

const reading = { VAR: { id: "reading" } };
const knobTo = (id: string, top: number) =>
  block(
    id,
    "map",
    {},
    {
      VALUE: block(`${id}-knob`, "variable_get", reading),
      ...{ FROM1: 0, FROM2: 1023, TO1: 0, TO2: top },
    },
  );
const readKnob = block("read", "variable_set", reading, {
  VALUE: block("knob", "analog_read", { PIN: "A0" }),
});
const READING = [{ id: "reading", name: "reading" }];

type Own = Pick<ExampleSpec, "id" | "title" | "summary" | "learn" | "tryThis"> & {
  /** The example whose circuit and built-in program it has. */
  readonly like: string;
  readonly file: string;
  readonly blocks: BlockProgram;
};

const OWN: readonly Own[] = [
  {
    id: "blocks-blink",
    title: "Blocks: Blink",
    summary: "The first program, put together from blocks: the LED on pin 13 blinks.",
    learn:
      "The steps under “then again and again” run one after the other, for ever: on, wait, off, wait. Beside the blocks you see the same in C++, the language of the Arduino.",
    tryThis: [
      "Press Run: LED1 is on for one second, then off for one second.",
      "Open the Code panel (Alt+8). Change both waits to 0.2 seconds and press Upload: it blinks five times faster.",
      "Take “repeat 10 times” from Control, put the four steps inside it and a wait of 3 seconds below: ten blinks, then a pause.",
    ],
    like: "arduino-blink",
    file: "Blink.ino",
    blocks: forever([
      block("on", "pin_write", { PIN: "13" }, { STATE: "ON" }),
      block("wait-on", "wait_seconds", {}, { SECONDS: 1 }),
      block("off", "pin_write", { PIN: "13" }, { STATE: "OFF" }),
      block("wait-off", "wait_seconds", {}, { SECONDS: 1 }),
    ]),
  },
  {
    id: "blocks-button",
    title: "Blocks: Button and LED",
    summary: "One block in another: the LED is on while the button is pressed.",
    learn:
      "“Button is pressed” is true or false, and so is “on” or “off”: it fits in the same place. The button joins pin 2 to GND; the pin's own pull-up holds it at 5 V while the button is open.",
    tryThis: [
      "Press Run and hold SW1: LED1 lights as long as you hold it.",
      "Put “not” from Logic round “button is pressed” and press Upload: now the button switches the LED off.",
      "Use “if … then” instead: pressed, the LED blinks three times.",
    ],
    like: "arduino-button",
    file: "Button.ino",
    blocks: forever([
      block("light", "pin_write", { PIN: "13" }, { STATE: block("press", "button", { PIN: "2" }) }),
    ]),
  },
  {
    id: "blocks-knob",
    title: "Blocks: Knob and dimmer",
    summary: "A variable keeps what the knob says; “change … from … to …” makes it a brightness.",
    learn:
      "The knob gives a number from 0 to 1023, the LED takes one from 0 to 255. A variable is a name for a number: read once, it can be used twice, here for the LED and for the Serial Plotter.",
    tryThis: [
      "Press Run and drag RV1's slider: the LED follows.",
      "Press Upload in the Code panel, then open the Serial Plotter (Alt+0): your variable “reading” is a curve.",
      "Change “to 0 – 255” to “to 255 – 0”: now the LED gets darker when you turn the knob up.",
    ],
    like: "arduino-potentiometer",
    file: "Knob.ino",
    blocks: forever(
      [
        readKnob,
        block("dim", "analog_write", { PIN: "9" }, { VALUE: knobTo("light", 255) }),
        block(
          "say",
          "serial_value",
          { NAME: "reading" },
          {
            VALUE: block("said", "variable_get", reading),
          },
        ),
        block("pause", "wait_ms", {}, { MS: 50 }),
      ],
      READING,
    ),
  },
  {
    id: "blocks-servo",
    title: "Blocks: Servo and knob",
    summary: "Turn a knob and a servo's arm turns with it, 0° to 180°.",
    learn:
      "A servo turns to the angle it is told. The knob's 0 to 1023 become 0 to 180 degrees; the Servo library, which the block brings along, sends the pulses.",
    tryThis: [
      "Press Run and drag RV1's slider: the arm follows. Select M1: it shows its angle.",
      "Press Upload in the Code panel: your blocks do the same.",
      "Without the knob: “turn the servo to 0 °”, wait 1 second, “to 180 °”, wait 1 second. The arm waves.",
    ],
    like: "arduino-servo",
    file: "ServoKnob.ino",
    blocks: forever(
      [
        readKnob,
        block("turn", "servo_write", { PIN: "9" }, { ANGLE: knobTo("angle", 180) }),
        block("pause", "wait_ms", {}, { MS: 15 }),
      ],
      READING,
    ),
  },
];

/** The block examples, with the circuits of those in `all`. */
export const blockExamples = (all: readonly ExampleSpec[]): readonly ExampleSpec[] =>
  OWN.map(({ like, file, blocks, ...own }) => {
    const base = all.find((example) => example.id === like);
    if (!base) throw new Error(`no example ${like}`);
    return {
      ...base,
      ...own,
      level: "beginner",
      topic: "Block coding",
      sketches: [
        { part: "a1", files: [{ name: file, content: generateSketch(blocks).code }], blocks },
      ],
    };
  });
