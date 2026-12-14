/**
 * SPICE netlist export (ADR 024 §3): the circuit as a standard SPICE 3 deck that runs unchanged in
 * ngspice, LTspice or any SPICE 3 tool. Each part writes its own card (`ComponentDefinition.spice`);
 * parts without an exact SPICE equivalent are left out, named in a comment and in `skipped`.
 */
import { resolveProps, solverProps } from "../circuit/component";
import { buildNetlist, type CircuitInput } from "../circuit/netlist";
import { componentFor } from "../parts/registry";
import type { Project } from "../project";
import { connectivityOf } from "../schematic/connectivity";

export interface SkippedPart {
  readonly designator: string;
  readonly type: string;
  /** Why it is not in the deck. */
  readonly reason: "no-spice-model" | "unknown-type" | "invalid-value";
}

export interface SpiceExport {
  /** The deck: title line, elements, models, analyses, `.end`. */
  readonly text: string;
  /** SPICE node name of each net (index = net node; "0" is ground). */
  readonly nodes: readonly string[];
  /** Net name (as in the Studio) of each SPICE node name. */
  readonly netOf: ReadonlyMap<string, string>;
  readonly skipped: readonly SkippedPart[];
}

export interface SpiceExportOptions {
  /** The title line (SPICE ignores the first line of a deck). */
  readonly title: string;
  /** Analysis and control lines, e.g. [".op"] (the default). */
  readonly analyses?: readonly string[];
  /** Part id of the source that drives an `.ac` analysis: its card gets " AC 1" (ADR 024 §5). */
  readonly acInput?: string;
}

/** Letters, digits and "_" only: what every SPICE tool accepts in a name. */
function safe(text: string): string {
  const out = text.replace(/[^A-Za-z0-9_]/g, "_");
  return out.length ? out : "_";
}

/** One deck line, for the title and comments: no line breaks can sneak in. */
function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, " ").slice(0, 200);
}

export function exportSpice(input: CircuitInput, options: SpiceExportOptions): SpiceExport {
  const netlist = buildNetlist(input);

  // Node names: ground is 0, every other net its own name made safe (and unique).
  const used = new Set<string>(["0"]);
  const nodes = netlist.nets.map((net) => {
    if (net.node === 0) return "0";
    let name = safe(net.name);
    if (/^\d+$/.test(name) || used.has(name.toLowerCase())) {
      let i = 1;
      while (used.has(`${name}_${i}`.toLowerCase())) i++;
      name = `${name}_${i}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
  const netOf = new Map(nodes.map((node, i) => [node, netlist.nets[i]?.name ?? node]));

  const lines: string[] = [];
  const models: string[] = [];
  const skipped: SkippedPart[] = [];
  const usedElements = new Set<string>();

  for (const component of netlist.components) {
    const definition = componentFor(component.type);
    if (!definition) {
      skipped.push({
        designator: component.designator,
        type: component.type,
        reason: "unknown-type",
      });
      continue;
    }
    if (!definition.spice) {
      skipped.push({
        designator: component.designator,
        type: component.type,
        reason: "no-spice-model",
      });
      continue;
    }
    const resolved = resolveProps(definition, solverProps(definition, component.props));
    if (!resolved.ok) {
      skipped.push({
        designator: component.designator,
        type: component.type,
        reason: "invalid-value",
      });
      continue;
    }
    const base = safe(component.designator);
    const card = definition.spice({
      name: component.designator,
      nodes: component.pins.map((pin) => nodes[pin.node] ?? "0"),
      props: resolved.props,
      element(letter, suffix = "") {
        const name = base.toUpperCase().startsWith(letter.toUpperCase())
          ? base
          : `${letter}${base}`;
        return `${name}${suffix}`;
      },
      internal(suffix) {
        let name = `${base}_${safe(suffix)}`;
        while (used.has(name.toLowerCase())) name = `${name}_`;
        used.add(name.toLowerCase());
        return name;
      },
    });
    const cardLines = card.lines.map((line, i) =>
      i === 0 && component.id === options.acInput ? `${line} AC 1` : line,
    );
    for (const line of cardLines) {
      const element = line.split(" ")[0] ?? "";
      if (usedElements.has(element.toLowerCase())) {
        throw new Error(`Two SPICE elements are named ${element}`);
      }
      usedElements.add(element.toLowerCase());
      lines.push(line);
    }
    for (const model of card.models ?? []) if (!models.includes(model)) models.push(model);
  }

  const text = [
    oneLine(options.title),
    "* Exported by RoboSim Studio (SPICE 3 netlist). Units: SI (V, A, ohm, F, H, s).",
    ...skipped.map(
      (s) =>
        `* ${oneLine(s.designator)} (${s.type}): ${
          s.reason === "no-spice-model"
            ? "behavioural model with no SPICE equivalent, left out"
            : s.reason === "unknown-type"
              ? "unknown part type, left out"
              : "a property value is out of range, left out"
        }`,
    ),
    ...lines,
    ...models,
    ...(options.analyses ?? [".op"]),
    ".end",
    "",
  ].join("\n");
  return { text, nodes, netOf, skipped };
}

/** A whole project (schematic and breadboard) as a SPICE deck titled with its name. */
export function exportProjectSpice(
  project: Pick<Project, "name" | "parts" | "wires" | "labels" | "breadboard">,
): SpiceExport {
  return exportSpice(connectivityOf(project).input, { title: project.name });
}

/** File name for a project's deck: the archive name with `.cir`. */
export function spiceFileName(name: string): string {
  const dashed = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // Trim the dashes at both ends by hand: an end-anchored regex here is slow on long dash runs
  // (CodeQL js/polynomial-redos).
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === "-") start++;
  while (end > start && dashed[end - 1] === "-") end--;
  const base = dashed.slice(start, end).slice(0, 60);
  return `${base || "circuit"}.cir`;
}
