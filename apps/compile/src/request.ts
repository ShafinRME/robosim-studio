// POST /compile body: checked as untrusted input before anything touches the disk (ADR 031 §2).
// Faults are plain sentences, shown to the user as they are.

/** The ESP32 is a WebAssembly module in the browser (ADR 045); every other board runs Intel HEX. */
export const WASM_BOARD = "esp32-devkit";

/** Boards the service compiles for: our board-file id → arduino-cli FQBN. */
export const BOARDS: Readonly<Record<string, string>> = {
  "arduino-uno": "arduino:avr:uno",
  "arduino-nano": "arduino:avr:nano:cpu=atmega328",
  "arduino-mega-2560": "arduino:avr:mega:cpu=atmega2560",
  // The image builds its core for exactly this name (Dockerfile, PICO_FQBN).
  "raspberry-pi-pico": "rp2040:rp2040:rpipico:freq=125",
  // Our own core (apps/compile/esp32).
  [WASM_BOARD]: "robosim:esp32:devkit",
};

export const LIMITS = {
  /** Whole request body, bytes (JSON escaping makes it larger than the sources). */
  bodyBytes: 512 * 1024,
  files: 16,
  /** One file, characters. */
  fileChars: 100_000,
  /** All files together, characters. */
  totalChars: 256 * 1024,
} as const;

const EXTENSIONS = ["ino", "h", "hpp", "c", "cpp"] as const;
// Arduino sketch rules (a name starts with a letter or digit, at most 63 characters), kept narrow:
// no dots in the stem, so a name can never be "..", hidden, or carry a second extension.
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}\.(ino|h|hpp|c|cpp)$/;

export interface SketchFile {
  readonly name: string;
  readonly content: string;
}

export interface CompileRequest {
  readonly board: string;
  readonly fqbn: string;
  /** The first file is the main `.ino`; the sketch folder is named after it. */
  readonly files: readonly SketchFile[];
}

export class RequestError extends Error {
  override readonly name = "RequestError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[], where: string): void {
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new RequestError(`${where} has an unknown field "${key}".`);
  }
}

export function parseCompileRequest(body: unknown): CompileRequest {
  if (!isRecord(body)) throw new RequestError("The request must be a JSON object.");
  onlyKeys(body, ["board", "files"], "The request");

  const board = body.board;
  if (typeof board !== "string") throw new RequestError('"board" must be a board id.');
  const fqbn = Object.hasOwn(BOARDS, board) ? BOARDS[board] : undefined;
  if (fqbn === undefined) {
    throw new RequestError(
      `The board "${board.slice(0, 40)}" is not supported. Supported: ${Object.keys(BOARDS).join(", ")}.`,
    );
  }

  const files = body.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new RequestError('"files" must be a list with at least the main .ino file.');
  }
  if (files.length > LIMITS.files) {
    throw new RequestError(`A sketch may have at most ${LIMITS.files} files.`);
  }

  const seen = new Set<string>();
  let total = 0;
  const out: SketchFile[] = [];
  files.forEach((file: unknown, index) => {
    if (!isRecord(file)) throw new RequestError(`File ${index + 1} must be an object.`);
    onlyKeys(file, ["name", "content"], `File ${index + 1}`);
    const { name, content } = file;
    if (typeof name !== "string" || !NAME.test(name)) {
      throw new RequestError(
        `File ${index + 1} has the name "${String(name).slice(0, 70)}". A file name starts with a ` +
          `letter or digit, uses only letters, digits, "_" and "-", and ends in ` +
          `${EXTENSIONS.map((e) => "." + e).join(", ")}.`,
      );
    }
    if (index === 0 && !name.endsWith(".ino")) {
      throw new RequestError(
        `The first file is the main sketch and must end in .ino, not ${name}.`,
      );
    }
    const key = name.toLowerCase();
    if (seen.has(key)) throw new RequestError(`The file name ${name} is used twice.`);
    seen.add(key);
    if (typeof content !== "string") throw new RequestError(`${name}: the content must be text.`);
    if (content.length > LIMITS.fileChars) {
      throw new RequestError(`${name} is longer than ${LIMITS.fileChars} characters.`);
    }
    if (content.includes("\u0000")) throw new RequestError(`${name} contains a NUL character.`);
    total += content.length;
    out.push({ name, content });
  });
  if (total > LIMITS.totalChars) {
    throw new RequestError(`The sketch is longer than ${LIMITS.totalChars} characters in all.`);
  }
  return { board, fqbn, files: out };
}

/** The sketch folder name arduino-cli needs: the main file's name without `.ino`. */
export function sketchName(request: CompileRequest): string {
  const main = request.files[0];
  if (main === undefined) throw new RequestError("The sketch has no main file.");
  return main.name.slice(0, -".ino".length);
}
