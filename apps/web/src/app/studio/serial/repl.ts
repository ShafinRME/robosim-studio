/**
 * Typing at MicroPython's prompt from a one-line box (ADR 041 §6). At `>>> ` a line is sent as it is.
 * In a block MicroPython has already indented the next line (`...     `), so what a person types there
 * is fitted to it: their own indentation replaces it, `else:` and the like go one step back, and an
 * empty line ends the block at once. Anywhere else (`input("Name? ")`) the text goes unchanged.
 */

/** Interrupts the running program, as Ctrl+C in a terminal. */
export const INTERRUPT = "\u0003";
/** Stops whatever runs, then restarts MicroPython (Ctrl+D at the prompt): main.py runs again. */
export const SOFT_REBOOT = "\u0003\u0003\u0004";

const PROMPT = /^(?:>>> |\.\.\. )( *)$/;
const ONE_BACK = /^(?:else|elif|except|finally)\b/;
const INDENT = 4;

/** Backspace takes back one step of indentation at a time. */
const unindent = (spaces: number) => "\b".repeat(Math.ceil(spaces / INDENT));

/** What to send for `typed`, with `line` being the unfinished last line on the screen. */
export function replKeys(line: string, typed: string): string {
  const given = PROMPT.exec(line)?.[1]?.length ?? 0;
  if (given === 0) return `${typed}\r`;
  if (typed.trim() === "") return `${unindent(given)}\r`;
  if (typed.startsWith(" ")) return `${unindent(given)}${typed}\r`;
  return `${ONE_BACK.test(typed) ? unindent(INDENT) : ""}${typed}\r`;
}
