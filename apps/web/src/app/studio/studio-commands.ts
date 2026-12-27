"use client";

import { createCommandRegistry, type Command, type CommandRegistry } from "@robosim/core";
import { useEffect, useRef, useState } from "react";
import { ISSUES_URL, REPO_URL } from "../../lib/links";
import type { ExportFormat } from "../../lib/export-prefs";
import { getSchematicPrefs, setSchematicPrefs } from "../../lib/schematic-prefs";
import type { SimController } from "./studio-simulation";
import { STUDIO_PANELS, type StudioPanelId } from "./studio-workspace";

/** Everything the studio commands act on. Read fresh each time a command runs. */
export type StudioCommandContext = {
  /** Leaves the studio for the home page (projects and layout are saved). */
  goHome: () => void;
  newProject: () => void;
  closeProject: () => void;
  hasProject: boolean;
  exportProject: () => void;
  exportSpice: () => void;
  /** Opens the Export image window; null keeps the format chosen last time. */
  exportImage: (format: ExportFormat | null) => void;
  exportBom: () => void;
  importProject: () => void;
  openRecent: () => void;
  openExamples: () => void;
  shareProject: () => void;
  sim: SimController;
  undo: () => void;
  redo: () => void;
  /** Label of the edit Undo / Redo would act on, or null. */
  undoLabel: string | null;
  redoLabel: string | null;
  cycleProject: (step: 1 | -1) => void;
  projectCount: number;
  togglePanel: (id: StudioPanelId) => void;
  /** The board whose sketch Verify / Upload act on (the Code panel's), or null. */
  sketchBoard: string | null;
  verifySketch: () => void;
  uploadSketch: () => void;
  openLibraries: () => void;
  resetLayout: () => void;
  lowEnd: boolean;
  setLowEnd: (on: boolean) => void;
  setTheme: (theme: "system" | "light" | "dark") => void;
  togglePalette: () => void;
  openShortcuts: () => void;
  openSystemInfo: () => void;
};

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

function studioCommands(ctx: () => StudioCommandContext): Command[] {
  return [
    {
      id: "palette.open",
      title: "Show all commands",
      category: "Help",
      keywords: ["command palette", "search"],
      run: () => ctx().togglePalette(),
    },
    {
      id: "help.shortcuts",
      title: "Keyboard shortcuts",
      category: "Help",
      keywords: ["keys", "hotkeys"],
      run: () => ctx().openShortcuts(),
    },
    {
      id: "file.newProject",
      title: "New project",
      category: "File",
      keywords: ["create", "tab"],
      run: () => ctx().newProject(),
    },
    {
      id: "file.openRecent",
      title: "Recent projects…",
      category: "File",
      keywords: ["open", "saved", "history", "delete"],
      run: () => ctx().openRecent(),
    },
    {
      id: "file.openExamples",
      title: "Examples…",
      category: "File",
      keywords: ["example", "gallery", "sample", "demo", "learn", "tutorial", "open", "circuit"],
      run: () => ctx().openExamples(),
    },
    {
      id: "file.closeProject",
      title: "Close project",
      category: "File",
      keywords: ["tab"],
      enabled: () => ctx().hasProject,
      run: () => ctx().closeProject(),
    },
    {
      id: "file.export",
      title: "Export project (.rsim)",
      category: "File",
      keywords: ["download", "save as", "file", "backup"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportProject(),
    },
    {
      id: "file.exportSpice",
      title: "Export SPICE netlist (.cir)",
      category: "File",
      keywords: ["spice", "ngspice", "ltspice", "netlist", "cir", "download"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportSpice(),
    },
    {
      id: "file.exportImage",
      title: "Export schematic image…",
      category: "File",
      keywords: ["image", "picture", "drawing", "svg", "png", "print", "report", "download"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportImage(null),
    },
    {
      id: "file.exportSvg",
      title: "Export schematic as SVG…",
      category: "File",
      keywords: ["image", "vector", "picture", "drawing", "svg", "print", "inkscape", "download"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportImage("svg"),
    },
    {
      id: "file.exportPng",
      title: "Export schematic as PNG…",
      category: "File",
      keywords: ["image", "picture", "screenshot", "drawing", "png", "report", "download"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportImage("png"),
    },
    {
      id: "file.exportBom",
      title: "Export bill of materials (CSV)",
      category: "File",
      keywords: ["bom", "parts list", "shopping", "csv", "excel", "spreadsheet", "download"],
      enabled: () => ctx().hasProject,
      run: () => ctx().exportBom(),
    },
    {
      id: "file.import",
      title: "Import project (.rsim)…",
      category: "File",
      keywords: ["open file", "upload", "load"],
      run: () => ctx().importProject(),
    },
    {
      id: "file.share",
      title: "Copy share link",
      category: "File",
      keywords: ["link", "url", "send", "share"],
      enabled: () => ctx().hasProject,
      run: () => ctx().shareProject(),
    },
    {
      id: "edit.undo",
      title: "Undo",
      category: "Edit",
      keywords: ["revert", "back"],
      enabled: () => ctx().undoLabel !== null,
      run: () => ctx().undo(),
    },
    {
      id: "edit.redo",
      title: "Redo",
      category: "Edit",
      keywords: ["again", "forward"],
      enabled: () => ctx().redoLabel !== null,
      run: () => ctx().redo(),
    },
    {
      id: "sim.toggle",
      title: "Run / pause simulation",
      category: "Simulation",
      keywords: ["start", "play", "stop", "pause"],
      run: () => ctx().sim.toggle(),
    },
    {
      id: "sim.step",
      title: "Step simulation (1 ms)",
      category: "Simulation",
      keywords: ["single step", "advance"],
      run: () => ctx().sim.step(),
    },
    {
      id: "sim.stop",
      title: "Stop simulation (back to 0 s)",
      category: "Simulation",
      keywords: ["reset", "restart"],
      run: () => ctx().sim.stop(),
    },
    {
      id: "project.next",
      title: "Next project tab",
      category: "File",
      keywords: ["switch"],
      enabled: () => ctx().projectCount > 1,
      run: () => ctx().cycleProject(1),
    },
    {
      id: "project.previous",
      title: "Previous project tab",
      category: "File",
      keywords: ["switch"],
      enabled: () => ctx().projectCount > 1,
      run: () => ctx().cycleProject(-1),
    },
    ...STUDIO_PANELS.map((panel): Command => ({
      id: `view.toggle.${panel.id}`,
      title: `Show or hide ${panel.title}`,
      category: "View",
      keywords: ["panel", "toggle", "open", "close"],
      run: () => ctx().togglePanel(panel.id),
    })),
    {
      id: "code.verify",
      title: "Verify sketch",
      category: "Code",
      keywords: ["compile", "check", "arduino", "build"],
      enabled: () => ctx().sketchBoard !== null,
      run: () => ctx().verifySketch(),
    },
    {
      id: "code.upload",
      title: "Upload sketch to the board",
      category: "Code",
      keywords: ["compile", "flash", "program", "arduino"],
      enabled: () => ctx().sketchBoard !== null,
      run: () => ctx().uploadSketch(),
    },
    {
      id: "code.libraries",
      title: "Arduino libraries…",
      category: "Code",
      keywords: ["library", "include", "servo", "display", "sensor", "install", "header"],
      run: () => ctx().openLibraries(),
    },
    {
      id: "view.resetLayout",
      title: "Reset layout",
      category: "View",
      keywords: ["panels", "default", "dock"],
      run: () => ctx().resetLayout(),
    },
    {
      id: "view.toggleLowEnd",
      title: "Toggle Low-end mode",
      category: "View",
      keywords: ["performance", "animations", "slow computer"],
      run: () => ctx().setLowEnd(!ctx().lowEnd),
    },
    {
      id: "view.symbols.iec",
      title: "IEC symbols (box resistor)",
      category: "View",
      keywords: ["schematic", "symbol style", "IEC 60617", "european"],
      run: () => setSchematicPrefs({ symbolStyle: "iec" }),
    },
    {
      id: "view.symbols.ansi",
      title: "ANSI symbols (zig-zag resistor)",
      category: "View",
      keywords: ["schematic", "symbol style", "IEEE 315", "american"],
      run: () => setSchematicPrefs({ symbolStyle: "ansi" }),
    },
    {
      id: "view.units.mm",
      title: "Units: millimetres",
      category: "View",
      keywords: ["schematic", "metric", "mm", "position"],
      run: () => setSchematicPrefs({ lengthUnit: "mm" }),
    },
    {
      id: "view.units.in",
      title: "Units: inches",
      category: "View",
      keywords: ["schematic", "imperial", "inch", "mil", "position"],
      run: () => setSchematicPrefs({ lengthUnit: "in" }),
    },
    {
      id: "view.dcResults",
      title: "Show DC results (voltages and currents)",
      category: "View",
      keywords: ["simulation", "voltage", "current", "operating point", "dc", "probe", "values"],
      run: () => setSchematicPrefs({ showDcResults: !getSchematicPrefs().showDcResults }),
    },
    {
      id: "view.currentFlow",
      title: "Show current flow (moving dots on the wires)",
      category: "View",
      keywords: ["simulation", "current", "flow", "dots", "animation", "electrons", "amps"],
      run: () => setSchematicPrefs({ showCurrentFlow: !getSchematicPrefs().showCurrentFlow }),
    },
    {
      id: "view.frameRate",
      title: "Show frame rate (frames per second)",
      category: "View",
      keywords: ["fps", "frames", "performance", "speed", "smooth", "slow", "lag"],
      run: () => setSchematicPrefs({ showFrameRate: !getSchematicPrefs().showFrameRate }),
    },
    {
      id: "view.sound",
      title: "Play buzzer sound (while Run plays)",
      category: "View",
      keywords: ["sound", "audio", "buzzer", "beep", "mute", "speaker", "tone"],
      run: () => setSchematicPrefs({ playSound: !getSchematicPrefs().playSound }),
    },
    {
      id: "view.theme.dark",
      title: "Dark theme",
      category: "View",
      keywords: ["colour", "color", "appearance"],
      run: () => ctx().setTheme("dark"),
    },
    {
      id: "view.theme.light",
      title: "Light theme",
      category: "View",
      keywords: ["colour", "color", "appearance"],
      run: () => ctx().setTheme("light"),
    },
    {
      id: "view.theme.system",
      title: "System theme",
      category: "View",
      keywords: ["colour", "color", "appearance", "auto"],
      run: () => ctx().setTheme("system"),
    },
    {
      id: "help.system",
      title: "System information",
      category: "Help",
      keywords: ["computer", "graphics", "webgl", "memory", "low-end", "performance"],
      run: () => ctx().openSystemInfo(),
    },
    {
      // Day 32 (after v0.1.0): a way back to the website from the studio. Projects and the
      // layout are saved, so leaving the studio loses nothing.
      id: "help.home",
      title: "Home page",
      category: "Help",
      keywords: ["website", "start", "landing", "leave", "exit", "back"],
      run: () => ctx().goHome(),
    },
    {
      id: "help.docs",
      title: "Documentation",
      category: "Help",
      keywords: ["manual", "docs", "guide", "help", "changelog", "what's new"],
      run: () => openExternal("/docs"),
    },
    {
      id: "help.source",
      title: "Source code on GitHub",
      category: "Help",
      run: () => openExternal(REPO_URL),
    },
    {
      id: "help.report",
      title: "Report a problem",
      category: "Help",
      keywords: ["bug", "issue"],
      run: () => openExternal(ISSUES_URL),
    },
  ];
}

/** One command registry for the studio window, with the studio's commands registered. */
export function useStudioCommands(context: StudioCommandContext): CommandRegistry {
  const [registry] = useState(createCommandRegistry);
  const latest = useRef(context);
  useEffect(() => {
    latest.current = context;
  });
  useEffect(() => registry.register(studioCommands(() => latest.current)), [registry]);
  return registry;
}
