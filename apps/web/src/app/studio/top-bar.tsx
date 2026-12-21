"use client";

import { memo } from "react";
import { joinShortcutKeys } from "@robosim/core";
import { Logo } from "@robosim/ui/components/logo";
import Link from "next/link";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarHint,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarSeparator,
  MenubarTrigger,
} from "@robosim/ui/components/menubar";
import { ThemeSwitcher } from "@robosim/ui/components/theme-switcher";
import {
  BookOpen,
  Bug,
  CodeXml,
  Cpu,
  Download,
  FileCode2,
  ImageDown,
  Sheet,
  FilePlus2,
  FolderOpen,
  History,
  House,
  Keyboard,
  LibraryBig,
  Link2,
  Redo2,
  RotateCcw,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { Kbd, KbdGroup } from "@robosim/ui/components/kbd";
import { SimControls } from "./sim-controls";
import { ISSUES_URL, REPO_URL } from "../../lib/links";
import { useSchematicPrefs } from "../../lib/schematic-prefs";
import { STUDIO_PANELS, type StudioPanelId } from "./studio-workspace";

/** Studio top bar: logo, application menus, simulation controls and theme switch. */
/** The top bar (memoized, Day 32: the studio window re-renders often while it starts). */
export const TopBar = memo(function TopBar({
  run,
  openPanels,
  onPanelMenu,
  hasProject,
  undoLabel,
  redoLabel,
  keysById,
}: {
  /** Runs a studio command by id (menus use the same commands as the palette). */
  run: (id: string) => void;
  openPanels: ReadonlySet<string>;
  /** A View ▸ Panels checkbox: open or close the panel (ticked means open, even behind a tab). */
  onPanelMenu: (id: StudioPanelId) => void;
  hasProject: boolean;
  /** Label of the edit Undo / Redo would act on (null: nothing to undo / redo). */
  undoLabel: string | null;
  redoLabel: string | null;
  /** Display keys per command id, for menu hints. */
  keysById: Readonly<Record<string, readonly string[]>>;
}) {
  const { symbolStyle, lengthUnit, showDcResults, showCurrentFlow, playSound, showFrameRate } =
    useSchematicPrefs();
  const hint = (id: string) => {
    const keys = keysById[id];
    return keys ? <MenubarHint>{joinShortcutKeys(keys)}</MenubarHint> : null;
  };
  const paletteKeys = keysById["palette.open"] ?? [];
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b bg-surface-1 px-3">
      {/* The logo goes to the home page, as in most web apps (Day 32, owner request). */}
      <Link
        href="/"
        aria-label="RoboSim Studio home page"
        title="Home page"
        className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Logo />
      </Link>

      <Menubar aria-label="Studio menu">
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent>
            <MenubarItem onSelect={() => run("file.newProject")}>
              <FilePlus2 /> New project
              {hint("file.newProject")}
            </MenubarItem>
            <MenubarItem onSelect={() => run("file.openRecent")}>
              <History /> Recent projects…
              {hint("file.openRecent")}
            </MenubarItem>
            <MenubarItem onSelect={() => run("file.openExamples")}>
              <BookOpen /> Examples…
              {hint("file.openExamples")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.closeProject")}>
              <X /> Close project
              {hint("file.closeProject")}
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem onSelect={() => run("file.import")}>
              <FolderOpen /> Import project…
              {hint("file.import")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.export")}>
              <Download /> Export project
              {hint("file.export")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.exportSpice")}>
              <FileCode2 /> Export SPICE netlist
              {hint("file.exportSpice")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.exportImage")}>
              <ImageDown /> Export schematic image…
              {hint("file.exportImage")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.exportBom")}>
              <Sheet /> Export bill of materials
              {hint("file.exportBom")}
            </MenubarItem>
            <MenubarItem disabled={!hasProject} onSelect={() => run("file.share")}>
              <Link2 /> Copy share link
              {hint("file.share")}
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>

        <MenubarMenu>
          <MenubarTrigger>Edit</MenubarTrigger>
          <MenubarContent>
            <MenubarItem disabled={undoLabel === null} onSelect={() => run("edit.undo")}>
              <Undo2 /> {undoLabel ? `Undo ${undoLabel}` : "Undo"}
              {hint("edit.undo")}
            </MenubarItem>
            <MenubarItem disabled={redoLabel === null} onSelect={() => run("edit.redo")}>
              <Redo2 /> {redoLabel ? `Redo ${redoLabel}` : "Redo"}
              {hint("edit.redo")}
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>

        <MenubarMenu>
          <MenubarTrigger>View</MenubarTrigger>
          <MenubarContent>
            <MenubarLabel>Panels</MenubarLabel>
            {STUDIO_PANELS.map((panel) => (
              <MenubarCheckboxItem
                key={panel.id}
                checked={openPanels.has(panel.id)}
                onCheckedChange={() => onPanelMenu(panel.id)}
              >
                {panel.title}
                {hint(`view.toggle.${panel.id}`)}
              </MenubarCheckboxItem>
            ))}
            <MenubarSeparator />
            <MenubarLabel>Schematic</MenubarLabel>
            <MenubarCheckboxItem
              checked={symbolStyle === "iec"}
              onCheckedChange={() => run("view.symbols.iec")}
            >
              IEC symbols
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={symbolStyle === "ansi"}
              onCheckedChange={() => run("view.symbols.ansi")}
            >
              ANSI symbols
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={lengthUnit === "mm"}
              onCheckedChange={() => run("view.units.mm")}
            >
              Units: millimetres
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={lengthUnit === "in"}
              onCheckedChange={() => run("view.units.in")}
            >
              Units: inches
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={showDcResults}
              onCheckedChange={() => run("view.dcResults")}
            >
              Show DC results
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={showCurrentFlow}
              onCheckedChange={() => run("view.currentFlow")}
            >
              Show current flow
            </MenubarCheckboxItem>
            <MenubarCheckboxItem checked={playSound} onCheckedChange={() => run("view.sound")}>
              Play buzzer sound
            </MenubarCheckboxItem>
            <MenubarCheckboxItem
              checked={showFrameRate}
              onCheckedChange={() => run("view.frameRate")}
            >
              Show frame rate
            </MenubarCheckboxItem>
            <MenubarSeparator />
            <MenubarItem onSelect={() => run("view.resetLayout")}>
              <RotateCcw /> Reset layout
              {hint("view.resetLayout")}
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>

        <MenubarMenu>
          <MenubarTrigger>Help</MenubarTrigger>
          <MenubarContent>
            <MenubarItem onSelect={() => run("file.openExamples")}>
              <BookOpen /> Examples…
            </MenubarItem>
            <MenubarItem onSelect={() => run("help.shortcuts")}>
              <Keyboard /> Keyboard shortcuts
              {hint("help.shortcuts")}
            </MenubarItem>
            <MenubarItem onSelect={() => run("help.system")}>
              <Cpu /> System information
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem onSelect={() => run("help.home")}>
              <House /> Home page
            </MenubarItem>
            <MenubarItem asChild>
              <a href="/docs" target="_blank" rel="noopener noreferrer">
                <LibraryBig /> Documentation
              </a>
            </MenubarItem>
            <MenubarItem asChild>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                <CodeXml /> Source code on GitHub
              </a>
            </MenubarItem>
            <MenubarItem asChild>
              <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                <Bug /> Report a problem
              </a>
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>

      <SimControls keysById={keysById} />

      <button
        type="button"
        onClick={() => run("palette.open")}
        className="flex h-(--control-h-sm) w-56 shrink-0 items-center gap-2 rounded-md border bg-canvas px-2 text-xs text-faint-foreground outline-none hover:border-border-strong hover:text-muted-foreground focus-visible:outline-2"
      >
        <Search className="size-3.5" aria-hidden />
        <span className="flex-1 text-left">Search commands…</span>
        <KbdGroup aria-hidden>
          {paletteKeys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
        </KbdGroup>
      </button>

      <ThemeSwitcher className="shrink-0" />
    </header>
  );
});
