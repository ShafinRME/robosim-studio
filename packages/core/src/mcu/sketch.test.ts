import { describe, expect, it } from "vitest";
import { applyEdit, emptyHistory, redo, undo } from "../history";
import { createProject, loadProject, projectSchema, type Part, type Project } from "../project";
import { ProjectEditError, projectEdits as edits, type ProjectEdit } from "../project-store";
import { toIntelHex } from "./hex";
import { blinkProgram } from "./programs";
import {
  MAX_SKETCH_FILES,
  MAX_SKETCH_FILE_CHARS,
  MAX_SKETCH_TOTAL_CHARS,
  NEW_PYTHON_TEXT,
  NEW_SKETCH_TEXT,
  createSketch,
  isBuildCurrent,
  newFileText,
  sketchNameProblem,
  sketchOf,
  sketchSchema,
  sketchSourceKey,
  sketchStem,
  type Sketch,
} from "./sketch";

const NOW = new Date("2026-12-19T10:00:00.000Z");
const uno: Part = {
  id: "a1",
  type: "board.arduino-uno",
  name: "A1",
  x: 0,
  y: 0,
  rotation: 0,
  flip: false,
  props: { program: "blink" },
};
const withBoard = (): Project => ({
  ...createProject({ name: "Sketches", id: "p1", now: NOW }),
  parts: [uno],
});

/** Runs edits one after another, keeping the history. */
function run(project: Project, ...list: ProjectEdit[]) {
  let state = project;
  let history = emptyHistory();
  for (const edit of list) ({ state, history } = applyEdit(state, history, edit));
  return { state, history };
}

describe("sketch files", () => {
  it("takes the compile service's names: letters, digits, '_' / '-', one known extension", () => {
    for (const ok of ["Blink.ino", "motor_driver.h", "pid-2.cpp", "a.c", "x.hpp"]) {
      expect(sketchNameProblem(ok)).toBeNull();
    }
    for (const bad of [
      "",
      ".ino",
      "_hidden.ino",
      "../x.h",
      "a.b.h",
      "a b.ino",
      "x.txt",
      "x.INO.exe",
      `${"a".repeat(64)}.h`,
    ]) {
      expect(sketchNameProblem(bad)).toMatch(/A file name is/);
    }
    expect(sketchNameProblem("Motor.h", ["motor.h"])).toBe(
      "The sketch already has a file called Motor.h.",
    );
  });

  it("makes a sketch named after the board, with the IDE's empty sketch", () => {
    expect(sketchStem("Arduino Uno 1")).toBe("Arduino_Uno_1");
    expect(sketchStem("  --  ")).toBe("sketch");
    const sketch = createSketch("a1", "A1");
    expect(sketch).toEqual({ part: "a1", files: [{ name: "A1.ino", content: NEW_SKETCH_TEXT }] });
    expect(newFileText("motor.h")).toContain("#pragma once");
    expect(newFileText("motor.cpp")).toContain("#include <Arduino.h>");
  });

  it("refuses a sketch the compile service would refuse", () => {
    const file = (name: string, content = "") => ({ name, content });
    const check = (files: unknown) => sketchSchema.safeParse({ part: "a1", files }).success;
    expect(check([file("A.ino")])).toBe(true);
    expect(check([])).toBe(false);
    expect(check([file("a.h")])).toBe(false); // the main file is a .ino
    expect(check([file("A.ino"), file("a.ino")])).toBe(false); // names differ in case only
    expect(check([file("A.ino", "x".repeat(MAX_SKETCH_FILE_CHARS + 1))])).toBe(false);
    expect(check([file("A.ino", "a\u0000b")])).toBe(false);
    const big = "x".repeat(MAX_SKETCH_FILE_CHARS);
    expect(check([file("A.ino", big), file("b.h", big), file("c.h", big)])).toBe(
      3 * MAX_SKETCH_FILE_CHARS <= MAX_SKETCH_TOTAL_CHARS,
    );
    expect(check(Array.from({ length: MAX_SKETCH_FILES + 1 }, (_, i) => file(`f${i}.ino`)))).toBe(
      false,
    );
    expect(sketchSchema.safeParse({ part: "a1", files: [file("A.ino")], extra: 1 }).success).toBe(
      false,
    );
  });

  it("fingerprints the sources: any change in a name or text gives another key", () => {
    const a = [{ name: "A.ino", content: "void setup(){}" }];
    expect(sketchSourceKey(a)).toMatch(/^[0-9a-f]{16}$/);
    expect(sketchSourceKey(a)).toBe(sketchSourceKey([{ ...a[0]! }]));
    const keys = new Set([
      sketchSourceKey(a),
      sketchSourceKey([{ name: "B.ino", content: "void setup(){}" }]),
      sketchSourceKey([{ name: "A.ino", content: "void setup(){ }" }]),
      sketchSourceKey([
        { name: "A.ino", content: "ab" },
        { name: "c.h", content: "" },
      ]),
      sketchSourceKey([
        { name: "A.ino", content: "a" },
        { name: "bc.h", content: "" },
      ]),
      sketchSourceKey([{ name: "A.ino", content: "\u4e00" }]),
      sketchSourceKey([{ name: "A.ino", content: "\u004e\u0000" }]),
    ]);
    expect(keys.size).toBe(7);
  });
});

describe("sketches in the project (format 9)", () => {
  it("opens an older project unchanged: it has no sketches", () => {
    const old = { ...withBoard(), version: 8 };
    const result = loadProject(old);
    expect(result).toMatchObject({ ok: true, fromVersion: 8 });
    expect(result.ok && result.project.sketches).toBeUndefined();
  });

  it("keeps one sketch per board", () => {
    const sketch = createSketch("a1", "A1");
    expect(projectSchema.safeParse({ ...withBoard(), sketches: [sketch] }).success).toBe(true);
    expect(projectSchema.safeParse({ ...withBoard(), sketches: [sketch, sketch] }).success).toBe(
      false,
    );
  });

  it("adds a sketch, edits its files and keeps the project valid", () => {
    const { state } = run(
      withBoard(),
      edits.addSketch("a1", "A1"),
      edits.addSketch("a1", "again"), // already has one: nothing
      edits.addSketchFile("a1", "motor.h"),
      edits.setSketchText("a1", "motor.h", "#pragma once\nint speed();\n"),
      edits.renameSketchFile("a1", "motor.h", "drive.h"),
      edits.addSketchFile("a1", "drive.cpp"),
      edits.removeSketchFile("a1", "drive.cpp"),
    );
    expect(state.sketches).toEqual([
      {
        part: "a1",
        files: [
          { name: "A1.ino", content: NEW_SKETCH_TEXT },
          { name: "drive.h", content: "#pragma once\nint speed();\n" },
        ],
      },
    ]);
    expect(projectSchema.safeParse(state).success).toBe(true);
  });

  it("refuses bad names, a second main-file extension, deleting the main file, oversize text", () => {
    const { state } = run(withBoard(), edits.addSketch("a1", "A1"));
    const fails = (edit: () => ProjectEdit) =>
      expect(() => run(state, edit())).toThrow(ProjectEditError);
    fails(() => edits.addSketchFile("a1", "a1.ino")); // differs from A1.ino in case only
    fails(() => edits.addSketchFile("a1", "../x.h"));
    fails(() => edits.renameSketchFile("a1", "A1.ino", "A1.h"));
    fails(() => edits.removeSketchFile("a1", "A1.ino"));
    fails(() => edits.setSketchText("a1", "A1.ino", "x".repeat(MAX_SKETCH_FILE_CHARS + 1)));
    fails(() => edits.setSketchText("a1", "A1.ino", "nul\u0000"));
    expect(
      run(state, edits.renameSketchFile("a1", "A1.ino", "Rover.ino")).state.sketches?.[0]?.files[0]
        ?.name,
    ).toBe("Rover.ino");
  });

  it("merges typing in one file into one undo step that holds only two texts", () => {
    const start = run(withBoard(), edits.addSketch("a1", "A1"));
    let { state, history } = start;
    for (const text of ["v", "vo", "voi", "void"]) {
      ({ state, history } = applyEdit(state, history, edits.setSketchText("a1", "A1.ino", text)));
    }
    expect(history.past).toHaveLength(2); // add sketch, then the typing
    const typing = history.past[1]!;
    expect(typing.patches).toHaveLength(1);
    expect(typing.inverse).toEqual([
      { op: "replace", path: ["sketches", 0, "files", 0, "content"], value: NEW_SKETCH_TEXT },
    ]);
    const undone = undo(state, history);
    expect(undone.state.sketches?.[0]?.files[0]?.content).toBe(NEW_SKETCH_TEXT);
    expect(redo(undone.state, undone.history).state.sketches?.[0]?.files[0]?.content).toBe("void");
  });

  it("uploads a program: saved with the sketch, the board runs its sketch, Undo restores both", () => {
    const hex = toIntelHex(blinkProgram(250));
    const { state: added } = run(withBoard(), edits.addSketch("a1", "A1"));
    const sketch = added.sketches![0]!;
    const build = { hex, source: sketchSourceKey(sketch.files), bytes: 100 };
    const { state, history } = run(added, edits.uploadSketch("a1", build));
    expect(state.parts[0]?.props.program).toBe("sketch");
    expect(isBuildCurrent(state.sketches![0]!)).toBe(true);
    const edited = run(state, edits.setSketchText("a1", "A1.ino", "// changed")).state;
    expect(isBuildCurrent(edited.sketches![0]!)).toBe(false);
    const back = undo(state, history).state;
    expect(back.parts[0]?.props.program).toBe("blink");
    expect(back.sketches![0]!.build).toBeUndefined();
    expect(() => edits.uploadSketch("a1", { ...build, source: "nope" })).toThrow(ProjectEditError);
  });

  it("deletes a board's sketch with the board; Undo brings both back", () => {
    for (const remove of [
      edits.removePart("a1"),
      edits.removeParts(["a1"]),
      edits.removeItems(["a1"]),
    ]) {
      const added = run(withBoard(), edits.addSketch("a1", "A1")).state;
      const { state, history } = run(added, remove);
      expect(state.sketches).toBeUndefined();
      expect(projectSchema.safeParse(state).success).toBe(true);
      expect(undo(state, history).state.sketches as Sketch[] | undefined).toEqual(added.sketches);
    }
  });
});

describe("a Pico's two programs (format 11, ADR 042)", () => {
  const pico = (...list: ProjectEdit[]) =>
    run(
      { ...withBoard(), parts: [{ ...uno, type: "board.raspberry-pi-pico" }] },
      edits.addPython("a1"),
      edits.addSketch("a1", "Blink"),
      ...list,
    ).state;
  const names = (project: Project) => project.sketches?.map((s) => s.files.map((f) => f.name));

  it("keeps them apart: a file's name says which one an edit means", () => {
    const project = pico(
      edits.addSketchFile("a1", "motor.py"),
      edits.addSketchFile("a1", "motor.h"),
      edits.setSketchText("a1", "Blink.ino", "void"),
      edits.renameSketchFile("a1", "motor.h", "wheel.h"),
      edits.removeSketchFile("a1", "motor.py"),
    );
    expect(names(project)).toEqual([["main.py"], ["Blink.ino", "wheel.h"]]);
    expect(sketchOf(project, "a1", false)?.files[0]?.content).toBe("void");
    expect(sketchOf(project, "a1", true)?.files[0]?.content).toBe(NEW_PYTHON_TEXT);
    expect(projectSchema.safeParse(project).success).toBe(true);
  });

  it("switches between them without losing either", () => {
    const build = { hex: toIntelHex(blinkProgram(250)), source: "0".repeat(16), bytes: 210 };
    const uploaded = pico(edits.usePython("a1"), edits.uploadSketch("a1", build));
    expect(uploaded.parts[0]?.props.program).toBe("sketch");
    expect(sketchOf(uploaded, "a1", false)?.build).toEqual(build);
    expect(sketchOf(uploaded, "a1", true)?.build).toBeUndefined();
    const back = run(uploaded, edits.usePython("a1")).state;
    expect(back.parts[0]?.props.program).toBe("python");
    expect(names(back)).toEqual([["main.py"], ["Blink.ino"]]);
    expect(run(back, edits.removePart("a1")).state.sketches).toBeUndefined();
  });

  it("has at most one of each", () => {
    const project = pico();
    for (const twice of project.sketches!) {
      const sketches = [...project.sketches!, twice];
      expect(projectSchema.safeParse({ ...project, sketches }).success).toBe(false);
    }
  });
});
