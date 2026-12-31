/** For tests only: block programs written in a few words. */
import { ROOT_BLOCK, blockArgs, blockDefinition } from "./definitions";
import type { BlockInput, BlockNode, BlockProgram, FieldValue } from "./program";

let ids = 0;
/** A block; a block given for a field's name goes into that input. */
export function b(type: string, given: Record<string, FieldValue | BlockNode> = {}): BlockNode {
  const fields: Record<string, FieldValue> = {};
  const inputs: Record<string, BlockInput> = {};
  for (const arg of blockArgs(blockDefinition(type)!)) {
    const value = given[arg.name];
    if (arg.type.startsWith("input")) {
      if (value !== undefined) inputs[arg.name] = { block: value as BlockNode };
    } else if (value !== undefined) fields[arg.name] = value as FieldValue;
    else if (arg.type === "field_dropdown") fields[arg.name] = arg.options[0]![1];
    else if (arg.type === "field_number" || arg.type === "field_pin") fields[arg.name] = arg.value;
    else if (arg.type === "field_input") fields[arg.name] = arg.text;
  }
  return { type, id: `b${++ids}`, fields, inputs };
}
export const n = (value: number) => b("number", { NUM: value });
export const on = (state = "ON") => b("state", { STATE: state });
export const v = (id: string) => b("variable_get", { VAR: { id } });
export const calc = (A: BlockNode, OP: string, B: BlockNode) => b("arithmetic", { A, OP, B });
export const read = (PIN = "A0") => b("analog_read", { PIN });
/** Steps one after the other. */
export const chain = (...steps: BlockNode[]): BlockNode =>
  steps.reduceRight((next, step) => ({ ...step, next: { block: next } }));
export const program = (
  forever: BlockNode[],
  start: BlockNode[] = [],
  variables: Record<string, string> = {},
): BlockProgram => ({
  blocks: [
    b(ROOT_BLOCK, {
      ...(start.length ? { START: chain(...start) } : {}),
      ...(forever.length ? { FOREVER: chain(...forever) } : {}),
    }),
  ],
  variables: Object.entries(variables).map(([id, name]) => ({ id, name })),
});
