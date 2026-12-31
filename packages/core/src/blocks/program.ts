/**
 * A program made of blocks, as a project keeps it (ADR 043 §3): the part of Blockly's saved form that
 * our blocks need. A project file is untrusted input, so every block, field and connection is checked
 * against the definitions; what passes can be drawn by the editor and turned into C++ without surprises.
 */
import {
  ROOT_BLOCK,
  blockArgs,
  blockDefinition,
  type BlockArg,
  type BlockDefinition,
} from "./definitions";

export type FieldValue = string | number | { readonly id: string };
export type BlockInput = {
  /** What fills the place while nothing is put in it. */
  readonly shadow?: BlockNode;
  readonly block?: BlockNode;
};
export type BlockNode = {
  readonly type: string;
  readonly id: string;
  /** Where a block that hangs on no other stands. */
  readonly x?: number;
  readonly y?: number;
  readonly fields?: Readonly<Record<string, FieldValue>>;
  readonly inputs?: Readonly<Record<string, BlockInput>>;
  /** The step after this one. */
  readonly next?: { readonly block: BlockNode };
};
export type BlockVariable = { readonly id: string; readonly name: string };
export type BlockProgram = {
  readonly blocks: readonly BlockNode[];
  readonly variables: readonly BlockVariable[];
};

export const MAX_BLOCKS = 500;
export const MAX_BLOCK_VARIABLES = 50;
export const MAX_BLOCK_NAME = 40;
export const MAX_BLOCK_TEXT = 200;
const MAX_POSITION = 1e6;

/** A pin as a sketch writes it. Which ones a board has is the editor's and the compiler's business. */
const PIN = /^(?:\d{1,2}|A\d{1,2})$/;

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const isId = (value: unknown): value is string => isText(value, 64) && value !== "";
const isPosition = (value: unknown) =>
  value === undefined || (Number.isFinite(value) && Math.abs(value as number) <= MAX_POSITION);

class Problem extends Error {}
const refuse = (why: string): never => {
  throw new Problem(why);
};
function onlyKeys(value: Json, keys: readonly string[], what: string): void {
  const other = Object.keys(value).find((key) => !keys.includes(key));
  if (other !== undefined) refuse(`${what} has an unknown entry "${other.slice(0, 40)}"`);
}

function checkField(arg: BlockArg, value: unknown, variables: ReadonlySet<string>): boolean {
  switch (arg.type) {
    case "field_dropdown":
      return arg.options.some(([, meaning]) => meaning === value);
    case "field_number":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= (arg.min ?? -Infinity) &&
        value <= (arg.max ?? Infinity)
      );
    case "field_input":
      return isText(value, MAX_BLOCK_TEXT);
    case "field_pin":
      return typeof value === "string" && PIN.test(value);
    case "field_variable":
      return (
        isObject(value) &&
        Object.keys(value).length === 1 &&
        typeof value.id === "string" &&
        variables.has(value.id)
      );
    default:
      return false;
  }
}

/** Why `value` is no block program, or null. */
export function blockProgramProblem(value: unknown): string | null {
  const ids = new Set<string>();
  const variables = new Set<string>();

  const checkBlock = (raw: unknown, top: boolean): BlockDefinition => {
    if (!isObject(raw)) return refuse("a block must be an object");
    onlyKeys(raw, ["type", "id", "x", "y", "fields", "inputs", "next"], "a block");
    const definition = typeof raw.type === "string" ? blockDefinition(raw.type) : undefined;
    if (!definition) return refuse(`unknown block "${String(raw.type).slice(0, 40)}"`);
    const { type } = definition;
    if (!isId(raw.id) || ids.has(raw.id)) return refuse(`a "${type}" block without its own id`);
    ids.add(raw.id);
    // Counted before going deeper: this also bounds how deep blocks can be nested.
    if (ids.size > MAX_BLOCKS) refuse(`more than ${MAX_BLOCKS} blocks`);
    if (!isPosition(raw.x) || !isPosition(raw.y)) refuse(`"${type}" has no valid position`);
    if (type === ROOT_BLOCK && !top) refuse("the program block is inside another one");

    const args = blockArgs(definition);
    const fields = raw.fields ?? {};
    const inputs = raw.inputs ?? {};
    if (!isObject(fields) || !isObject(inputs)) return refuse(`"${type}" is damaged`);
    const named = (kind: "field" | "input") =>
      args.filter((arg) => arg.type.startsWith(kind)).map((arg) => arg.name);
    onlyKeys(fields, named("field"), `"${type}"`);
    onlyKeys(inputs, named("input"), `"${type}"`);
    for (const arg of args) {
      if (arg.type.startsWith("field")) {
        if (!checkField(arg, fields[arg.name], variables))
          refuse(`"${type}": ${arg.name} is wrong`);
        continue;
      }
      const input = inputs[arg.name];
      if (input === undefined) continue;
      if (!isObject(input)) return refuse(`"${type}": ${arg.name} is damaged`);
      onlyKeys(input, ["shadow", "block"], `"${type}": ${arg.name}`);
      for (const inside of [input.shadow, input.block]) {
        if (inside === undefined) continue;
        const { output } = checkBlock(inside, false);
        const fits =
          arg.type === "input_value"
            ? output !== undefined && arg.check.includes(output)
            : output === undefined;
        if (!fits) refuse(`"${type}": a block that does not fit in ${arg.name}`);
      }
    }
    if (raw.next !== undefined) {
      if (definition.output || type === ROOT_BLOCK) refuse(`nothing can follow "${type}"`);
      if (!isObject(raw.next)) return refuse(`"${type}" is damaged`);
      onlyKeys(raw.next, ["block"], `"${type}": next`);
      if (checkBlock(raw.next.block, false).output) refuse(`a value follows "${type}"`);
    }
    return definition;
  };

  try {
    if (!isObject(value)) return "must be an object";
    onlyKeys(value, ["blocks", "variables"], "the program");
    if (!Array.isArray(value.blocks) || !Array.isArray(value.variables)) return "is damaged";
    if (value.variables.length > MAX_BLOCK_VARIABLES) {
      return `more than ${MAX_BLOCK_VARIABLES} variables`;
    }
    const names = new Set<string>();
    for (const variable of value.variables as unknown[]) {
      if (!isObject(variable)) return "a variable must be an object";
      onlyKeys(variable, ["id", "name"], "a variable");
      const { id, name } = variable;
      if (!isId(id) || variables.has(id)) return "a variable without its own id";
      if (!isText(name, MAX_BLOCK_NAME) || name.trim() === "") return "a variable without a name";
      if (names.has(name.toLowerCase())) return `two variables called "${name}"`;
      variables.add(id);
      names.add(name.toLowerCase());
    }
    let roots = 0;
    for (const block of value.blocks as unknown[]) {
      if (checkBlock(block, true).type === ROOT_BLOCK) roots++;
    }
    return roots === 1 ? null : `${roots} program blocks instead of one`;
  } catch (error) {
    if (error instanceof Problem) return error.message;
    throw error;
  }
}

export const isBlockProgram = (value: unknown): value is BlockProgram =>
  blockProgramProblem(value) === null;

const led = (id: string, state: "ON" | "OFF", next: BlockNode): BlockNode => ({
  type: "board_led",
  id,
  inputs: { STATE: { shadow: { type: "state", id: `${id}-state`, fields: { STATE: state } } } },
  next: { block: next },
});
const wait = (id: string, next?: BlockNode): BlockNode => ({
  type: "wait_seconds",
  id,
  inputs: { SECONDS: { shadow: { type: "number", id: `${id}-time`, fields: { NUM: 0.5 } } } },
  ...(next ? { next: { block: next } } : {}),
});

/** What a new block program begins with: the LED on the board blinks. */
export const NEW_BLOCK_PROGRAM: BlockProgram = {
  blocks: [
    {
      type: ROOT_BLOCK,
      id: "program",
      x: 24,
      y: 24,
      inputs: {
        FOREVER: {
          block: led("led-on", "ON", wait("wait-1", led("led-off", "OFF", wait("wait-2")))),
        },
      },
    },
  ],
  variables: [],
};
