/**
 * Arduino C++ for CodeMirror (ADR 032 §1): the C++ grammar, plus the Arduino API marked as
 * Arduino (functions, constants, types) and completed with a short explanation of each word.
 */
import {
  autocompletion,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { cpp } from "@codemirror/lang-cpp";
import { syntaxTree } from "@codemirror/language";
import type { Extension, Range } from "@codemirror/state";
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from "@codemirror/view";
import { ARDUINO_WORDS, ARDUINO_WORD_NAMES, SERIAL_MEMBERS, type ArduinoWord } from "@robosim/core";

const MARKS = {
  function: Decoration.mark({ class: "cm-arduino-function" }),
  constant: Decoration.mark({ class: "cm-arduino-constant" }),
  type: Decoration.mark({ class: "cm-arduino-type" }),
  object: Decoration.mark({ class: "cm-arduino-type" }),
} as const;

/** Arduino words in the visible part of the document (comments and strings are not identifiers). */
function arduinoMarks(view: EditorView): DecorationSet {
  const marks: Range<Decoration>[] = [];
  const tree = syntaxTree(view.state);
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== "Identifier" && node.name !== "TypeIdentifier") return;
        const word = ARDUINO_WORD_NAMES.get(view.state.doc.sliceString(node.from, node.to));
        if (word) marks.push(MARKS[word.kind].range(node.from, node.to));
      },
    });
  }
  return Decoration.set(marks, true);
}

const arduinoHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = arduinoMarks(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = arduinoMarks(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/**
 * "digitalWrite(pin, value)" → "digitalWrite(${pin}, ${value})${}": Tab moves between the fields,
 * and from the last one to after the closing bracket.
 */
export function snippetOf(signature: string): string {
  const open = signature.indexOf("(");
  const params = signature
    .slice(open + 1, -1)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return `${signature.slice(0, open)}(${params.map((p) => `\${${p}}`).join(", ")})\${}`;
}

const TYPES: Record<ArduinoWord["kind"], string> = {
  function: "function",
  constant: "constant",
  type: "type",
  object: "variable",
};

function completionOf(word: ArduinoWord): Completion {
  const base: Completion = {
    label: word.name,
    type: TYPES[word.kind],
    detail: word.kind === "function" ? word.signature.slice(word.name.length) : word.kind,
    info: word.doc,
    boost: word.kind === "function" ? 1 : 0,
  };
  return word.kind === "function" ? snippetCompletion(snippetOf(word.signature), base) : base;
}

const C_KEYWORDS = [
  "if",
  "else",
  "for",
  "while",
  "do",
  "switch",
  "case",
  "default",
  "break",
  "continue",
  "return",
  "int",
  "long",
  "unsigned",
  "short",
  "float",
  "double",
  "char",
  "bool",
  "void",
  "const",
  "static",
  "volatile",
  "struct",
  "enum",
  "class",
  "true",
  "false",
  "sizeof",
];

const WORDS: readonly Completion[] = [
  ...ARDUINO_WORDS.map(completionOf),
  ...C_KEYWORDS.map((label) => ({ label, type: "keyword", boost: -1 })),
];
const MEMBERS: readonly Completion[] = SERIAL_MEMBERS.map(completionOf);

/** Completes Arduino words, C++ keywords, and Serial's members after `Serial.`. */
export function arduinoCompletions(context: CompletionContext): CompletionResult | null {
  const member = context.matchBefore(/\bSerial\.\w*$/);
  if (member) {
    return { from: member.from + "Serial.".length, options: MEMBERS, validFor: /^\w*$/ };
  }
  const word = context.matchBefore(/\w+$/);
  if (!word && !context.explicit) return null;
  // Not inside comments and strings.
  const node = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (/Comment|String/.test(node.name)) return null;
  return { from: word?.from ?? context.pos, options: WORDS, validFor: /^\w*$/ };
}

/** Everything the editor needs to read and write Arduino C++. */
export function arduinoLanguage(): Extension {
  return [
    cpp(),
    arduinoHighlight,
    autocompletion({ override: [arduinoCompletions], icons: false, maxRenderedOptions: 40 }),
  ];
}
