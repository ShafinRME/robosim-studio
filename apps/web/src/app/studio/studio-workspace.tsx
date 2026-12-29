"use client";

import {
  LABS,
  LAYOUT_STORAGE_KEY,
  MAX_NAME_CHARS,
  MAX_NOTES_CHARS,
  ProjectEditError,
  projectEdits,
  formatClock,
  parseSavedLayout,
  serializeLayout,
  type DockLayout,
  type LayoutRejection,
  type MessageLevel,
  type ProjectStore,
} from "@robosim/core";
import { Input, fieldClass } from "@robosim/ui/components/input";
import {
  Inspector,
  InspectorRow,
  InspectorSection,
  InspectorValue,
} from "@robosim/ui/components/inspector";
import { PanelErrorBoundary, useDevCrash } from "./panel-error-boundary";
import { PartInspector } from "./part-inspector";
import { PartsDrawer } from "./parts-drawer";
import { SchematicCanvas } from "./schematic-canvas";
import { SCOPE_TYPE } from "../../sim/sim-host";
import dynamic from "next/dynamic";

// Panels hidden behind a tab when the studio opens load their code when first shown (Day 32).
const BreadboardCanvas = dynamic(
  () => import("./breadboard-canvas").then((m) => m.BreadboardCanvas),
  { ssr: false, loading: PanelLoading },
);
const ScopePanel = dynamic(() => import("./scope-panel").then((m) => m.ScopePanel), {
  ssr: false,
  loading: PanelLoading,
});
const AnalysisPanel = dynamic(() => import("./analysis-panel").then((m) => m.AnalysisPanel), {
  ssr: false,
  loading: PanelLoading,
});
const LogicAnalyzerPanel = dynamic(
  () => import("./logic/logic-analyzer").then((m) => m.LogicAnalyzerPanel),
  { ssr: false, loading: PanelLoading },
);
// The code editor (CodeMirror, ≈ 180 kB gzip) is downloaded when the Code panel is first shown
// (ADR 032). React.lazy, not next/dynamic: next/dynamic puts the chunk into the page load.
const LazyCodePanel = lazy(() =>
  import("./code/code-panel").then((m) => ({ default: m.CodePanel })),
);
function CodePanel() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <LazyCodePanel />
    </Suspense>
  );
}

/**
 * Dockview creates every panel's component when the layout is built, shown or not, so a lazy
 * panel would still be fetched at start. The Code panel waits until it is first visible.
 */
function VisibleCodePanel({ api }: IDockviewPanelProps) {
  const [seen, setSeen] = useState(api.isVisible);
  useEffect(() => {
    if (seen) return;
    const subscription = api.onDidVisibilityChange(({ isVisible }) => {
      if (isVisible) setSeen(true);
    });
    return () => subscription.dispose();
  }, [api, seen]);
  return seen ? guardedCode : null;
}

/** Shown for the moment a panel's code loads. */
function PanelLoading() {
  return <div className="h-full bg-surface-1" aria-busy="true" />;
}
import { useSelection } from "./schematic-selection";
import { revealInCode, useCodeState } from "./code/code-state";
import { SerialMonitorPanel } from "./serial/serial-monitor";
import { SerialPlotterPanel } from "./serial/serial-plotter";
import { useActiveProject } from "./studio-project";
import { cn } from "@robosim/ui/lib/utils";
import { useStudioMessages, useStudioStatus } from "./studio-status";
import {
  Dock,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewPanelProps,
  type SerializedDockview,
} from "@robosim/ui/components/dock";
import { FolderTree, SlidersHorizontal, SquareTerminal, type LucideIcon } from "lucide-react";
import {
  lazy,
  memo,
  Suspense,
  startTransition,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type FunctionComponent,
} from "react";

/** Empty state shown until a lab fills the panel. Says honestly what will appear here. */
function EmptyPanel({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
      <Icon className="size-5 text-faint-foreground" aria-hidden />
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="max-w-56 text-2xs text-faint-foreground">{text}</p>
    </div>
  );
}

function ExplorerPanel() {
  return (
    <EmptyPanel icon={FolderTree} title="No files yet" text="Project files will be listed here." />
  );
}

function PartsPanel() {
  return <PartsDrawer />;
}

function CanvasPanel() {
  return <SchematicCanvas />;
}

function BreadboardPanel() {
  return <BreadboardCanvas />;
}

/**
 * Project name field. Typing is local; the rename is one undoable edit, made on Enter or when the
 * field loses focus. Esc puts the current name back.
 */
function ProjectNameField({ id, store, name }: { id: string; store: ProjectStore; name: string }) {
  const { post } = useStudioStatus();
  const [draft, setDraft] = useState(name);
  const commit = () => {
    if (draft.trim() === name) return setDraft(name);
    try {
      store.getState().apply(projectEdits.renameProject(draft));
    } catch (error) {
      if (!(error instanceof ProjectEditError)) throw error;
      post("warning", `A project name must be 1–${MAX_NAME_CHARS} characters.`);
      setDraft(name);
    }
  };
  return (
    <Input
      id={id}
      value={draft}
      maxLength={MAX_NAME_CHARS}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          const input = event.currentTarget;
          setDraft(name);
          // Blur after React has put the old name back, so the blur commits nothing.
          requestAnimationFrame(() => input.blur());
        }
      }}
    />
  );
}

/**
 * Project notes (ADR 026 §6): plain text, shown as typed. Typing is local; the change is one
 * undoable edit when the field loses focus. Esc puts the saved notes back.
 */
function ProjectNotesField({ store, notes }: { store: ProjectStore; notes: string }) {
  const { post } = useStudioStatus();
  const [draft, setDraft] = useState(notes);
  const id = useId();
  const commit = () => {
    if (draft === notes) return;
    try {
      store.getState().apply(projectEdits.setNotes(draft));
    } catch (error) {
      if (!(error instanceof ProjectEditError)) throw error;
      post("warning", `Notes can be at most ${MAX_NOTES_CHARS} characters.`);
      setDraft(notes);
    }
  };
  return (
    <div className="flex flex-col gap-1 px-2.5 pt-1 pb-2.5">
      <label htmlFor={id} className="text-2xs text-muted-foreground">
        Notes
      </label>
      <textarea
        id={id}
        value={draft}
        maxLength={MAX_NOTES_CHARS}
        rows={draft ? 9 : 3}
        placeholder="What this circuit is for, what to try…"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            const field = event.currentTarget;
            setDraft(notes);
            requestAnimationFrame(() => field.blur());
          }
        }}
        className={cn(
          fieldClass,
          "h-auto resize-y py-1.5 text-xs leading-relaxed whitespace-pre-wrap",
        )}
      />
    </div>
  );
}

function InspectorPanel() {
  useDevCrash("inspector");
  const { store, state } = useActiveProject();
  const selectedIds = useSelection(state?.project.id ?? null);
  if (!store || !state) {
    return (
      <EmptyPanel
        icon={SlidersHorizontal}
        title="No project"
        text="Open or create a project to see its properties."
      />
    );
  }
  const { project } = state;
  const lab = LABS.find((l) => l.id === project.lab)?.name ?? "None yet";
  return (
    <div className="h-full overflow-auto">
      {/* Headings in order for assistive tech: h1 (workspace) → h2 (panel) → h3 (section). */}
      <h2 className="sr-only">Inspector</h2>
      <Inspector defaultOpen={["part", "project"]}>
        <PartInspector
          store={store}
          parts={project.parts}
          wires={project.wires}
          labels={project.labels}
          selectedIds={selectedIds}
        />
        <InspectorSection id="project" title="Project">
          <InspectorRow label="Name">
            {(id) => (
              // A new key resets the field when the name changes elsewhere (Undo, another tab).
              <ProjectNameField
                key={`${project.id}:${project.name}`}
                id={id}
                store={store}
                name={project.name}
              />
            )}
          </InspectorRow>
          <InspectorRow label="Lab">
            <InspectorValue tone="muted">{lab}</InspectorValue>
          </InspectorRow>
          <InspectorRow label="Parts">
            <InspectorValue tone="muted">{project.parts.length}</InspectorValue>
          </InspectorRow>
          {/* A new key resets the field when the notes change elsewhere (Undo, another tab). */}
          <ProjectNotesField
            key={`${project.id}:${project.notes ?? ""}`}
            store={store}
            notes={project.notes ?? ""}
          />
        </InspectorSection>
      </Inspector>
      {selectedIds.length === 0 ? (
        <p className="px-2.5 py-3 text-2xs text-faint-foreground">
          Select a part to see and edit its properties.
        </p>
      ) : null}
    </div>
  );
}

const LEVEL_CLASS: Record<MessageLevel, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  error: "text-danger",
};

/** Studio message log, newest at the bottom. */
function ConsolePanel() {
  const messages = useStudioMessages();
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length]);

  // The log role sits on a wrapper: on the <ol> itself it would hide the list from assistive tech.
  return (
    <div
      role="log"
      aria-label="Studio messages"
      className="h-full overflow-auto p-2 font-mono text-2xs leading-5 text-muted-foreground"
    >
      <ol>
        <li>
          <SquareTerminal className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden />
          Studio ready.
        </li>
        {messages.map((message) => (
          <li key={message.id} className="flex gap-2">
            <time className="shrink-0 text-faint-foreground">{formatClock(message.time)}</time>
            <span className={cn("w-12 shrink-0 uppercase", LEVEL_CLASS[message.level])}>
              {message.level === "warning" ? "warn" : message.level}
            </span>
            {message.source ? (
              // A compiler line about a sketch: opens the file at that line and column.
              <button
                type="button"
                title="Show this line in the Code panel"
                data-testid="console-source"
                onClick={() => {
                  const s = message.source;
                  if (s) revealInCode(s.project, s.part, s.file, s.line, s.column);
                }}
                className="min-w-0 text-left text-foreground underline decoration-faint-foreground/60 decoration-dotted underline-offset-2 hover:text-brand hover:decoration-brand focus-visible:outline-2"
              >
                {message.text}
              </button>
            ) : (
              <span className="min-w-0 text-foreground">{message.text}</span>
            )}
          </li>
        ))}
        <li ref={end} aria-hidden />
      </ol>
    </div>
  );
}

/**
 * Wraps a panel so a crash inside it stays inside it (see PanelErrorBoundary). The panel's content
 * mounts as a transition just after the workspace appears (Day 31): React builds the panels in
 * small slices that let the page respond, instead of one long block when the studio opens.
 */
function guarded(
  title: string,
  Panel: ComponentType,
): FunctionComponent<Partial<IDockviewPanelProps>> {
  function GuardedPanel() {
    const [ready, setReady] = useState(false);
    useEffect(() => startTransition(() => setReady(true)), []);
    return <PanelErrorBoundary title={title}>{ready ? <Panel /> : null}</PanelErrorBoundary>;
  }
  GuardedPanel.displayName = `Guarded(${title})`;
  return GuardedPanel;
}

/** Panel registry: Dockview creates panels by these ids. Labs will add their own later. */
const PANELS: Record<string, FunctionComponent<IDockviewPanelProps>> = {
  explorer: guarded("Explorer", ExplorerPanel),
  parts: guarded("Parts", PartsPanel),
  canvas: guarded("Canvas", CanvasPanel),
  breadboard: guarded("Breadboard", BreadboardPanel),
  inspector: guarded("Inspector", InspectorPanel),
  console: guarded("Console", ConsolePanel),
  scope: guarded("Oscilloscope", ScopePanel),
  analysis: guarded("Analysis", AnalysisPanel),
  code: VisibleCodePanel,
  serial: guarded("Serial Monitor", SerialMonitorPanel),
  plotter: guarded("Serial Plotter", SerialPlotterPanel),
  logic: guarded("Logic Analyzer", LogicAnalyzerPanel),
};

const GuardedCode = guarded("Code", CodePanel);
// One element, so its state survives re-renders of VisibleCodePanel.
const guardedCode = <GuardedCode />;

export type StudioPanelId =
  | "explorer"
  | "parts"
  | "canvas"
  | "breadboard"
  | "inspector"
  | "console"
  | "scope"
  | "analysis"
  | "code"
  | "serial"
  | "plotter"
  | "logic";

/** Studio panels in menu order, with their titles. */
export const STUDIO_PANELS: readonly { id: StudioPanelId; title: string }[] = [
  { id: "explorer", title: "Explorer" },
  { id: "parts", title: "Parts" },
  { id: "canvas", title: "Canvas" },
  { id: "inspector", title: "Inspector" },
  { id: "console", title: "Console" },
  { id: "scope", title: "Oscilloscope" },
  { id: "analysis", title: "Analysis" },
  { id: "breadboard", title: "Breadboard" },
  { id: "code", title: "Code" },
  { id: "serial", title: "Serial Monitor" },
  { id: "plotter", title: "Serial Plotter" },
  { id: "logic", title: "Logic Analyzer" },
];
const TITLES = Object.fromEntries(STUDIO_PANELS.map((p) => [p.id, p.title])) as Record<
  StudioPanelId,
  string
>;

/** On its tab a panel may have a shorter name: seven tabs share the row under the canvas. */
const TAB_TITLES: Partial<Record<StudioPanelId, string>> = { logic: "Logic" };

const PANEL_IDS: ReadonlySet<string> = new Set(Object.keys(PANELS));
/** Wait this long after the last layout change before saving. */
const SAVE_DELAY_MS = 300;
const SIDE_WIDTH = { explorer: 280, inspector: 280 } as const;
/**
 * Side panels never get narrower than their tabs and panel buttons need: at 240 px the Explorer and
 * Parts tabs (101 + 79 px) filled the whole strip and Parts slipped into an overflow menu (Day 18).
 */
export const SIDE_MIN_WIDTH = 264;
const SIDE_PANELS = ["explorer", "parts", "inspector"] as const;

/** Gives every group holding a side panel its minimum width (it widens if it is narrower). */
function applySideConstraints(api: DockviewApi) {
  for (const id of SIDE_PANELS) {
    const group = api.getPanel(id)?.group;
    if (group && group.api.width < SIDE_MIN_WIDTH) group.api.setSize({ width: SIDE_MIN_WIDTH });
    group?.api.setConstraints({ minimumWidth: SIDE_MIN_WIDTH });
  }
}
const CONSOLE_HEIGHT = 180;
/** Height of the Oscilloscope's row when its tab is shown (room for 8 divisions). */
const SCOPE_MIN_HEIGHT = 340;

/**
 * Adds a panel at its "home" place: Explorer on the far left with Parts as a tab beside it,
 * Inspector on the far right, Console under the canvas, Canvas in the middle.
 */
function addPanelAtHome(api: DockviewApi, id: StudioPanelId) {
  const base = { id, component: id, title: TAB_TITLES[id] ?? TITLES[id] };
  switch (id) {
    case "explorer":
    case "inspector": {
      // Explorer and Parts share the left column: join it when Parts is open.
      const parts = id === "explorer" ? api.getPanel("parts") : undefined;
      if (parts) {
        api.addPanel({ ...base, position: { referencePanel: parts, direction: "within" } });
        break;
      }
      const direction = id === "explorer" ? "left" : "right";
      api.addPanel({ ...base, position: { direction }, initialWidth: SIDE_WIDTH[id] });
      // `initialWidth` is only a hint when splitting; set the width explicitly.
      api.getPanel(id)?.group.api.setSize({ width: SIDE_WIDTH[id] });
      break;
    }
    case "parts": {
      const explorer = api.getPanel("explorer");
      if (explorer)
        api.addPanel({ ...base, position: { referencePanel: explorer, direction: "within" } });
      else {
        api.addPanel({
          ...base,
          position: { direction: "left" },
          initialWidth: SIDE_WIDTH.explorer,
        });
        api.getPanel(id)?.group.api.setSize({ width: SIDE_WIDTH.explorer });
      }
      break;
    }
    case "console": {
      // Beside the Oscilloscope when it is open (they share the row under the canvas).
      const scope = api.getPanel("scope");
      if (scope) {
        api.addPanel({ ...base, position: { referencePanel: scope, direction: "within" } });
        break;
      }
      const canvas = api.getPanel("canvas");
      api.addPanel({
        ...base,
        position: canvas ? { referencePanel: canvas, direction: "below" } : { direction: "below" },
      });
      api.getPanel(id)?.group.api.setSize({ height: CONSOLE_HEIGHT });
      break;
    }
    case "scope": {
      // A tab beside the Console (under the canvas), so the screen is wide.
      const consolePanel = api.getPanel("console");
      if (consolePanel) {
        // Inactive: it renders when its tab is opened, not once on the way (Day 32).
        api.addPanel({
          ...base,
          position: { referencePanel: consolePanel, direction: "within" },
          inactive: true,
        });
      } else {
        const canvas = api.getPanel("canvas");
        api.addPanel({
          ...base,
          position: canvas
            ? { referencePanel: canvas, direction: "below" }
            : { direction: "below" },
        });
        api.getPanel(id)?.group.api.setSize({ height: CONSOLE_HEIGHT });
      }
      break;
    }
    case "logic":
    case "plotter":
    case "serial": {
      // A tab beside the Console, as the Arduino IDE has its monitor under the editor.
      // The plotter and the analyzer go beside the Serial Monitor when it is open.
      const neighbour =
        (id === "logic" ? api.getPanel("plotter") : undefined) ??
        (id !== "serial" ? api.getPanel("serial") : undefined) ??
        api.getPanel("console") ??
        api.getPanel("scope") ??
        api.getPanel("analysis");
      if (neighbour) {
        api.addPanel({
          ...base,
          position: { referencePanel: neighbour, direction: "within" },
          inactive: true,
        });
      } else {
        const canvas = api.getPanel("canvas");
        api.addPanel({
          ...base,
          position: canvas
            ? { referencePanel: canvas, direction: "below" }
            : { direction: "below" },
        });
        api.getPanel(id)?.group.api.setSize({ height: CONSOLE_HEIGHT });
      }
      break;
    }
    case "analysis": {
      // A tab beside the Console and the Oscilloscope (under the canvas), so the plot is wide.
      const neighbour = api.getPanel("scope") ?? api.getPanel("console");
      if (neighbour) {
        api.addPanel({
          ...base,
          position: { referencePanel: neighbour, direction: "within" },
          inactive: true,
        });
      } else {
        const canvas = api.getPanel("canvas");
        api.addPanel({
          ...base,
          position: canvas
            ? { referencePanel: canvas, direction: "below" }
            : { direction: "below" },
        });
        api.getPanel(id)?.group.api.setSize({ height: CONSOLE_HEIGHT });
      }
      break;
    }
    case "breadboard": {
      // A tab beside the Canvas (drag it aside to see both views at once).
      const canvas = api.getPanel("canvas");
      api.addPanel({
        ...base,
        position: canvas ? { referencePanel: canvas, direction: "within" } : { direction: "right" },
        inactive: true,
      });
      break;
    }
    case "code": {
      // A tab beside the Canvas and the Breadboard: wide, like an IDE (drag it aside to see both).
      const canvas = api.getPanel("canvas") ?? api.getPanel("breadboard");
      api.addPanel({
        ...base,
        position: canvas ? { referencePanel: canvas, direction: "within" } : { direction: "right" },
        inactive: true,
      });
      break;
    }
    case "canvas": {
      const explorer = api.getPanel("explorer") ?? api.getPanel("parts");
      if (explorer) {
        api.addPanel({ ...base, position: { referencePanel: explorer, direction: "right" } });
      } else if (api.panels.length > 0) {
        api.addPanel({ ...base, position: { direction: "left" } });
      } else {
        api.addPanel(base);
      }
      break;
    }
  }
}

/** Default layout: Explorer + Parts (tabs) | Canvas over Console | Inspector. */
function addDefaultLayout(api: DockviewApi) {
  for (const id of [
    "canvas",
    "breadboard",
    "explorer",
    "parts",
    "inspector",
    "console",
    "scope",
    "analysis",
    "serial",
    "plotter",
    "logic",
    "code",
  ] as const) {
    addPanelAtHome(api, id);
  }
  api.getPanel("parts")?.api.setActive();
  api.getPanel("canvas")?.api.setActive();
  applyHomeSizes(api);
  applySideConstraints(api);
  // On first load the workspace may not be measured yet, so sizes set now can be lost: set them
  // again once the browser has laid the page out.
  requestAnimationFrame(() => {
    applyHomeSizes(api);
    applySideConstraints(api);
  });
}

function applyHomeSizes(api: DockviewApi) {
  api.getPanel("explorer")?.group.api.setSize({ width: SIDE_WIDTH.explorer });
  api.getPanel("inspector")?.group.api.setSize({ width: SIDE_WIDTH.inspector });
  api.getPanel("console")?.group.api.setSize({ height: CONSOLE_HEIGHT });
}

/** Panels added to the studio after a layout was saved; each is offered once (Day 14: Parts, Day 20: Oscilloscope). */
const NEW_PANELS: readonly StudioPanelId[] = [
  "parts",
  "scope",
  "breadboard",
  "analysis",
  "code",
  "serial",
  "plotter",
  "logic",
];
const OFFERED_KEY = "robosim-panels-offered";

function addNewPanels(api: DockviewApi) {
  let offered: string[] = [];
  try {
    const raw = window.localStorage.getItem(OFFERED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) offered = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    offered = [];
  }
  const missing = NEW_PANELS.filter((id) => !offered.includes(id) && !api.getPanel(id));
  for (const id of missing) addPanelAtHome(api, id);
  // Saved now: this runs before the auto-save listens, and the panels are marked offered below, so
  // an unsaved layout would lose them for good at the next load.
  if (missing.length > 0) writeStoredLayout(serializeLayout(api.toJSON() as unknown as DockLayout));
  try {
    window.localStorage.setItem(
      OFFERED_KEY,
      JSON.stringify([...new Set([...offered, ...NEW_PANELS])]),
    );
  } catch {
    // Only a convenience.
  }
}

// localStorage can be missing or blocked (private mode, site data disabled): never let it throw.
function readStoredLayout(): string | null {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredLayout(value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(LAYOUT_STORAGE_KEY);
    else window.localStorage.setItem(LAYOUT_STORAGE_KEY, value);
  } catch {
    // Saving is a convenience; the studio keeps working without it.
  }
}

/**
 * Loads the saved layout if it passes the checks in `@robosim/core`, otherwise the default.
 * Returns a message for the status bar (none on a first visit).
 */
function restoreLayout(api: DockviewApi): { level: MessageLevel; text: string } | null {
  const saved = parseSavedLayout(readStoredLayout(), PANEL_IDS);
  let problem: string | null = null;
  if (saved.ok) {
    try {
      api.fromJSON(saved.layout as unknown as SerializedDockview);
      // A layout saved under an older name keeps it: the tabs go by today's.
      for (const panel of api.panels) {
        const id = panel.id as StudioPanelId;
        const title = TAB_TITLES[id] ?? TITLES[id];
        if (title && panel.title !== title) panel.api.setTitle(title);
      }
      if (api.panels.length > 0) {
        addNewPanels(api);
        // Layouts saved before Day 18 have no minimum widths (and may be narrower than it).
        applySideConstraints(api);
        requestAnimationFrame(() => applySideConstraints(api));
        return { level: "info", text: "Saved layout restored." };
      }
      problem = "had no panels";
    } catch {
      problem = "could not be opened";
    }
  } else if (saved.reason !== "missing") {
    problem = REJECTION_TEXT[saved.reason];
    if (saved.detail) console.warn(`Saved layout ignored: ${saved.detail}`);
  }
  writeStoredLayout(null);
  api.clear();
  addDefaultLayout(api);
  return problem
    ? { level: "warning", text: `The saved layout ${problem}, so the default layout is shown.` }
    : null;
}

const REJECTION_TEXT: Record<Exclude<LayoutRejection, "missing">, string> = {
  "too-large": "was too large",
  corrupt: "was damaged",
  "unsupported-version": "is from another version",
  invalid: "did not match the studio's panels",
};

export type StudioWorkspaceControls = {
  /** Forget the saved layout and go back to the default one. */
  resetLayout: () => void;
  /**
   * Close an open panel, or open a closed one at its home place. With `reveal` (shortcuts and the
   * palette), an open panel hidden behind another tab is brought to the front instead.
   */
  togglePanel: (id: StudioPanelId, reveal?: boolean) => void;
};

/**
 * The docking workspace. Memoised: the studio around it re-renders often (tabs, menus, status),
 * and re-rendering Dockview each time cost start-up time (Lighthouse, Day 10).
 */
export const StudioWorkspace = memo(function StudioWorkspace({
  onControls,
  onOpenPanelsChange,
}: {
  onControls?: (controls: StudioWorkspaceControls) => void;
  /** Called with the ids of the open panels whenever a panel opens or closes. */
  onOpenPanelsChange?: (ids: string[]) => void;
}) {
  const [api, setApi] = useState<DockviewApi | null>(null);
  const { post } = useStudioStatus();
  const onControlsRef = useRef(onControls);
  const onOpenPanelsRef = useRef(onOpenPanelsChange);
  const postRef = useRef(post);
  useEffect(() => {
    onControlsRef.current = onControls;
    onOpenPanelsRef.current = onOpenPanelsChange;
    postRef.current = post;
  });

  const onReady = ({ api }: DockviewReadyEvent) => {
    const message = restoreLayout(api);
    if (message) post(message.level, message.text);
    setApi(api);
  };

  // Saving lives in an effect (not in onReady) so React can unsubscribe and re-subscribe cleanly.
  useEffect(() => {
    if (!api) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      timer = undefined;
      writeStoredLayout(serializeLayout(api.toJSON() as unknown as DockLayout));
    };
    const scheduleSave = () => {
      clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    };
    // Save a pending change right away when the page is closed or reloaded.
    const flush = () => {
      if (timer !== undefined) save();
    };
    const reportOpenPanels = () => onOpenPanelsRef.current?.(api.panels.map((p) => p.id));
    const subscriptions = [
      api.onDidLayoutChange(scheduleSave),
      // A side panel opened again or moved to another group keeps its minimum width.
      api.onDidAddPanel(() => applySideConstraints(api)),
      api.onDidMovePanel(() => applySideConstraints(api)),
      api.onDidAddPanel(reportOpenPanels),
      api.onDidRemovePanel(reportOpenPanels),
      // The scope screen and the analysis plots need room: showing their tab makes the row at least
      // SCOPE_MIN_HEIGHT tall.
      api.onDidActivePanelChange(({ panel }) => {
        if (panel?.id !== "scope" && panel?.id !== "analysis") return;
        const group = panel.group;
        if (group.api.height < SCOPE_MIN_HEIGHT) group.api.setSize({ height: SCOPE_MIN_HEIGHT });
      }),
    ];
    window.addEventListener("pagehide", flush);
    reportOpenPanels();

    onControlsRef.current?.({
      resetLayout: () => {
        clearTimeout(timer);
        api.clear();
        addDefaultLayout(api);
        save();
        postRef.current("success", "Layout reset to the default.");
      },
      togglePanel: (id, reveal = true) => {
        const panel = api.getPanel(id);
        // Open but behind another tab: brought to the front (as VS Code does); shown: closed.
        if (reveal && panel && !panel.api.isVisible) panel.api.setActive();
        else if (panel) api.removePanel(panel);
        else {
          addPanelAtHome(api, id);
          api.getPanel(id)?.api.setActive();
        }
      },
    });

    return () => {
      flush();
      for (const subscription of subscriptions) subscription.dispose();
      window.removeEventListener("pagehide", flush);
    };
  }, [api]);

  return (
    <>
      <Dock components={PANELS} onReady={onReady} />
      <ScopeAutoOpen api={api} />
      <CodeAutoOpen api={api} />
    </>
  );
});

/** "Edit sketch" (Inspector, commands) shows the Code panel, opening it if it was closed. */
function CodeAutoOpen({ api }: { api: DockviewApi | null }) {
  const request = useCodeState((s) => s.showRequest);
  const seen = useRef(request);
  useEffect(() => {
    if (!api || request === seen.current) return;
    seen.current = request;
    if (!api.getPanel("code")) addPanelAtHome(api, "code");
    api.getPanel("code")?.api.setActive();
  }, [api, request]);
  return null;
}

/**
 * Placing an oscilloscope opens the Oscilloscope panel and shows it (Day 20: without it, the screen
 * could be hidden in a closed tab and the scope looked broken). Only when the number of scopes in
 * the open project goes up — not when switching projects.
 */
function ScopeAutoOpen({ api }: { api: DockviewApi | null }) {
  const { state } = useActiveProject();
  const projectId = state?.project.id ?? null;
  const count = state?.project.parts.filter((p) => p.type === SCOPE_TYPE).length ?? 0;
  const seen = useRef<{ project: string | null; count: number }>({ project: null, count: 0 });
  useEffect(() => {
    const before = seen.current;
    seen.current = { project: projectId, count };
    if (!api || before.project !== projectId || count <= before.count) return;
    if (!api.getPanel("scope")) addPanelAtHome(api, "scope");
    api.getPanel("scope")?.api.setActive();
  }, [api, projectId, count]);
  return null;
}
