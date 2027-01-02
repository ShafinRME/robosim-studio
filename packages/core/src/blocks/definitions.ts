/**
 * The blocks of the studio's block coding (ADR 043 §2): plain data in Blockly's own form, so the editor
 * shows exactly these, a project file is checked against them, and the C++ generator covers each.
 */
import type { BoardDefinition } from "../mcu/board";

export type ValueType = "Number" | "Boolean" | "String";

/** What a pin is needed for: it decides which pins a menu offers. */
export type PinUse = "digital" | "pwm" | "analog";

export type BlockArg =
  /** A menu: [what it says, what it means]. */
  | {
      readonly type: "field_dropdown";
      readonly name: string;
      readonly options: readonly (readonly [string, string])[];
    }
  | {
      readonly type: "field_number";
      readonly name: string;
      readonly value: number;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly type: "field_input"; readonly name: string; readonly text: string }
  | { readonly type: "field_variable"; readonly name: string; readonly variable: string }
  /** A pin of the board, as a sketch writes it ("13", "A0"). Ours: the editor fills in the menu. */
  | {
      readonly type: "field_pin";
      readonly name: string;
      readonly use: PinUse;
      readonly value: string;
    }
  | {
      readonly type: "input_value";
      readonly name: string;
      readonly check: readonly ValueType[];
    }
  | { readonly type: "input_statement"; readonly name: string };

export type BlockCategory =
  "control" | "logic" | "pins" | "motion" | "math" | "variables" | "serial";

export type BlockDefinition = {
  readonly type: string;
  /** Text with %1, %2 … for the arguments of the same line. */
  readonly message0: string;
  readonly args0?: readonly BlockArg[];
  readonly message1?: string;
  readonly args1?: readonly BlockArg[];
  readonly message2?: string;
  readonly args2?: readonly BlockArg[];
  readonly message3?: string;
  readonly args3?: readonly BlockArg[];
  /** A value of this type; without it the block is a step of the program. */
  readonly output?: ValueType;
  readonly category: BlockCategory;
  readonly tooltip: string;
};

/** The block everything else hangs in: exactly one, and it cannot be deleted. */
export const ROOT_BLOCK = "program";

const number = (name: string): BlockArg => ({
  type: "input_value",
  name,
  check: ["Number"],
});
const yesNo = (name: string): BlockArg => ({
  type: "input_value",
  name,
  check: ["Boolean"],
});
const steps = (name: string): BlockArg => ({ type: "input_statement", name });
const variable: BlockArg = { type: "field_variable", name: "VAR", variable: "value" };

export const BLOCKS: readonly BlockDefinition[] = [
  // ─── Control ───
  {
    type: ROOT_BLOCK,
    message0: "when the board starts",
    message1: "%1",
    args1: [steps("START")],
    message2: "then again and again",
    message3: "%1",
    args3: [steps("FOREVER")],
    category: "control",
    tooltip:
      "Your program. The steps at the top run once, when the board starts. The steps below run again and again until it is switched off.",
  },
  {
    type: "wait_seconds",
    message0: "wait %1 seconds",
    args0: [number("SECONDS")],
    category: "control",
    tooltip: "Does nothing for this long, then goes on. Half a second is 0.5.",
  },
  {
    type: "wait_ms",
    message0: "wait %1 milliseconds",
    args0: [number("MS")],
    category: "control",
    tooltip: "Does nothing for this long, then goes on. 1000 milliseconds are one second.",
  },
  {
    type: "repeat",
    message0: "repeat %1 times",
    args0: [number("TIMES")],
    message1: "%1",
    args1: [steps("DO")],
    category: "control",
    tooltip: "Runs the steps inside this many times, then goes on.",
  },
  {
    type: "repeat_while",
    message0: "repeat while %1",
    args0: [yesNo("IF")],
    message1: "%1",
    args1: [steps("DO")],
    category: "control",
    tooltip: "Runs the steps inside again and again, as long as this is true.",
  },
  {
    type: "if",
    message0: "if %1 then",
    args0: [yesNo("IF")],
    message1: "%1",
    args1: [steps("DO")],
    category: "control",
    tooltip: "Runs the steps inside only if this is true.",
  },
  {
    type: "if_else",
    message0: "if %1 then",
    args0: [yesNo("IF")],
    message1: "%1",
    args1: [steps("DO")],
    message2: "else",
    message3: "%1",
    args3: [steps("ELSE")],
    category: "control",
    tooltip: "Runs the upper steps if this is true, otherwise the lower ones.",
  },
  // ─── Logic ───
  {
    type: "state",
    message0: "%1",
    args0: [
      {
        type: "field_dropdown",
        name: "STATE",
        options: [
          ["on", "ON"],
          ["off", "OFF"],
        ],
      },
    ],
    output: "Boolean",
    category: "logic",
    tooltip: "On is HIGH (5 V, on a Pico 3.3 V) and true. Off is LOW (0 V) and false.",
  },
  {
    type: "compare",
    message0: "%1 %2 %3",
    args0: [
      number("A"),
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["=", "EQ"],
          ["≠", "NE"],
          ["<", "LT"],
          ["≤", "LE"],
          [">", "GT"],
          ["≥", "GE"],
        ],
      },
      number("B"),
    ],
    output: "Boolean",
    category: "logic",
    tooltip: "Compares two numbers: true or false.",
  },
  {
    type: "both",
    message0: "%1 %2 %3",
    args0: [
      yesNo("A"),
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["and", "AND"],
          ["or", "OR"],
        ],
      },
      yesNo("B"),
    ],
    output: "Boolean",
    category: "logic",
    tooltip: "“and” is true if both sides are true, “or” if at least one is.",
  },
  {
    type: "not",
    message0: "not %1",
    args0: [yesNo("A")],
    output: "Boolean",
    category: "logic",
    tooltip: "Turns true into false, and on into off.",
  },
  // ─── Pins ───
  {
    type: "board_led",
    message0: "switch the board's LED %1",
    args0: [yesNo("STATE")],
    category: "pins",
    tooltip: "The small LED on the board itself (LED_BUILTIN).",
  },
  {
    type: "pin_write",
    message0: "switch pin %1 %2",
    args0: [{ type: "field_pin", name: "PIN", use: "digital", value: "13" }, yesNo("STATE")],
    category: "pins",
    tooltip: "Switches a pin on (HIGH) or off (LOW). It is made an output for you.",
  },
  {
    type: "pin_read",
    message0: "pin %1 is on",
    args0: [{ type: "field_pin", name: "PIN", use: "digital", value: "2" }],
    output: "Boolean",
    category: "pins",
    tooltip: "True while there is voltage on the pin (HIGH). It is made an input for you.",
  },
  {
    type: "analog_read",
    message0: "reading of pin %1",
    args0: [{ type: "field_pin", name: "PIN", use: "analog", value: "A0" }],
    output: "Number",
    category: "pins",
    tooltip: "The voltage on the pin as a number from 0 (0 V) to 1023 (5 V, on a Pico 3.3 V).",
  },
  {
    type: "analog_write",
    message0: "dim pin %1 to %2",
    args0: [{ type: "field_pin", name: "PIN", use: "pwm", value: "9" }, number("VALUE")],
    category: "pins",
    tooltip: "Switches a pin on and off very fast (PWM): 0 is dark, 255 fully on.",
  },
  {
    type: "button",
    message0: "button on pin %1 is pressed",
    args0: [{ type: "field_pin", name: "PIN", use: "digital", value: "2" }],
    output: "Boolean",
    category: "pins",
    tooltip:
      "True while a push button joins the pin to GND. No resistor is needed: the pin's own pull-up holds it on otherwise.",
  },
  // ─── Servo and sound ───
  {
    type: "servo_write",
    message0: "turn the servo on pin %1 to %2 °",
    args0: [{ type: "field_pin", name: "PIN", use: "digital", value: "9" }, number("ANGLE")],
    category: "motion",
    tooltip: "Turns a servo motor's arm to an angle from 0° to 180° and holds it there.",
  },
  {
    type: "play_note",
    message0: "play note %1 on pin %2 for %3 seconds",
    args0: [
      {
        type: "field_dropdown",
        name: "NOTE",
        // Hertz, rounded as Arduino's own list of notes has them.
        options: [
          ["C4", "262"],
          ["D4", "294"],
          ["E4", "330"],
          ["F4", "349"],
          ["G4", "392"],
          ["A4", "440"],
          ["B4", "494"],
          ["C5", "523"],
        ],
      },
      { type: "field_pin", name: "PIN", use: "digital", value: "8" },
      number("SECONDS"),
    ],
    category: "motion",
    tooltip: "Plays a note on a passive buzzer, then goes on. C4 to C5 is a scale.",
  },
  {
    type: "play_tone",
    message0: "play %1 Hz on pin %2",
    args0: [number("HZ"), { type: "field_pin", name: "PIN", use: "digital", value: "8" }],
    category: "motion",
    tooltip:
      "Begins a sound on a passive buzzer and goes on at once. It plays until “stop the sound”.",
  },
  {
    type: "stop_tone",
    message0: "stop the sound on pin %1",
    args0: [{ type: "field_pin", name: "PIN", use: "digital", value: "8" }],
    category: "motion",
    tooltip: "Ends the sound on this pin.",
  },
  // ─── Numbers ───
  {
    type: "number",
    message0: "%1",
    args0: [{ type: "field_number", name: "NUM", value: 0, min: -2e9, max: 2e9 }],
    output: "Number",
    category: "math",
    tooltip: "A number. Write decimals with a point: 0.5.",
  },
  {
    type: "arithmetic",
    message0: "%1 %2 %3",
    args0: [
      number("A"),
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["+", "ADD"],
          ["−", "SUB"],
          ["×", "MUL"],
          ["÷", "DIV"],
        ],
      },
      number("B"),
    ],
    output: "Number",
    category: "math",
    tooltip: "Calculates with two numbers. 5 ÷ 2 is 2.5.",
  },
  {
    type: "remainder",
    message0: "remainder of %1 ÷ %2",
    args0: [number("A"), number("B")],
    output: "Number",
    category: "math",
    tooltip: "What is left over: 7 ÷ 3 leaves 1.",
  },
  {
    type: "map",
    message0: "change %1 from %2 – %3 to %4 – %5",
    args0: [number("VALUE"), number("FROM1"), number("FROM2"), number("TO1"), number("TO2")],
    output: "Number",
    category: "math",
    tooltip:
      "Stretches a number from one range to another: a reading of 0 – 1023 becomes 0 – 255 for “dim”.",
  },
  {
    type: "random",
    message0: "random number from %1 to %2",
    args0: [number("FROM"), number("TO")],
    output: "Number",
    category: "math",
    tooltip:
      "A whole number nobody can foresee, both ends included: 1 to 6 is a dice. On an Arduino the row of numbers is the same after every start.",
  },
  {
    type: "seconds",
    message0: "seconds since the start",
    output: "Number",
    category: "math",
    tooltip: "How long the program has been running, in seconds.",
  },
  // ─── Variables ───
  {
    type: "variable_get",
    message0: "%1",
    args0: [variable],
    output: "Number",
    category: "variables",
    tooltip: "The number kept under this name.",
  },
  {
    type: "variable_set",
    message0: "set %1 to %2",
    args0: [variable, { type: "input_value", name: "VALUE", check: ["Number", "Boolean"] }],
    category: "variables",
    tooltip: "Keeps a number under this name. Every name begins at 0.",
  },
  {
    type: "variable_change",
    message0: "change %1 by %2",
    args0: [variable, number("BY")],
    category: "variables",
    tooltip: "Adds to the number kept under this name. A negative number takes away.",
  },
  // ─── Serial Monitor ───
  {
    type: "text",
    message0: "“ %1 ”",
    args0: [{ type: "field_input", name: "TEXT", text: "Hello" }],
    output: "String",
    category: "serial",
    tooltip: "A piece of text.",
  },
  {
    type: "serial_print",
    message0: "write %1 %2",
    args0: [
      { type: "input_value", name: "VALUE", check: ["String", "Number", "Boolean"] },
      {
        type: "field_dropdown",
        name: "END",
        options: [
          ["and begin a new line", "LINE"],
          ["and stay on the line", "STAY"],
        ],
      },
    ],
    category: "serial",
    tooltip: "Writes to the Serial Monitor (Alt+9) on the computer.",
  },
  {
    type: "serial_value",
    message0: "write %1 = %2",
    args0: [{ type: "field_input", name: "NAME", text: "value" }, number("VALUE")],
    category: "serial",
    tooltip: "Writes a name and its number on a line: a curve in the Serial Plotter (Alt+0).",
  },
];

const byType = new Map(BLOCKS.map((block) => [block.type, block]));
export const blockDefinition = (type: string): BlockDefinition | undefined => byType.get(type);

/** Every argument of a block, line by line. */
export const blockArgs = (block: BlockDefinition): readonly BlockArg[] => [
  ...(block.args0 ?? []),
  ...(block.args1 ?? []),
  ...(block.args2 ?? []),
  ...(block.args3 ?? []),
];

export type PinChoice = {
  /** As a sketch writes it: "13", "A0". */
  readonly value: string;
  /** As the board shows it: "13", "GP15", "IO4". */
  readonly label: string;
};

/** The pins of a board that can do `use`, in the order of the board. */
export function pinChoices(board: BoardDefinition, use: PinUse): readonly PinChoice[] {
  const needed = use === "analog" ? "adc" : use;
  return board.pins.flatMap((pin) => {
    if (pin.kind === "same-as" || pin.header === false) return [];
    if (!pin.functions.includes(needed)) return [];
    if (pin.caution === "flash") return [];
    const gpio = /^(?:GP|IO)(\d+)$/.exec(pin.id);
    if (gpio) {
      const value = use === "analog" ? `A${pin.adc?.channel ?? 0}` : gpio[1]!;
      return [{ value, label: pin.id }];
    }
    const value = pin.id.replace(/^D(?=\d)/, "");
    return [{ value, label: value }];
  });
}
