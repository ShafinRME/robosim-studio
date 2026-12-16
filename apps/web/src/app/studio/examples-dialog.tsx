"use client";

import {
  EXAMPLES,
  EXAMPLE_LEVELS,
  exampleProject,
  newId,
  schematicSvg,
  type ExampleLevel,
  type ExampleSpec,
  type MessageLevel,
  type Project,
} from "@robosim/core";
import { Badge } from "@robosim/ui/components/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@robosim/ui/components/dialog";
import { Input } from "@robosim/ui/components/input";
import { Segmented, SegmentedItem } from "@robosim/ui/components/segmented";
import { useResolvedTheme } from "@robosim/ui/components/theme-provider";
import { Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useSchematicPrefs } from "../../lib/schematic-prefs";

const LEVEL_NAMES: Readonly<Record<ExampleLevel, string>> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
const LEVEL_TONES = { beginner: "success", intermediate: "info", advanced: "highlight" } as const;

type LevelFilter = ExampleLevel | "all";

/** The examples as projects, built once (they never change while the page is open). */
let built: ReadonlyMap<string, Project> | null = null;
function builtExamples(): ReadonlyMap<string, Project> {
  built ??= new Map(EXAMPLES.map((e) => [e.id, exampleProject(e)]));
  return built;
}

/** Case- and accent-insensitive search over the title, topic and summary. */
const DIACRITIC = /\p{Diacritic}/gu;
const fold = (text: string) => text.normalize("NFD").replace(DIACRITIC, "").toLowerCase();

export function matchesExample(example: ExampleSpec, query: string, level: LevelFilter): boolean {
  if (level !== "all" && example.level !== level) return false;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const text = fold(`${example.title} ${example.topic} ${example.summary}`);
  return words.every((word) => text.includes(word));
}

/**
 * The Examples window (ADR 026 §5): 15 circuits as a learning path, each with a live thumbnail.
 * Opening one makes a copy in a new tab, so the example itself never changes.
 */
export function ExamplesDialog({
  open,
  onOpenChange,
  openProject,
  post,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  openProject: (project: Project) => boolean;
  post: (level: MessageLevel, text: string) => void;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const [level, setLevel] = useState<LevelFilter>("all");
  const theme = useResolvedTheme();
  const style = useSchematicPrefs().symbolStyle;

  // Thumbnails only while the window is open, redrawn when the theme or symbol style changes.
  const thumbnails = useMemo(() => {
    if (!open) return new Map<string, string>();
    const out = new Map<string, string>();
    for (const [id, project] of builtExamples()) {
      const svg = schematicSvg(project, { theme, background: false, style })?.svg;
      if (svg) out.set(id, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }
    return out;
  }, [open, theme, style]);

  // Filtered only while the window is open (it stays mounted after the first open, Day 32).
  const shown = open ? EXAMPLES.filter((e) => matchesExample(e, query, level)) : [];

  const openExample = (example: ExampleSpec) => {
    const project = exampleProject(example, { id: newId(), now: new Date() });
    if (!openProject(project)) return;
    onOpenChange(false);
    post("success", `Opened the example “${example.title}”: a copy you can change freely.`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(64rem,calc(100vw-2rem))] max-w-none"
        onOpenAutoFocus={(event) => {
          // Start in the search box: type to narrow the list, Tab on to the cards.
          event.preventDefault();
          search.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Examples</DialogTitle>
          <DialogDescription>
            {EXAMPLES.length} circuits to explore, from Ohm&apos;s law to an active filter. Each
            opens as a copy you can change; the notes in the Inspector say what to try.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-3 border-b px-5 pb-3">
          <div className="relative min-w-56 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-faint-foreground"
            />
            <Input
              ref={search}
              aria-label="Search examples"
              placeholder="Search: LED, filter, op-amp…"
              className="pl-7"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Segmented
            aria-label="Level"
            value={level}
            onValueChange={(value) => setLevel(value as LevelFilter)}
          >
            <SegmentedItem value="all">All</SegmentedItem>
            {EXAMPLE_LEVELS.map((l) => (
              <SegmentedItem key={l} value={l}>
                {LEVEL_NAMES[l]}
              </SegmentedItem>
            ))}
          </Segmented>
        </div>
        <div className="max-h-[min(36rem,65vh)] overflow-y-auto px-5 py-4">
          {shown.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              No example matches “{query.trim()}”
              {level === "all" ? "" : ` at ${LEVEL_NAMES[level].toLowerCase()} level`}.
            </p>
          ) : (
            <ul aria-label="Examples" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {shown.map((example) => {
                const number = EXAMPLES.indexOf(example) + 1;
                const thumbnail = thumbnails.get(example.id);
                return (
                  <li key={example.id}>
                    <button
                      type="button"
                      aria-label={`Open example ${number}: ${example.title}`}
                      onClick={() => openExample(example)}
                      className="group flex h-full w-full flex-col overflow-hidden rounded-lg border bg-surface-2 text-left transition-[border-color,box-shadow] duration-(--duration-fast) hover:border-brand/60 hover:shadow-[0_0_0_1px_var(--color-brand)] focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <span className="flex h-36 items-center justify-center border-b bg-canvas p-3">
                        {thumbnail ? (
                          // A data: URL of the generated SVG; next/image cannot show those.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbnail}
                            alt=""
                            className="size-full object-contain transition-transform duration-(--duration-slow) group-hover:scale-[1.03] motion-reduce:transform-none"
                          />
                        ) : null}
                      </span>
                      <span className="flex flex-1 flex-col gap-1.5 p-3">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-2xs text-faint-foreground tabular-nums">
                            {String(number).padStart(2, "0")}
                          </span>
                          <Badge tone={LEVEL_TONES[example.level]}>
                            {LEVEL_NAMES[example.level]}
                          </Badge>
                          <span className="ml-auto truncate text-2xs text-faint-foreground">
                            {example.topic}
                          </span>
                        </span>
                        <span className="text-sm font-medium text-foreground">{example.title}</span>
                        <span className="text-xs leading-snug text-muted-foreground">
                          {example.summary}
                        </span>
                      </span>
                    </button>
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
