import { describe, expect, it } from "vitest";
import { solveCircuitDc } from "../circuit/dc";
import { schematicSvg } from "../export/schematic-svg";
import { partFor, componentFor } from "../parts/registry";
import { parseProject, serializeProject } from "../project";
import { connectivityOf } from "../schematic/connectivity";
import { needsMicroPython } from "../mcu/cosim";
import { firmwareForTests } from "../mcu/rp2040/testing";
import { createShareToken } from "../share";
import { measureCheck } from "./check";
import {
  EXAMPLES,
  EXAMPLE_LEVELS,
  exampleById,
  exampleFromHash,
  exampleNotes,
  exampleProject,
  exampleUrl,
} from "./examples";
import { LIBRARY_EXAMPLES } from "./library-examples";

/**
 * ADR 026 §3: every example's textbook values, checked on the real engine in CI. A failure names
 * the example, the check and the value the engine gave.
 */
/**
 * Transient checks run the real engine (and a chip, for a board): seconds on a slow CI machine.
 * The PWM motor example takes the longest (every PWM edge through a coil and a flyback diode:
 * ≈ 8 s here, more on CI; ADR 036 §1).
 */
const CHECK_TIMEOUT_MS = 120_000;

const ALL = [...EXAMPLES, ...LIBRARY_EXAMPLES];
describe.each(ALL.map((e) => [e.title, e] as const))("example: %s", (_, example) => {
  if (example.checks.length > 0 && !example.needsUpload)
    it.each(example.checks.map((c, i) => [`${i + 1}. ${c.label}`, c] as const))(
      "%s",
      { timeout: CHECK_TIMEOUT_MS },
      async (_, check) => {
        const firmware = needsMicroPython(example.parts) ? await firmwareForTests() : null;
        const outcome = measureCheck(example, check, firmware);
        if (!outcome.ok) throw new Error(outcome.error);
        expect(
          outcome.pass,
          `${example.id}: expected ${check.expected} ± ${outcome.allowed}, got ${outcome.actual}`,
        ).toBe(true);
      },
    );

  it("is a valid project that survives save and load", () => {
    const project = exampleProject(example);
    const reloaded = parseProject(serializeProject(project));
    expect(reloaded.ok && reloaded.project).toEqual(project);
  });

  it("solves at its defaults with no errors or warnings, and every pin it needs is wired", () => {
    const project = exampleProject(example);
    const connectivity = connectivityOf(project);
    const result = solveCircuitDc(connectivity.input, componentFor);
    expect(result.ok).toBe(true);
    const serious = result.issues.filter((i) => i.severity !== "info").map((i) => i.message);
    expect(serious).toEqual([]);
    for (const part of project.parts) {
      // A board's pins are optional: a sketch uses a few of them.
      const optional = new Set(
        componentFor(part.type)
          ?.pins.filter((pin) => pin.optional)
          .map((pin) => pin.id),
      );
      for (const pin of partFor(part.type)?.symbol.pins ?? []) {
        if (optional.has(pin.id)) continue;
        expect(
          connectivity.connectedPins.has(`${part.id}\u0000${pin.id}`),
          `${part.name}.${pin.id} is not wired`,
        ).toBe(true);
      }
    }
  });

  it("draws, and fits in a share link", () => {
    const project = exampleProject(example);
    expect(schematicSvg(project)?.svg).toContain("<svg");
    expect(createShareToken(project).ok).toBe(true);
  });
});

describe("the gallery", () => {
  it("has 50 examples with unique ids, from Ohm's law to the active filter", () => {
    expect(EXAMPLES).toHaveLength(50);
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(50);
    expect(EXAMPLES[0]?.id).toBe("ohms-law");
    expect(EXAMPLES.at(-1)?.id).toBe("active-low-pass");
    expect(exampleById("rc-low-pass")?.title).toBe("RC low-pass filter");
    expect(exampleById("nope")).toBeUndefined();
  });

  it("goes from beginner to advanced, never back", () => {
    const ranks = EXAMPLES.map((e) => EXAMPLE_LEVELS.indexOf(e.level));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it("every example teaches something and has things to try and at least one check", () => {
    for (const e of EXAMPLES) {
      expect(e.summary.length, e.id).toBeGreaterThan(10);
      expect(e.learn.length, e.id).toBeGreaterThan(20);
      expect(e.tryThis.length, e.id).toBeGreaterThanOrEqual(2);
      expect(e.checks.length, e.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("an example opens with its notes, under a stable id unless another is given", () => {
    const example = EXAMPLES[0]!;
    const project = exampleProject(example);
    expect(project.id).toBe("example-ohms-law");
    expect(project.name).toBe("Ohm's law");
    expect(project.notes).toBe(exampleNotes(example));
    expect(project.notes).toContain("Try this:");
    expect(exampleProject(example, { id: "copy1" }).id).toBe("copy1");
  });
});

describe("example links (ADR 026 §5)", () => {
  it("reads only known example ids from #example=…", () => {
    expect(exampleFromHash("#example=voltage-divider")?.title).toBe("Voltage divider");
    expect(exampleFromHash("#example=library-bounce2")?.title).toBe("Library: Bounce2 (button)");
    expect(exampleFromHash("#example=nope")).toBeNull();
    expect(exampleFromHash("#example=Voltage-Divider")).toBeNull();
    expect(exampleFromHash("#example=")).toBeNull();
    expect(exampleFromHash("#example=../../x")).toBeNull();
    expect(exampleFromHash("#share=abc")).toBeNull();
    expect(exampleFromHash("")).toBeNull();
  });

  it("builds the link from the studio address", () => {
    const example = exampleById("rc-low-pass")!;
    expect(exampleUrl("https://a.b/studio#share=x", example)).toBe(
      "https://a.b/studio#example=rc-low-pass",
    );
    const link = exampleUrl("https://a.b/studio", example);
    expect(exampleFromHash(link.slice(link.indexOf("#")))).toBe(example);
  });
});
