/**
 * Arduino sketches saved with the project (ADR 032): the source files a person edits in the Code
 * panel for one board part, and the program last uploaded from them.
 *
 * The limits and file-name rules are the compile service's own (ADR 031 §2), so anything the
 * project can hold can also be compiled, and the service never has to refuse a file the editor let
 * through. A project file is untrusted input: everything here is validated like the rest of it.
 */
import { z, type Infer } from "../zod";
import { MAX_HEX_TEXT } from "./hex";

export const MAX_SKETCH_FILES = 16;
/** One file, characters. */
export const MAX_SKETCH_FILE_CHARS = 100_000;
/** All files of a sketch together, characters. */
export const MAX_SKETCH_TOTAL_CHARS = 256 * 1024;
/** Sketches per project: one per board part, as many as a project can run boards (ADR 029). */
export const MAX_SKETCHES = 8;

export const SKETCH_EXTENSIONS = ["ino", "h", "hpp", "c", "cpp"] as const;
export type SketchExtension = (typeof SKETCH_EXTENSIONS)[number];
// The compile service's rule (ADR 031 §2): a letter or digit first, at most 63 characters before
// the extension, no dots in the stem, so a name is never "..", hidden or doubly extended.
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}\.(ino|h|hpp|c|cpp)$/;
const PART_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Why a file name cannot be used, or null when it can. `others` are the sketch's other files. */
export function sketchNameProblem(name: string, others: readonly string[] = []): string | null {
  if (!NAME.test(name)) {
    return "A file name is letters, digits, '_' or '-' (starting with a letter or digit, at most 63), then .ino, .h, .hpp, .c or .cpp.";
  }
  const lower = name.toLowerCase();
  if (others.some((other) => other.toLowerCase() === lower)) {
    return `The sketch already has a file called ${name}.`;
  }
  return null;
}

/** The extension of a valid file name. */
export const sketchExtension = (name: string): SketchExtension =>
  name.slice(name.lastIndexOf(".") + 1).toLowerCase() as SketchExtension;

export const sketchFileSchema = z.strictObject({
  name: z.string().regex(NAME, "must be a sketch file name like 'Blink.ino' or 'motor.h'"),
  content: z
    .string()
    .max(MAX_SKETCH_FILE_CHARS)
    .refine((text) => !text.includes("\u0000"), "must not contain NUL characters"),
});

/** The program uploaded from a sketch: what the board runs until the next upload. */
export const sketchBuildSchema = z.strictObject({
  hex: z.string().min(1).max(MAX_HEX_TEXT),
  /** `sketchSourceKey` of the files it was compiled from ("edited since upload" when it differs). */
  source: z.string().regex(/^[0-9a-f]{16}$/, "must be a source key"),
  /** Bytes of flash the program uses. */
  bytes: z
    .number()
    .int()
    .min(0)
    .max(16 * 1024 * 1024),
});

export const sketchSchema = z
  .strictObject({
    /** The board part this sketch runs on. */
    part: z.string().regex(PART_ID, "must be a part id"),
    /** The main file (.ino, named like the sketch) first, as the Arduino IDE keeps them. */
    files: z.array(sketchFileSchema).min(1).max(MAX_SKETCH_FILES),
    build: sketchBuildSchema.optional(),
  })
  .superRefine((sketch, ctx) => {
    if (!sketch.files[0]?.name.toLowerCase().endsWith(".ino")) {
      ctx.addIssue({ code: "custom", path: ["files", 0, "name"], message: "must be a .ino file" });
    }
    const seen = new Set<string>();
    sketch.files.forEach((file, index) => {
      const lower = file.name.toLowerCase();
      if (seen.has(lower)) {
        ctx.addIssue({
          code: "custom",
          path: ["files", index, "name"],
          message: `duplicate file name "${file.name}"`,
        });
      }
      seen.add(lower);
    });
    const total = sketch.files.reduce((sum, file) => sum + file.content.length, 0);
    if (total > MAX_SKETCH_TOTAL_CHARS) {
      ctx.addIssue({
        code: "custom",
        path: ["files"],
        message: `must be at most ${MAX_SKETCH_TOTAL_CHARS} characters together`,
      });
    }
  });

export type SketchFile = Infer<typeof sketchFileSchema>;
export type SketchBuild = Infer<typeof sketchBuildSchema>;
export type Sketch = Infer<typeof sketchSchema>;

/**
 * A short fingerprint of a sketch's files (FNV-1a, 64 bit, as 16 hex digits): only to tell whether
 * the sources changed since the upload. Not a security check: the uploaded program is validated
 * like any program file before it runs.
 */
export function sketchSourceKey(files: readonly SketchFile[]): string {
  let hi = 0xcbf29ce4;
  let lo = 0x84222325;
  const add = (code: number) => {
    lo = (lo ^ code) >>> 0;
    // Multiply the 64-bit value by the FNV prime 0x100000001b3 in 32-bit halves.
    const loMul = lo * 0x1b3;
    const carry = Math.floor(loMul / 0x100000000);
    hi = (Math.imul(hi, 0x1b3) + Math.imul(lo, 0x100) + carry) >>> 0;
    lo = loMul >>> 0;
  };
  for (const file of files) {
    for (const text of [file.name, file.content]) {
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        add(code & 0xff);
        add(code >>> 8);
      }
      add(0); // separator: ("ab", "c") and ("a", "bc") differ
      add(0x1f);
    }
  }
  return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
}

/** Whether the uploaded program was compiled from the files as they are now. */
export const isBuildCurrent = (sketch: Sketch): boolean =>
  sketch.build !== undefined && sketch.build.source === sketchSourceKey(sketch.files);

/** The text of a new sketch's main file: the Arduino IDE's empty sketch. */
export const NEW_SKETCH_TEXT = `void setup() {
  // put your setup code here, to run once:

}

void loop() {
  // put your main code here, to run repeatedly:

}
`;

/** The text of a new tab: an include guard for headers, a comment for the rest. */
export function newFileText(name: string): string {
  const ext = sketchExtension(name);
  if (ext === "h" || ext === "hpp") return `#pragma once\n\n#include <Arduino.h>\n\n`;
  if (ext === "ino") return `// ${name}: more of the sketch (the IDE joins every .ino file).\n`;
  return `#include <Arduino.h>\n\n`;
}

/** A sketch name from a board's name ("Arduino Uno 1" → "Arduino_Uno_1"): the main file's stem. */
export function sketchStem(name: string): string {
  const stem = name
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^[_-]+/, "")
    .slice(0, 63);
  return stem.length > 0 ? stem : "sketch";
}

/** A new sketch for a board part: one main file with the empty sketch. */
export function createSketch(part: string, stem: string, text = NEW_SKETCH_TEXT): Sketch {
  return sketchSchema.parse({ part, files: [{ name: `${sketchStem(stem)}.ino`, content: text }] });
}
