import { createProject, type Project } from "@robosim/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectDatabase } from "../../lib/project-db";
import { readUnsaved } from "../../lib/unsaved-backup";
import { AUTOSAVE_DELAY_MS, createOpenProjectsEngine } from "./open-projects";

class MemoryStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear = () => this.data.clear();
  key = (index: number) => [...this.data.keys()][index] ?? null;
  getItem = (key: string) => this.data.get(key) ?? null;
  setItem = (key: string, value: string) => void this.data.set(key, value);
  removeItem = (key: string) => void this.data.delete(key);
}

/** A database whose saves finish only when the test says so. */
function slowDatabase() {
  const finish: (() => void)[] = [];
  const db = {
    saveProject: (project: Project) =>
      new Promise<Project>((resolve) => finish.push(() => resolve(project))),
  } as unknown as ProjectDatabase;
  return { db, finishAll: () => finish.splice(0).forEach((done) => done()) };
}

const NOW = new Date("2026-12-08T10:00:00.000Z");

describe("open projects engine — saving when the page closes", () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    vi.useFakeTimers();
    storage = new MemoryStorage();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const engineWith = (db: ProjectDatabase) =>
    createOpenProjectsEngine(
      db,
      () => {},
      () => storage as unknown as Storage,
    );

  it("backs up an edit that is still waiting for its autosave", () => {
    const { db } = slowDatabase();
    const engine = engineWith(db);
    engine.adopt(createProject({ id: "a", name: "Arm", now: NOW }), true);

    engine.flushForUnload();
    expect(readUnsaved(storage).get("a")?.name).toBe("Arm");
  });

  it("backs up a project whose database save started but has not finished", () => {
    const { db } = slowDatabase();
    const engine = engineWith(db);
    engine.adopt(createProject({ id: "a", name: "Arm", now: NOW }), true);
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); // the autosave starts writing

    engine.flushForUnload(); // the page closes before the write is done
    expect(readUnsaved(storage).get("a")?.name).toBe("Arm");
  });

  it("does not back up a project whose save has finished", async () => {
    const { db, finishAll } = slowDatabase();
    const engine = engineWith(db);
    engine.adopt(createProject({ id: "a", name: "Arm", now: NOW }), true);
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    finishAll();
    await vi.runAllTimersAsync();

    engine.flushForUnload();
    expect(readUnsaved(storage).size).toBe(0);
  });
});
