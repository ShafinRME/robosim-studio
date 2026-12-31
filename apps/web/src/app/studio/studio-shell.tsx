"use client";

import { redoLabel, rememberRecent, undoLabel, type Command, type Project } from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { CommandPalette } from "@robosim/ui/components/command-palette";
import { BookOpen, FilePlus2, History } from "lucide-react";
import { useSetTheme } from "@robosim/ui/components/theme-provider";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ProjectTabStrip } from "./project-tab-strip";
import { StatusBar } from "./status-bar";
import { useStudioCommands } from "./studio-commands";
import {
  CODE_EDITOR_COMMANDS,
  TEXT_EDITING_COMMANDS,
  isCodeEditorTarget,
  isTypingTarget,
  useShortcutMap,
} from "./studio-shortcuts";
import { useDevCrash } from "./panel-error-boundary";

import { useOpenProjects } from "./open-projects";
import {
  copyShareLink,
  exportProject,
  exportSpiceNetlist,
  useProjectImport,
  useShareLinkOpener,
} from "./project-files";
import { DcAnalysis } from "./dc-results";
import { SketchPrograms } from "./code/sketch-programs";
import { flushCodeEdits, setLibrariesOpen, useCodeState } from "./code/code-state";
import { onRunNeedsUpload } from "./board-programs";
import { useSketchActions } from "./code/sketch-actions";
import { useLazyDialogs } from "./lazy-dialogs";
import { useStableCallback } from "../../lib/use-stable-callback";
import { canExportSchematic, exportBomCsv } from "./export-files";
import type { ExportFormat } from "../../lib/export-prefs";
import { ActiveProjectProvider, useProjectState } from "./studio-project";
import { SimulationProvider, useSimController } from "./studio-simulation";
import { StudioStatusProvider, useStudioStatus } from "./studio-status";
import { TopBar } from "./top-bar";
import {
  StudioWorkspace,
  type StudioPanelId,
  type StudioWorkspaceControls,
} from "./studio-workspace";

/** Studio window: top bar, project tabs, the docking workspace and the status bar. */
export function StudioShell() {
  return (
    <StudioStatusProvider>
      <StudioSimulation>
        <StudioWindow />
      </StudioSimulation>
    </StudioStatusProvider>
  );
}

/** The simulation reports to the status bar and Console. */
function StudioSimulation({ children }: { children: ReactNode }) {
  const { post, lowEnd } = useStudioStatus();
  return (
    <SimulationProvider post={post} lowEnd={lowEnd}>
      {children}
    </SimulationProvider>
  );
}

function StudioWindow() {
  const dialogs = useLazyDialogs();
  useDevCrash("studio");
  const { post, lowEnd, setLowEnd } = useStudioStatus();
  const setTheme = useSetTheme();
  const controls = useRef<StudioWorkspaceControls | null>(null);
  const open = useOpenProjects(post);
  const sim = useSimController();
  const projects = open.tabs;
  const [openPanels, setOpenPanels] = useState<ReadonlySet<string>>(new Set());
  // Stable callbacks, so the memoised workspace does not re-render with the studio around it.
  const onWorkspaceControls = useCallback((c: StudioWorkspaceControls) => {
    controls.current = c;
  }, []);
  const onOpenPanels = useCallback((ids: string[]) => setOpenPanels(new Set(ids)), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [exportImage, setExportImage] = useState<{
    project: Project;
    format: ExportFormat | null;
  } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const shortcuts = useShortcutMap();
  const activeStore = open.activeStore;
  const activeState = useProjectState(activeStore);
  const history = activeState?.history;

  // Verify / Upload act on the board shown in the Code panel, else the first one with a sketch.
  const codeBoard = useCodeState((s) =>
    activeState ? s.board.get(activeState.project.id) : undefined,
  );
  const librariesOpen = useCodeState((s) => s.librariesOpen);
  const sketches = activeState?.project.sketches;
  const sketchBoard =
    sketches?.find((s) => s.part === codeBoard)?.part ?? sketches?.[0]?.part ?? null;
  const sketchActions = useSketchActions(activeStore);
  useEffect(() => onRunNeedsUpload(sketchActions.uploadForRun), [sketchActions]);

  const undoEdit = () => {
    // A change on its way into the project (typing, a block just dropped) is the one to take back.
    flushCodeEdits();
    const label = activeStore?.getState().undo();
    post("info", label ? `Undo: ${label}.` : "Nothing to undo.");
  };
  const redoEdit = () => {
    flushCodeEdits();
    const label = activeStore?.getState().redo();
    post("info", label ? `Redo: ${label}.` : "Nothing to redo.");
  };

  // /studio#examples (the home page's "Try an example") opens the gallery once the tabs are back.
  const [examplesLink, setExamplesLink] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#examples",
  );
  useEffect(() => {
    if (examplesLink && window.location.hash === "#examples") {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, [examplesLink]);
  const showExamples = examplesOpen || (examplesLink && open.restored);
  const setShowExamples = (next: boolean) => {
    setExamplesOpen(next);
    if (!next) setExamplesLink(false);
  };

  const importer = useProjectImport(open.openProject, post);
  useShareLinkOpener(open.restored, open.openProject, post);
  const newProject = open.newProject;
  const closeProject = open.closeProject;
  const hasProject = projects.activeId !== null;

  const router = useRouter();
  const registry = useStudioCommands({
    goHome: () => router.push("/"),
    newProject,
    closeProject: () => projects.activeId && closeProject(projects.activeId),
    hasProject,
    exportProject: () => {
      if (activeStore) exportProject(activeStore.getState().project, post);
    },
    exportSpice: () => {
      if (activeStore) exportSpiceNetlist(activeStore.getState().project, post);
    },
    exportImage: (format) => {
      if (!activeStore) return;
      const project = activeStore.getState().project;
      if (!canExportSchematic(project, post)) return;
      setPaletteOpen(false);
      setExportImage({ project, format });
      setExportOpen(true);
    },
    exportBom: () => {
      if (activeStore) exportBomCsv(activeStore.getState().project, post);
    },
    importProject: importer.pick,
    openRecent: () => {
      setPaletteOpen(false);
      setRecentOpen(true);
    },
    openExamples: () => {
      setPaletteOpen(false);
      setExamplesOpen(true);
    },
    shareProject: () => {
      if (activeStore) copyShareLink(activeStore.getState().project, post);
    },
    sim,
    undo: undoEdit,
    redo: redoEdit,
    undoLabel: history ? undoLabel(history) : null,
    redoLabel: history ? redoLabel(history) : null,
    cycleProject: open.cycle,
    projectCount: projects.tabs.length,
    togglePanel: (id) => controls.current?.togglePanel(id),
    sketchBoard,
    verifySketch: () => {
      if (sketchBoard) void sketchActions.verify(sketchBoard);
    },
    uploadSketch: () => {
      if (sketchBoard) void sketchActions.upload(sketchBoard);
    },
    openLibraries: () => {
      setPaletteOpen(false);
      setLibrariesOpen(true);
    },
    resetLayout: () => controls.current?.resetLayout(),
    lowEnd,
    setLowEnd,
    setTheme,
    togglePalette: () => setPaletteOpen((open) => !open),
    openSystemInfo: () => {
      setPaletteOpen(false);
      setSystemOpen(true);
    },
    openShortcuts: () => {
      setPaletteOpen(false);
      setShortcutsOpen(true);
    },
  });
  const commands = useSyncExternalStore(registry.subscribe, registry.list, registry.list);
  // Stable across renders (Day 32): the memoized top bar re-renders only when what it shows changes.
  const run = useStableCallback((id: string) => {
    if (registry.run(id)) setRecent((r) => (id === "palette.open" ? r : rememberRecent(r, id)));
  });
  const onPanelMenu = useStableCallback((id: StudioPanelId) =>
    controls.current?.togglePanel(id, false),
  );
  const keysById = useMemo(
    () =>
      Object.fromEntries(
        commands.flatMap((c: Command) => {
          const keys = shortcuts.keysFor(c.id);
          return keys ? [[c.id, keys]] : [];
        }),
      ) as Record<string, string[]>,
    [commands, shortcuts],
  );

  // Global keyboard shortcuts (see studio-shortcuts.ts). While typing, only Ctrl/⌘ ones work.
  const latestRun = useRef(run);
  useEffect(() => {
    latestRun.current = run;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      const hit = shortcuts.find(event);
      if (!hit) return;
      // In a text box, plain keys type and Ctrl+Z / Ctrl+Y undo the typing, not the project.
      if (
        isTypingTarget(event.target) &&
        (!hit.shortcut.mod ||
          TEXT_EDITING_COMMANDS.has(hit.commandId) ||
          (CODE_EDITOR_COMMANDS.has(hit.commandId) && isCodeEditorTarget(event.target)))
      ) {
        return;
      }
      event.preventDefault();
      latestRun.current(hit.commandId);
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [shortcuts]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <TopBar
        run={run}
        openPanels={openPanels}
        onPanelMenu={onPanelMenu}
        hasProject={hasProject}
        undoLabel={history ? undoLabel(history) : null}
        redoLabel={history ? redoLabel(history) : null}
        keysById={keysById}
      />
      <ProjectTabStrip
        state={projects}
        onActivate={open.activate}
        ready={open.restored}
        onClose={closeProject}
        onNew={newProject}
      />
      <main
        aria-label="Workspace"
        data-testid="studio-workspace"
        className="relative min-h-0 flex-1 bg-canvas"
      >
        <h1 className="sr-only">RoboSim Studio workspace</h1>
        {/* The workspace stays mounted with no project open, so the layout is kept. */}
        <ActiveProjectProvider store={activeStore}>
          <SketchPrograms />
          <DcAnalysis />
          <StudioWorkspace onControls={onWorkspaceControls} onOpenPanelsChange={onOpenPanels} />
        </ActiveProjectProvider>
        {!open.restored ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-blueprint">
            <p className="text-sm text-muted-foreground">Opening your projects…</p>
          </div>
        ) : (
          !hasProject && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-blueprint">
              <p className="text-sm text-muted-foreground">No project open</p>
              <div className="flex gap-2">
                <Button onClick={newProject}>
                  <FilePlus2 /> New project
                </Button>
                <Button variant="outline" onClick={() => setRecentOpen(true)}>
                  <History /> Recent projects
                </Button>
                <Button variant="outline" onClick={() => setExamplesOpen(true)}>
                  <BookOpen /> Examples
                </Button>
              </div>
            </div>
          )
        )}
      </main>
      <StatusBar />
      {importer.input}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        commands={commands.filter((c: Command) => c.id !== "palette.open")}
        recent={recent}
        shortcuts={keysById}
        onRun={run}
      />
      {/* Loaded and mounted the first time each is opened (Day 32): not part of start-up. */}
      {dialogs.recent(recentOpen) ? (
        <dialogs.RecentProjectsDialog
          open={recentOpen}
          onOpenChange={setRecentOpen}
          openIds={new Set(projects.tabs.map((t) => t.id))}
          listSaved={open.listSaved}
          openSaved={open.openSaved}
          deleteSaved={open.deleteSaved}
          post={post}
        />
      ) : null}
      {dialogs.examples(showExamples) ? (
        <dialogs.ExamplesDialog
          open={showExamples}
          onOpenChange={setShowExamples}
          openProject={open.openProject}
          post={post}
        />
      ) : null}
      {dialogs.libraries(librariesOpen) ? (
        <dialogs.LibrariesDialog
          open={librariesOpen}
          onOpenChange={setLibrariesOpen}
          store={activeStore}
          board={sketchBoard}
          openProject={open.openProject}
          post={post}
        />
      ) : null}
      {dialogs.export(exportOpen) ? (
        <dialogs.ExportImageDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          project={exportImage?.project ?? null}
          format={exportImage?.format ?? null}
          post={post}
        />
      ) : null}
      {dialogs.system(systemOpen) ? (
        <dialogs.SystemInfoDialog open={systemOpen} onOpenChange={setSystemOpen} />
      ) : null}
      {dialogs.shortcuts(shortcutsOpen) ? (
        <dialogs.ShortcutsDialog
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          commands={commands}
          shortcuts={shortcuts}
        />
      ) : null}
    </div>
  );
}
