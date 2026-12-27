"use client";

/**
 * The studio's dialogs, loaded the first time each is opened (Day 32). None of them is needed to
 * show the studio, and some did real work while closed (the examples search, the graphics probe),
 * so they cost start-up time on every visit. Each is mounted when first opened and stays mounted
 * (its closing animation still plays); once the page is idle their code is fetched in advance,
 * so the first open is instant too.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";

const load = {
  recent: () => import("./recent-projects-dialog").then((m) => m.RecentProjectsDialog),
  examples: () => import("./examples-dialog").then((m) => m.ExamplesDialog),
  libraries: () => import("./libraries-dialog").then((m) => m.LibrariesDialog),
  export: () => import("./export-dialog").then((m) => m.ExportImageDialog),
  system: () => import("./system-info-dialog").then((m) => m.SystemInfoDialog),
  shortcuts: () => import("./shortcuts-dialog").then((m) => m.ShortcutsDialog),
};

const RecentProjectsDialog = dynamic(load.recent, { ssr: false });
const ExamplesDialog = dynamic(load.examples, { ssr: false });
const LibrariesDialog = dynamic(load.libraries, { ssr: false });
const ExportImageDialog = dynamic(load.export, { ssr: false });
const SystemInfoDialog = dynamic(load.system, { ssr: false });
const ShortcutsDialog = dynamic(load.shortcuts, { ssr: false });

type DialogName = keyof typeof load;

export function useLazyDialogs() {
  const [opened, setOpened] = useState<ReadonlySet<DialogName>>(() => new Set());

  // Fetch every dialog's code once the page is idle: the first open needs no download.
  useEffect(() => {
    const prefetch = () => {
      for (const get of Object.values(load)) void get().catch(() => undefined);
    };
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(prefetch, 2000);
    return () => clearTimeout(timer);
  }, []);

  /** True once \`name\` has been opened (then it stays mounted). */
  const mounted = useCallback(
    (name: DialogName) =>
      (open: boolean): boolean => {
        if (open && !opened.has(name)) {
          // Remembered after this render; mounting now already shows the dialog.
          queueMicrotask(() => setOpened((set) => new Set(set).add(name)));
        }
        return open || opened.has(name);
      },
    [opened],
  );

  return {
    recent: mounted("recent"),
    examples: mounted("examples"),
    libraries: mounted("libraries"),
    export: mounted("export"),
    system: mounted("system"),
    shortcuts: mounted("shortcuts"),
    RecentProjectsDialog,
    ExamplesDialog,
    LibrariesDialog,
    ExportImageDialog,
    SystemInfoDialog,
    ShortcutsDialog,
  };
}
