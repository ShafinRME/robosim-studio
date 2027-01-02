"use client";

import {
  ARDUINO_LIBRARIES,
  libraryProblem,
  NO_BUS_ON_PICO,
  ProjectEditError,
  addIncludes,
  exampleById,
  exampleProject,
  includedHeaders,
  libraryExampleById,
  newId,
  projectEdits,
  sketchOf,
  type ArduinoLibrary,
  type MessageLevel,
  type Project,
  type ProjectStore,
} from "@robosim/core";
import { Badge } from "@robosim/ui/components/badge";
import { Button } from "@robosim/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@robosim/ui/components/dialog";
import { Input } from "@robosim/ui/components/input";
import { Check, CircuitBoard, Plus, Search } from "lucide-react";
import { useRef, useState } from "react";
import { flushCodeEdits, openSketch, sketchKey, useCodeState } from "./code/code-state";
import { useProjectState } from "./studio-project";

const matches = (library: ArduinoLibrary, query: string) => {
  const text = [library.name, ...library.headers, library.doc, library.studio]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
};

/**
 * The Libraries window (ADR 038 §5): the Arduino libraries on the compile service. "Add" writes a
 * library's #include lines into the sketch file on screen; "Example" opens a small project that uses it.
 */
export function LibrariesDialog({
  open,
  onOpenChange,
  store,
  board,
  openProject,
  post,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: ProjectStore | null;
  /** The board part whose sketch the Code panel shows; null: no sketch in this project. */
  board: string | null;
  openProject: (project: Project) => boolean;
  post: (level: MessageLevel, text: string) => void;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const project = useProjectState(store)?.project;
  const sketch = project && board ? sketchOf(project, board, false) : undefined;
  const shownFile = useCodeState((s) =>
    project && board ? s.file.get(sketchKey(project.id, board)) : undefined,
  );
  const file = sketch?.files.find((f) => f.name === shownFile) ?? sketch?.files[0];
  const part = project?.parts.find((p) => p.id === board);
  const boardName = part?.name || board;
  const onEsp32 = part?.type === "board.esp32-devkit";
  const onPico = part?.type === "board.raspberry-pi-pico";
  const included = open && file ? includedHeaders(file.content) : new Set<string>();
  const shown = open ? ARDUINO_LIBRARIES.filter((l) => matches(l, query.trim())) : [];

  /** The next time it opens with the whole list. */
  const setOpen = (next: boolean) => {
    if (!next) setQuery("");
    onOpenChange(next);
  };

  const add = (library: ArduinoLibrary) => {
    if (!store || !board || !file) return;
    // Typing that still waits is part of the text the lines go into.
    flushCodeEdits();
    const text = sketchOf(store.getState().project, board, false)?.files.find(
      (f) => f.name === file.name,
    )?.content;
    if (text === undefined) return;
    try {
      store.getState().apply(
        projectEdits.setSketchText(board, file.name, addIncludes(text, library.headers), {
          label: `Add ${library.name} to`,
        }),
      );
      post("success", `${boardName}: ${library.name} added to ${file.name}.`);
    } catch (error) {
      if (!(error instanceof ProjectEditError)) throw error;
      post("warning", `${file.name}: ${error.message}. Nothing was added.`);
    }
  };

  const openExample = (library: ArduinoLibrary) => {
    const example = exampleById(library.example) ?? libraryExampleById(library.example);
    if (!example) return;
    const copy = exampleProject(example, { id: newId(), now: new Date() });
    if (!openProject(copy)) return;
    const first = copy.sketches?.[0]?.part;
    if (first) openSketch(copy.id, first);
    setOpen(false);
    post("success", `Opened the example “${example.title}”: a copy you can change freely.`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="w-[min(46rem,calc(100vw-2rem))] max-w-none"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          search.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Arduino libraries</DialogTitle>
          <DialogDescription>
            Ready to use, nothing to install.{" "}
            {file
              ? `Add writes the #include lines into ${file.name} of ${boardName}.`
              : "To add one, open a project whose board has a sketch."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative mx-5 my-3">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-faint-foreground"
          />
          <Input
            ref={search}
            aria-label="Search libraries"
            placeholder="Search: servo, display, temperature…"
            className="pl-7"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="max-h-[min(32rem,60vh)] overflow-y-auto border-t">
          {shown.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-muted-foreground">
              No library matches “{query.trim()}”. Your own code can go in extra files: + beside the
              sketch&apos;s file tabs.
            </p>
          ) : (
            <ul aria-label="Libraries" className="divide-y">
              {shown.map((library) => {
                const problem = part ? libraryProblem(library, onEsp32) : null;
                const has = library.headers.every((h) => included.has(h));
                return (
                  <li
                    key={library.name}
                    data-library={library.name}
                    className="flex items-start gap-4 px-5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-foreground">
                        {library.name}
                        <span className="font-mono text-2xs font-normal text-faint-foreground">
                          {library.version ?? "part of the board's core"} · {library.licence}
                        </span>
                        {library.ready ? null : <Badge tone="neutral">No part yet</Badge>}
                      </h3>
                      <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                        {library.doc} {library.studio}
                      </p>
                      {problem ? (
                        <p className="mt-0.5 text-xs leading-snug text-warning">{problem}</p>
                      ) : null}
                      {onPico && library.bus ? (
                        <p className="mt-0.5 text-xs leading-snug text-warning">{NO_BUS_ON_PICO}</p>
                      ) : null}
                      <p className="mt-1 font-mono text-2xs leading-relaxed text-faint-foreground">
                        {library.headers.map((h) => `#include <${h}>`).join("  ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!file || has || problem !== null}
                        aria-label={
                          has
                            ? `${library.name} is in ${file?.name ?? "the sketch"}`
                            : `Add ${library.name} to the sketch`
                        }
                        onClick={() => add(library)}
                      >
                        {has ? <Check aria-hidden /> : <Plus aria-hidden />}
                        {has ? "Added" : "Add"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Open the example of ${library.name}`}
                        onClick={() => openExample(library)}
                      >
                        <CircuitBoard aria-hidden /> Example
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
