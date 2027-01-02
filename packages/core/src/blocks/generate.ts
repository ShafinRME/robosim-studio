/**
 * Turns a block program into an Arduino sketch (ADR 043 §4): C++ a student can read, and that does
 * what the blocks say. Where C++ would surprise, the code is written so that it does not:
 * - 5 ÷ 2 is 2.5, not 2;
 * - 300 × 200 does not overflow the 16-bit `int` of an Arduino: the generator knows how large each
 *   part can get, and goes over to `long` where it must;
 * - a variable is a `long`, or a `float` as soon as anything puts a decimal number in it.
 */
import { ROOT_BLOCK } from "./definitions";
import type { BlockNode, BlockProgram } from "./program";

export type GeneratedSketch = {
  readonly code: string;
  /** For each line of the code, the id of the block it comes from, or null. */
  readonly lines: readonly (string | null)[];
};

/** How strongly C++ binds, tightest first; an operand that binds less gets brackets. */
const ATOM = 0;
const UNARY = 1;
const PRODUCT = 2;
const SUM = 3;
const ORDER = 4;
const EQUAL = 5;
const AND = 6;
const OR = 7;

type Kind = "bool" | "int" | "long" | "float" | "text";
type Expression = {
  readonly text: string;
  readonly binds: number;
  readonly kind: Kind;
  /** Bounds of a whole number. */
  readonly min: number;
  readonly max: number;
  /** Written as a plain number. */
  readonly literal?: boolean;
};

const INT_MIN = -32_768;
const INT_MAX = 32_767;
const LONG_MIN = -2_147_483_648;
const LONG_MAX = 2_147_483_647;

const whole = (text: string, binds: number, min: number, max: number): Expression => {
  const kind = min >= INT_MIN && max <= INT_MAX ? "int" : "long";
  return { text, binds, kind, min: Math.max(min, LONG_MIN), max: Math.min(max, LONG_MAX) };
};
const decimal = (text: string, binds: number): Expression => ({
  text,
  binds,
  kind: "float",
  min: -Infinity,
  max: Infinity,
});
const truth = (text: string, binds: number): Expression => ({
  text,
  binds,
  kind: "bool",
  min: 0,
  max: 1,
});

function literal(value: number): Expression {
  const binds = value < 0 ? UNARY : ATOM;
  const text = String(value);
  if (Number.isInteger(value) && Math.abs(value) <= LONG_MAX) {
    return { ...whole(text, binds, value, value), literal: true };
  }
  return { ...decimal(text, binds), literal: true };
}
const ZERO = literal(0);

/** `e` as an operand: in brackets if it binds less than `most`. */
const within = (e: Expression, most: number) => (e.binds > most ? `(${e.text})` : e.text);

/** The same number as a `long`, so that calculating with it has 32 bits. */
const asLong = (e: Expression): Expression =>
  e.kind === "long"
    ? e
    : e.literal
      ? { ...e, text: `${e.text}L`, kind: "long" }
      : { ...e, text: `(long)${within(e, UNARY)}`, binds: UNARY, kind: "long" };
/** The same number as a `float`, so that a division keeps its decimals. */
const asFloat = (e: Expression): Expression =>
  e.kind === "float"
    ? e
    : e.literal
      ? { ...decimal(`${e.text}.0`, e.binds), literal: true }
      : decimal(`(float)${within(e, UNARY)}`, UNARY);

function calculate(op: string, a: Expression, b: Expression): Expression {
  if (op === "DIV") {
    // One decimal side is enough for C++; the plain number is the nicer one to change.
    const exact = a.kind === "float" || b.kind === "float";
    const [left, right] = exact ? [a, b] : b.literal ? [a, asFloat(b)] : [asFloat(a), b];
    return decimal(`${within(left, PRODUCT)} / ${within(right, UNARY)}`, PRODUCT);
  }
  const [sign, binds] =
    op === "MUL" ? (["*", PRODUCT] as const) : [op === "ADD" ? "+" : "-", SUM as number];
  const write = (left: Expression, right: Expression) =>
    `${within(left, binds)} ${sign} ${within(right, binds - 1)}`;
  if (a.kind === "float" || b.kind === "float") return decimal(write(a, b), binds);
  const ends =
    op === "MUL"
      ? [a.min * b.min, a.min * b.max, a.max * b.min, a.max * b.max]
      : op === "ADD"
        ? [a.min + b.min, a.max + b.max]
        : [a.min - b.max, a.max - b.min];
  const [min, max] = [Math.min(...ends), Math.max(...ends)];
  const fits = min >= INT_MIN && max <= INT_MAX;
  const known = a.kind === "long" || b.kind === "long";
  const text = fits || known ? write(a, b) : write(asLong(a), b);
  const result = whole(text, binds, min, max);
  return known ? { ...result, kind: "long" } : result;
}

const COMPARE: Readonly<Record<string, readonly [string, number]>> = {
  EQ: ["==", EQUAL],
  NE: ["!=", EQUAL],
  LT: ["<", ORDER],
  LE: ["<=", ORDER],
  GT: [">", ORDER],
  GE: [">=", ORDER],
};

/** Names a variable must not have: C++'s own, Arduino's, and functions of the C library. */
const TAKEN = new Set(
  `alignas alignof and and_eq asm auto bitand bitor bool break case catch char class compl const constexpr
  const_cast continue decltype default delete do double dynamic_cast else enum explicit export extern false
  float for friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq
  private protected public register reinterpret_cast return short signed sizeof static static_assert
  static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned
  using virtual void volatile wchar_t while xor xor_eq
  setup loop main HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN LED_BUILTIN Serial Serial1 Serial2 Serial3
  SerialUSB Wire SPI Servo String word byte boolean bit bitRead bitWrite bitSet bitClear lowByte highByte
  pinMode digitalWrite digitalRead analogRead analogWrite analogReference analogWriteResolution
  analogReadResolution tone noTone pulseIn pulseInLong shiftIn shiftOut attachInterrupt detachInterrupt
  interrupts noInterrupts cli sei millis micros delay delayMicroseconds yield map constrain random randomSeed
  min max abs round sq PI HALF_PI TWO_PI DEG_TO_RAD RAD_TO_DEG EULER CHANGE FALLING RISING DEFAULT INTERNAL
  EXTERNAL NULL EOF F PROGMEM SDA SCL SS MOSI MISO SCK SP PC SREG RAMEND
  abort exit atexit atoi atol atof bsearch calloc div free labs ldiv malloc qsort rand realloc srand strtod
  strtol strtoul system getenv index rindex memchr memcmp memcpy memmove memset strcat strchr strcmp strcpy
  strlen strncmp strncpy strstr strtok stpcpy ffs time clock difftime mktime gmtime localtime ctime asctime
  acos asin atan atan2 ceil cos cosh exp fabs floor fmod frexp hypot isinf isnan ldexp log log10 log2 modf pow
  sin sinh sqrt square tan tanh cbrt copysign fdim fma fmax fmin lrint lround trunc signbit gamma lgamma tgamma
  erf erfc rint nan y0 y1 yn j0 j1 jn printf sprintf snprintf vsnprintf scanf sscanf puts putchar getchar
  gets read write open close link unlink sleep usleep signal raise select pipe dup fork wait stdin stdout
  stderr init initVariant loop1 setup1 reboot rp2040 bootsel`.split(/\s+/),
);

/** Capitals with digits are the chips' registers and constants (PORTB, B101, A0); servo9 is a servo of ours. */
const LOOKS_TAKEN = /^(?:_|[A-Z][A-Z0-9_]*$|servoA?\d+$)/;

/** A C++ name for each variable, as close to its own as possible, each different. */
function variableNames(program: BlockProgram): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const { id, name } of program.variables) {
    let stem = name
      .trim()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (stem === "") stem = "value";
    if (/^\d/.test(stem)) stem = `value_${stem}`;
    if (TAKEN.has(stem) || LOOKS_TAKEN.test(stem) || /^[ijkn]\d*$/.test(stem)) stem = `my_${stem}`;
    let unique = stem;
    for (let n = 2; used.has(unique); n++) unique = `${stem}_${n}`;
    used.add(unique);
    names.set(id, unique);
  }
  return names;
}

/** A C++ string that prints exactly `text` (which holds no control characters). */
const quote = (text: string) => `"${text.replace(/[\\"]/g, "\\$&")}"`;

export function generateSketch(program: BlockProgram, board = ""): GeneratedSketch {
  const servoLibrary = board === "board.esp32-devkit" ? "ESP32Servo" : "Servo";
  const root = program.blocks.find((block) => block.type === ROOT_BLOCK);
  const names = variableNames(program);
  /** Variables that ever hold a decimal number. */
  const decimals = new Set<string>();
  /** Pins to set up, each with the block that wanted it first. */
  const inputPins = new Map<string, string>();
  const pullupPins = new Map<string, string>();
  const outputPins = new Map<string, string>();
  const servoPins = new Map<string, string>();
  const usedVariables = new Set<string>();
  let serial = false;
  let boardLed: string | null = null;

  const field = (block: BlockNode, name: string) => block.fields?.[name];
  const word = (block: BlockNode, name: string) => String(field(block, name) ?? "");
  const variableOf = (block: BlockNode) => {
    const value = field(block, "VAR");
    const id = typeof value === "object" ? value.id : "";
    usedVariables.add(id);
    return id;
  };
  const inside = (block: BlockNode, name: string) => {
    const input = block.inputs?.[name];
    return input?.block ?? input?.shadow;
  };
  const pin = (block: BlockNode, setUp?: Map<string, string>) => {
    const name = word(block, "PIN");
    if (setUp && !setUp.has(name)) setUp.set(name, block.id);
    return name;
  };

  const value = (block: BlockNode, name: string): Expression => {
    const from = inside(block, name);
    return from ? evaluate(from) : ZERO;
  };
  const condition = (block: BlockNode, name: string): Expression => {
    const from = inside(block, name);
    return from ? evaluate(from) : truth("false", ATOM);
  };
  /** For `digitalWrite`: HIGH and LOW, as every Arduino book has it. */
  const level = (block: BlockNode): string => {
    const from = inside(block, "STATE");
    if (!from) return "LOW";
    if (from.type === "state") return word(from, "STATE") === "ON" ? "HIGH" : "LOW";
    return evaluate(from).text;
  };

  const evaluate = (block: BlockNode): Expression => {
    switch (block.type) {
      case "number":
        return literal(Number(field(block, "NUM") ?? 0));
      case "text":
        return { ...ZERO, text: quote(word(block, "TEXT")), kind: "text", binds: ATOM };
      case "state":
        return truth(word(block, "STATE") === "ON" ? "true" : "false", ATOM);
      case "compare": {
        const [sign, binds] = COMPARE[word(block, "OP")] ?? ["==", EQUAL];
        const [a, b] = [value(block, "A"), value(block, "B")];
        return truth(`${within(a, SUM)} ${sign} ${within(b, SUM)}`, binds);
      }
      case "both": {
        const and = word(block, "OP") === "AND";
        const [a, b] = [condition(block, "A"), condition(block, "B")];
        // && inside || needs no brackets, but every reader (and the compiler) is glad of them.
        return truth(
          `${within(a, EQUAL)} ${and ? "&&" : "||"} ${within(b, EQUAL)}`,
          and ? AND : OR,
        );
      }
      case "not":
        return truth(`!${within(condition(block, "A"), UNARY)}`, UNARY);
      case "pin_read":
        return truth(`digitalRead(${pin(block, inputPins)})`, ATOM);
      case "button":
        return truth(`digitalRead(${pin(block, pullupPins)}) == LOW`, EQUAL);
      case "analog_read":
        return whole(`analogRead(${pin(block)})`, ATOM, 0, 1023);
      case "arithmetic":
        return calculate(word(block, "OP"), value(block, "A"), value(block, "B"));
      case "remainder": {
        const [a, b] = [value(block, "A"), value(block, "B")];
        if (a.kind === "float" || b.kind === "float") {
          return decimal(`fmod(${a.text}, ${b.text})`, ATOM);
        }
        const most = Math.max(Math.abs(b.min), Math.abs(b.max)) - 1;
        const result = whole(
          `${within(a, PRODUCT)} % ${within(b, UNARY)}`,
          PRODUCT,
          a.min < 0 ? -most : 0,
          most,
        );
        return a.kind === "long" || b.kind === "long" ? { ...result, kind: "long" } : result;
      }
      case "map": {
        const parts = ["VALUE", "FROM1", "FROM2", "TO1", "TO2"].map((name) => value(block, name));
        return {
          ...whole(`map(${parts.map((p) => p.text).join(", ")})`, ATOM, LONG_MIN, LONG_MAX),
          kind: "long",
        };
      }
      case "random": {
        const [from, to] = [value(block, "FROM"), value(block, "TO")];
        // random(a, b) leaves b out; the block does not.
        const end = calculate("ADD", to, literal(1));
        const past = to.literal && to.kind !== "float" ? literal(to.max + 1) : end;
        return {
          ...whole(`random(${from.text}, ${past.text})`, ATOM, from.min, to.max),
          kind: "long",
        };
      }
      case "seconds":
        return decimal("millis() / 1000.0", PRODUCT);
      case "variable_get": {
        const id = variableOf(block);
        const name = names.get(id) ?? "value";
        return decimals.has(id) ? decimal(name, ATOM) : whole(name, ATOM, LONG_MIN, LONG_MAX);
      }
      default:
        return ZERO;
    }
  };

  /** The time in an input, in milliseconds. */
  const milliseconds = (block: BlockNode): string => {
    const seconds = value(block, "SECONDS");
    return seconds.literal
      ? String(Math.max(0, Math.round(Number(seconds.text) * 1000)))
      : calculate("MUL", seconds, literal(1000)).text;
  };

  type Line = readonly [text: string, block: string | null];
  const body = (first: BlockNode | undefined, depth: number, loops: number): Line[] => {
    const out: Line[] = [];
    const indent = "  ".repeat(depth);
    for (let block = first; block; block = block.next?.block) {
      const { id } = block;
      const line = (text: string) => out.push([indent + text, id]);
      const nested = (name: string, inLoop = loops) =>
        out.push(...body(inside(block!, name), depth + 1, inLoop));
      switch (block.type) {
        case "wait_seconds":
          line(`delay(${milliseconds(block)});`);
          break;
        case "wait_ms": {
          const ms = value(block, "MS");
          line(`delay(${ms.literal ? Math.max(0, Math.round(Number(ms.text))) : ms.text});`);
          break;
        }
        case "repeat": {
          const times = value(block, "TIMES");
          const count = ["i", "j", "k"][loops] ?? `n${loops - 2}`;
          const type = times.kind === "int" || times.kind === "bool" ? "int" : "long";
          line(`for (${type} ${count} = 0; ${count} < ${within(times, SUM)}; ${count}++) {`);
          nested("DO", loops + 1);
          line("}");
          break;
        }
        case "repeat_while":
          line(`while (${condition(block, "IF").text}) {`);
          nested("DO");
          line("}");
          break;
        case "if":
        case "if_else":
          line(`if (${condition(block, "IF").text}) {`);
          nested("DO");
          if (block.type === "if_else") {
            line("} else {");
            nested("ELSE");
          }
          line("}");
          break;
        case "board_led":
          boardLed ??= id;
          line(`digitalWrite(LED_BUILTIN, ${level(block)});`);
          break;
        case "pin_write":
          line(`digitalWrite(${pin(block, outputPins)}, ${level(block)});`);
          break;
        case "analog_write":
          line(`analogWrite(${pin(block)}, ${value(block, "VALUE").text});`);
          break;
        case "servo_write":
          line(`servo${pin(block, servoPins)}.write(${value(block, "ANGLE").text});`);
          break;
        case "play_note":
          line(`tone(${pin(block)}, ${word(block, "NOTE")});`);
          line(`delay(${milliseconds(block)});`);
          line(`noTone(${pin(block)});`);
          break;
        case "play_tone":
          line(`tone(${pin(block)}, ${value(block, "HZ").text});`);
          break;
        case "stop_tone":
          line(`noTone(${pin(block)});`);
          break;
        case "variable_set":
        case "variable_change": {
          const target = variableOf(block);
          const change = block.type === "variable_change";
          const number = value(block, change ? "BY" : "VALUE");
          if (number.kind === "float") decimals.add(target);
          line(`${names.get(target) ?? "value"} ${change ? "+=" : "="} ${number.text};`);
          break;
        }
        case "serial_print": {
          serial = true;
          const what = value(block, "VALUE");
          line(`Serial.${word(block, "END") === "STAY" ? "print" : "println"}(${what.text});`);
          break;
        }
        case "serial_value":
          serial = true;
          line(`Serial.print(${quote(`${word(block, "NAME")}:`)});`);
          line(`Serial.println(${value(block, "VALUE").text});`);
          break;
      }
    }
    return out;
  };

  const write = () => [
    body(root && inside(root, "START"), 1, 0),
    body(root && inside(root, "FOREVER"), 1, 0),
  ];
  // Whether a variable is decimal can depend on others: until nothing changes any more.
  let sections = write();
  for (let known = -1; known !== decimals.size;) {
    known = decimals.size;
    sections = write();
  }
  const [start = [], forever = []] = sections;

  const pinOrder = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  /** A line for each pin that is not already set up otherwise, in the order of their numbers. */
  const each = (
    pins: ReadonlyMap<string, string>,
    write: (pin: string) => string,
    ...before: ReadonlyMap<string, string>[]
  ): Line[] =>
    [...pins]
      .filter(([name]) => !before.some((others) => others.has(name)))
      .sort(([a], [b]) => pinOrder(a, b))
      .map(([name, block]) => [write(name), block]);
  const setup: Line[] = [
    ...(serial ? [["  Serial.begin(9600);", null] as const] : []),
    ...(boardLed ? [["  pinMode(LED_BUILTIN, OUTPUT);", boardLed] as const] : []),
    ...each(outputPins, (name) => `  pinMode(${name}, OUTPUT);`),
    ...each(pullupPins, (name) => `  pinMode(${name}, INPUT_PULLUP);`, outputPins),
    ...each(inputPins, (name) => `  pinMode(${name}, INPUT);`, outputPins, pullupPins),
    // The pulses for 0° and 180° in microseconds: a Pico's library would send 1000 to 2000.
    ...each(servoPins, (name) => `  servo${name}.attach(${name}, 544, 2400);`),
  ];
  const servos = each(servoPins, (name) => `Servo servo${name};`);
  const variables: Line[] = program.variables
    .filter(({ id }) => usedVariables.has(id))
    .map(({ id, name }) => {
      const own = names.get(id)!;
      const said = own === name ? "" : `  // ${name.replace(/\\/g, "/")}`;
      return [`${decimals.has(id) ? "float" : "long"} ${own} = 0;${said}`, null] as const;
    });
  const lines: Line[] = [
    ["// Made with blocks in RoboSim Studio.", null],
    ["", null],
    ...(servos.length > 0
      ? [[`#include <${servoLibrary}.h>`, null] as const, ["", null] as const]
      : []),
    ...servos,
    ...variables,
    ...(servos.length + variables.length > 0 ? [["", null] as const] : []),
    ["void setup() {", root?.id ?? null],
    ...setup,
    ...start,
    ["}", null],
    ["", null],
    ["void loop() {", root?.id ?? null],
    ...forever,
    ["}", null],
  ];
  return {
    code: `${lines.map(([text]) => text).join("\n")}\n`,
    lines: lines.map(([, id]) => id),
  };
}

/** How many blocks of a program do nothing, because they hang on nothing. */
export const looseBlocks = (program: BlockProgram): number =>
  program.blocks.filter((block) => block.type !== ROOT_BLOCK).length;
