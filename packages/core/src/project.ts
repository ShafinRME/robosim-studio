/**
 * Project files (ADR 004).
 *
 * A project is what every lab edits: its name, its lab and the parts placed on the canvas. Projects
 * are stored and imported as JSON, so anything read back is untrusted: it is size-checked, parsed,
 * migrated to the current format version and validated with a strict Zod schema before use.
 */
import { z, type Infer, type ZodError } from "./zod";

import { LABS, type LabId } from "./labs";
import { splitWireAt } from "./schematic/wires";
import { MAX_SKETCHES, isPythonSketch, sketchSchema } from "./mcu/sketch";

export const PROJECT_FORMAT = "robosim-project";
/** Current project format version. Bump it together with a migration in `PROJECT_MIGRATIONS`. */
export const PROJECT_VERSION = 12;
/** Project files larger than this are refused before parsing. */
export const MAX_PROJECT_CHARS = 5_000_000;
export const MAX_PROJECT_PARTS = 2_000;
export const MAX_PART_PROPS = 64;
export const MAX_NAME_CHARS = 100;
/** Longest project notes (v8, ADR 026 §6): plain text, never rendered as HTML. */
export const MAX_NOTES_CHARS = 4_000;
/** Canvas coordinates are limited to ±this many units (schematic: mils, ADR 008). */
export const MAX_COORDINATE = 1_000_000;
/** Wires and net labels (ADR 009). */
export const MAX_PROJECT_WIRES = 4_000;
export const MAX_WIRE_POINTS = 64;
export const MAX_PROJECT_LABELS = 2_000;
/** Wire corners and label points sit on the 50-mil fine grid (pins are on the 100-mil grid). */
export const WIRE_GRID = 50;
const MAX_TEXT_PROP_CHARS = 1_000;
const MAX_REPORTED_ISSUES = 10;

const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "must be 1–64 letters, digits, '-' or '_'");
// Bounded, unambiguous pattern: lower-case words joined by single '.' or '-' (no ReDoS).
const partTypeSchema = z
  .string()
  .max(64)
  .regex(
    /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/,
    "must be a part type like 'resistor' or 'sensor.ultrasonic'",
  );
// Keys that could reach an object's prototype are refused outright.
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);
export const propKeySchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/, "must be a property name")
  .refine((key) => !FORBIDDEN_KEYS.has(key), "is a reserved name");
export const propValueSchema = z.union([
  z.number().min(-1e15).max(1e15),
  z.string().max(MAX_TEXT_PROP_CHARS),
  z.boolean(),
]);
export const coordinateSchema = z.number().min(-MAX_COORDINATE).max(MAX_COORDINATE);
const LAB_IDS = LABS.map((lab) => lab.id) as [LabId, ...LabId[]];

/** Breadboard holes, part placements and jumper ends sit on the 100-mil pitch (ADR 021). */
export const BREADBOARD_PITCH = 100;
export const MAX_BOARDS = 8;
export const MAX_JUMPERS = 4_000;
export const BOARD_SIZES = ["half", "full"] as const;
export const JUMPER_COLORS = [
  "red",
  "black",
  "blue",
  "green",
  "yellow",
  "orange",
  "white",
  "purple",
] as const;
const pitchCoordinate = coordinateSchema
  .int()
  .refine((v) => v % BREADBOARD_PITCH === 0, `must be on the ${BREADBOARD_PITCH}-mil pitch`);
const quarterTurn = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);
/** Where a part sits on the breadboard (v6, ADR 021): its footprint origin and rotation. */
export const boardPlacementSchema = z.strictObject({
  x: pitchCoordinate,
  y: pitchCoordinate,
  rotation: quarterTurn,
});
export const boardSchema = z.strictObject({
  id: idSchema,
  size: z.enum(BOARD_SIZES),
  x: pitchCoordinate,
  y: pitchCoordinate,
});
export const jumperSchema = z
  .strictObject({
    id: idSchema,
    a: z.tuple([pitchCoordinate, pitchCoordinate]),
    b: z.tuple([pitchCoordinate, pitchCoordinate]),
    color: z.enum(JUMPER_COLORS),
  })
  .refine((j) => j.a[0] !== j.b[0] || j.a[1] !== j.b[1], "must join two different holes");
export const breadboardSchema = z.strictObject({
  boards: z.array(boardSchema).max(MAX_BOARDS),
  jumpers: z.array(jumperSchema).max(MAX_JUMPERS),
});

/** An on-canvas control stays within this many mils of its part. */
export const MAX_CONTROL_OFFSET = 5000;
const controlOffsetSchema = z.number().int().min(-MAX_CONTROL_OFFSET).max(MAX_CONTROL_OFFSET);

export const partSchema = z.strictObject({
  id: idSchema,
  type: partTypeSchema,
  name: z.string().max(MAX_NAME_CHARS),
  x: coordinateSchema,
  y: coordinateSchema,
  /** Degrees clockwise, 0 ≤ rotation < 360 (the schematic uses multiples of 90). */
  rotation: z.number().min(0).lt(360),
  /** Mirrored about the symbol's vertical axis; applied before the rotation (ADR 008). */
  flip: z.boolean(),
  /**
   * Where the user dragged the part's on-canvas control to, in mils from its usual place under the
   * symbol (v5, Day 23). Absent: the usual place.
   */
  controlOffset: z.strictObject({ x: controlOffsetSchema, y: controlOffsetSchema }).optional(),
  /** Where it sits on the breadboard (v6, ADR 021). Absent: not on the breadboard. */
  board: boardPlacementSchema.optional(),
  props: z
    .record(propKeySchema, propValueSchema)
    .refine((props) => Object.keys(props).length <= MAX_PART_PROPS, {
      message: `must have at most ${MAX_PART_PROPS} properties`,
    }),
});

const gridCoordinate = coordinateSchema
  .int()
  .refine((v) => v % WIRE_GRID === 0, `must be on the ${WIRE_GRID}-mil grid`);

/**
 * Colours a schematic wire may have (v7, ADR 023 §2): for the reader only, never for connectivity.
 * No black or white: one of them disappears on each canvas theme.
 */
export const WIRE_COLORS = ["red", "orange", "yellow", "green", "blue", "purple"] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

/** A wire: an orthogonal polyline on the fine grid (ADR 009). */
export const wireSchema = z
  .strictObject({
    id: idSchema,
    /** Absent: the theme's usual wire colour. */
    color: z.enum(WIRE_COLORS).optional(),
    points: z
      .array(z.tuple([gridCoordinate, gridCoordinate]))
      .min(2)
      .max(MAX_WIRE_POINTS),
  })
  .superRefine((wire, ctx) => {
    wire.points.forEach((point, i) => {
      const next = wire.points[i + 1];
      if (!next) return;
      const [x1, y1] = point;
      const [x2, y2] = next;
      if (x1 === x2 && y1 === y2) {
        ctx.addIssue({
          code: "custom",
          path: ["points", i + 1],
          message: "repeats the point before",
        });
      } else if (x1 !== x2 && y1 !== y2) {
        ctx.addIssue({
          code: "custom",
          path: ["points", i + 1],
          message: "must continue horizontally or vertically",
        });
      }
    });
  });

/** A net label: a name attached at one grid point (ADR 009; names as in ADR 007). */
export const netLabelSchema = z.strictObject({
  id: idSchema,
  x: gridCoordinate,
  y: gridCoordinate,
  name: z.string().regex(/^[A-Za-z0-9_+.-]{1,32}$/, "must be 1–32 letters, digits or '_+.-'"),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
});

export const projectSchema = z
  .strictObject({
    format: z.literal(PROJECT_FORMAT),
    version: z.literal(PROJECT_VERSION),
    id: idSchema,
    name: z.string().trim().min(1).max(MAX_NAME_CHARS),
    lab: z.enum(LAB_IDS).nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    parts: z.array(partSchema).max(MAX_PROJECT_PARTS),
    wires: z.array(wireSchema).max(MAX_PROJECT_WIRES),
    labels: z.array(netLabelSchema).max(MAX_PROJECT_LABELS),
    /** The breadboard view (v6, ADR 021). Absent: one empty half-size board. */
    breadboard: breadboardSchema.optional(),
    /** Notes about the project (v8, ADR 026 §6): plain text. Absent: none. */
    notes: z.string().max(MAX_NOTES_CHARS).optional(),
    /** Arduino sketches (v9, ADR 032) and Python files (v10, ADR 041), one set per board part. */
    sketches: z.array(sketchSchema).max(MAX_SKETCHES).optional(),
  })
  .superRefine((project, ctx) => {
    // Ids are unique across parts, wires, labels, boards and jumpers: a selection can hold any.
    const seen = new Set<string>();
    const check = (path: (string | number)[], id: string) => {
      if (seen.has(id)) ctx.addIssue({ code: "custom", path, message: `duplicate id "${id}"` });
      seen.add(id);
    };
    for (const key of ["parts", "wires", "labels"] as const) {
      project[key].forEach((item, index) => check([key, index, "id"], item.id));
    }
    for (const key of ["boards", "jumpers"] as const) {
      project.breadboard?.[key].forEach((item, index) =>
        check(["breadboard", key, index, "id"], item.id),
      );
    }
    // One sketch per board part, and on a Pico one set of Python files beside it.
    const programs = new Set<string>();
    project.sketches?.forEach((sketch, index) => {
      const program = `${isPythonSketch(sketch) ? "python" : "sketch"} ${sketch.part}`;
      if (programs.has(program)) {
        ctx.addIssue({
          code: "custom",
          path: ["sketches", index, "part"],
          message: `second sketch for part "${sketch.part}"`,
        });
      }
      programs.add(program);
    });
  });

export type PartValue = Infer<typeof propValueSchema>;
export type Part = Infer<typeof partSchema>;
export type Wire = Infer<typeof wireSchema>;
export type WirePoint = Wire["points"][number];
export type NetLabel = Infer<typeof netLabelSchema>;
export type BoardPlacement = Infer<typeof boardPlacementSchema>;
export type Board = Infer<typeof boardSchema>;
export type Jumper = Infer<typeof jumperSchema>;
export type JumperColor = (typeof JUMPER_COLORS)[number];
export type Breadboard = Infer<typeof breadboardSchema>;
export type Project = Infer<typeof projectSchema>;

/** Upgrades raw project data from format version `n` to `n + 1`. Must be pure. */
export type ProjectMigration = (data: Record<string, unknown>) => Record<string, unknown>;
/** Migration from each old version (key) to the next one. */
export const PROJECT_MIGRATIONS: Readonly<Record<number, ProjectMigration>> = {
  /** v2 (Day 12, ADR 008): parts can be mirrored — every existing part gets `flip: false`. */
  1: (data) => ({
    ...data,
    parts: Array.isArray(data.parts)
      ? data.parts.map((part: unknown) =>
          typeof part === "object" && part !== null && !Array.isArray(part)
            ? { ...part, flip: (part as { flip?: unknown }).flip ?? false }
            : part,
        )
      : data.parts,
  }),
  /** v3 (Day 13, ADR 009): wires and net labels — a v2 project has none yet. */
  2: (data) => ({ ...data, wires: data.wires ?? [], labels: data.labels ?? [] }),
  /**
   * v4 (Day 22, ADR 009 amended): wires join only at their ends. A v3 wire end on the middle of
   * another wire was a T-joint, so that wire is cut there and the project stays connected the same.
   */
  3: (data) => ({ ...data, wires: splitAtWireEnds(data) }),
  /** v5 (Day 23): a part may carry `controlOffset`; a v4 project has none, so nothing changes. */
  4: (data) => data,
  /** v6 (Day 25, ADR 021): breadboard placements and boards; a v5 project has none. */
  5: (data) => data,
  /** v7 (Day 27, ADR 023): a wire may carry `color`; a v6 project has none. */
  6: (data) => data,
  /** v8 (Day 30, ADR 026): a project may carry `notes`; a v7 project has none. */
  7: (data) => data,
  /** v9 (Day 37, ADR 032): a project may carry `sketches`; a v8 project has none. */
  8: (data) => data,
  /** v10 (Day 46, ADR 041): a sketch may be Python files; a v9 project has none. */
  9: (data) => data,
  /** v11 (Day 47, ADR 042): a Pico may have both a sketch and Python files; before, one of them. */
  10: (data) => data,
  /** v12 (Day 48, ADR 043): a sketch may be made of `blocks`; a v11 project has none. */
  11: (data) => data,
};

type RawWire = { id: string; points: [number, number][] };
const isPoint = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number");
const isRawWire = (w: unknown): w is RawWire =>
  typeof w === "object" &&
  w !== null &&
  typeof (w as { id?: unknown }).id === "string" &&
  Array.isArray((w as { points?: unknown }).points) &&
  (w as { points: unknown[] }).points.length >= 2 &&
  (w as { points: unknown[] }).points.every(isPoint);

/** Migration 3 → 4: cuts every wire at the points where another wire ends on its middle. */
function splitAtWireEnds(data: Record<string, unknown>): unknown {
  const raw = data.wires;
  // Anything unexpected is left as it is; validation reports it after the migration.
  if (!Array.isArray(raw) || !raw.every(isRawWire) || raw.length > MAX_PROJECT_WIRES) return raw;
  const taken = new Set<string>();
  for (const list of [data.parts, raw, data.labels]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = (item as { id?: unknown } | null)?.id;
      if (typeof id === "string") taken.add(id);
    }
  }
  const fresh = (base: string) => {
    for (let n = 2; ; n++) {
      const id = `${base.slice(0, 56)}-${n}`;
      if (!taken.has(id)) {
        taken.add(id);
        return id;
      }
    }
  };
  const ends: [number, number][] = [];
  const seen = new Set<string>();
  for (const wire of raw) {
    for (const end of [wire.points[0], wire.points[wire.points.length - 1]] as [number, number][]) {
      const k = `${end[0]},${end[1]}`;
      if (!seen.has(k)) {
        seen.add(k);
        ends.push(end);
      }
    }
  }
  const wires: RawWire[] = raw.map((w) => ({ ...w, points: w.points.map(([x, y]) => [x, y]) }));
  for (const end of ends) {
    for (let w = 0; w < wires.length && wires.length <= MAX_PROJECT_WIRES; w++) {
      const wire = wires[w] as RawWire;
      const halves = splitWireAt(wire.points, end);
      if (!halves) continue;
      wire.points = halves[0];
      wires.splice(w + 1, 0, { ...wire, id: fresh(wire.id), points: halves[1] });
    }
  }
  return wires;
}

export type ProjectRejection =
  "too-large" | "corrupt" | "not-a-project" | "newer-version" | "migration-failed" | "invalid";

export type ProjectLoadResult =
  | { ok: true; project: Project; /** Version the data was stored in. */ fromVersion: number }
  | { ok: false; reason: ProjectRejection; issues: string[] };

const reject = (reason: ProjectRejection, ...issues: string[]): ProjectLoadResult => ({
  ok: false,
  reason,
  issues,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type MigrationResult =
  | { ok: true; data: Record<string, unknown>; fromVersion: number }
  | { ok: false; reason: "not-a-project" | "newer-version" | "migration-failed"; issue: string };

/**
 * Runs the migration chain on raw data up to `target`. Data from a newer version is refused: the
 * studio never guesses what a future format means.
 */
export function migrateProjectData(
  data: unknown,
  migrations: Readonly<Record<number, ProjectMigration>> = PROJECT_MIGRATIONS,
  target: number = PROJECT_VERSION,
): MigrationResult {
  if (!isRecord(data) || data.format !== PROJECT_FORMAT) {
    return { ok: false, reason: "not-a-project", issue: "not a RoboSim Studio project" };
  }
  const fromVersion = data.version;
  if (typeof fromVersion !== "number" || !Number.isInteger(fromVersion) || fromVersion < 1) {
    return { ok: false, reason: "not-a-project", issue: "version: must be a whole number ≥ 1" };
  }
  if (fromVersion > target) {
    return {
      ok: false,
      reason: "newer-version",
      issue: `made with a newer version of RoboSim Studio (format ${fromVersion}, this one reads up to ${target})`,
    };
  }
  let current = data;
  for (let version = fromVersion; version < target; version++) {
    const migrate = migrations[version];
    if (!migrate) {
      return {
        ok: false,
        reason: "migration-failed",
        issue: `no migration from version ${version}`,
      };
    }
    try {
      const next = migrate(current);
      if (!isRecord(next)) throw new Error("migration did not return an object");
      current = { ...next, format: PROJECT_FORMAT, version: version + 1 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        reason: "migration-failed",
        issue: `migration ${version} → ${version + 1} failed: ${message}`,
      };
    }
  }
  return { ok: true, data: current, fromVersion };
}

function describeIssues(error: ZodError): string[] {
  return error.issues
    .slice(0, MAX_REPORTED_ISSUES)
    .map((issue) => `${issue.path.length ? issue.path.join(".") : "(project)"}: ${issue.message}`);
}

/** Migrates and validates already-parsed project data (e.g. from storage). */
export function loadProject(
  data: unknown,
  migrations: Readonly<Record<number, ProjectMigration>> = PROJECT_MIGRATIONS,
): ProjectLoadResult {
  const migrated = migrateProjectData(data, migrations);
  if (!migrated.ok) return reject(migrated.reason, migrated.issue);
  const parsed = projectSchema.safeParse(migrated.data);
  if (!parsed.success) return reject("invalid", ...describeIssues(parsed.error));
  return { ok: true, project: parsed.data, fromVersion: migrated.fromVersion };
}

/** Checks, parses, migrates and validates a project file's text. */
export function parseProject(
  text: string,
  migrations: Readonly<Record<number, ProjectMigration>> = PROJECT_MIGRATIONS,
): ProjectLoadResult {
  if (text.length > MAX_PROJECT_CHARS) {
    return reject("too-large", `larger than ${MAX_PROJECT_CHARS.toLocaleString("en")} characters`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return reject("corrupt", "not valid JSON");
  }
  return loadProject(data, migrations);
}

/** Project file text (pretty-printed, so files diff well in version control). */
export function serializeProject(project: Project): string {
  return `${JSON.stringify(project, null, 2)}\n`;
}

/** A random id for projects and parts (not a secret). */
export function newId(random: () => number = Math.random): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
  if (uuid) return uuid;
  let id = "";
  for (let i = 0; i < 20; i++) id += Math.floor(random() * 36).toString(36);
  return id;
}

/** A new, empty project in the current format. */
export function createProject(options: {
  name: string;
  lab?: LabId | null;
  id?: string;
  now?: Date;
}): Project {
  const time = (options.now ?? new Date()).toISOString();
  return projectSchema.parse({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    id: options.id ?? newId(),
    name: options.name,
    lab: options.lab ?? null,
    createdAt: time,
    updatedAt: time,
    parts: [],
    wires: [],
    labels: [],
  });
}

/**
 * The same project under a new id, for imported files and shared links: an import never
 * overwrites a project that is already saved.
 */
export function copyProject(project: Project, id: string = newId()): Project {
  return projectSchema.parse({ ...project, id });
}
