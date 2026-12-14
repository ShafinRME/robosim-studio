"use client";

import { MAX_PROJECT_TABS, type ProjectTabsState } from "@robosim/core";
import { IconButton } from "@robosim/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@robosim/ui/components/tooltip";
import { cn } from "@robosim/ui/lib/utils";
import { Box, Plus, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/**
 * Open projects as tabs. ←/→ move between tabs, Home/End jump to the ends, Delete closes the
 * focused tab. A tab list may only contain tabs (WCAG / ARIA), so the × next to each tab is for the
 * mouse only: hidden from assistive technology and skipped by Tab — the keyboard uses Delete.
 */
export function ProjectTabStrip({
  state,
  onActivate,
  onClose,
  onNew,
  ready = true,
}: {
  state: ProjectTabsState;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  /** False while the saved projects are still being opened. */
  ready?: boolean;
}) {
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  function focusAt(index: number) {
    const tab = state.tabs[(index + state.tabs.length) % state.tabs.length];
    if (!tab) return;
    onActivate(tab.id);
    tabRefs.current.get(tab.id)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>, index: number) {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: state.tabs.length - 1,
    };
    if (event.key === "Delete" || event.key === "Backspace") {
      const tab = state.tabs[index];
      if (!tab) return;
      event.preventDefault();
      onClose(tab.id);
      // Keep keyboard focus in the strip: on the tab that becomes active.
      requestAnimationFrame(() => {
        tabRefs.current.get(state.tabs[index + 1]?.id ?? state.tabs[index - 1]?.id ?? "")?.focus();
      });
      return;
    }
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    focusAt(target);
  }

  return (
    <div className="flex h-8 shrink-0 items-end gap-1 border-b bg-canvas px-2">
      <div role="tablist" aria-label="Open projects" className="flex min-w-0 items-end gap-0.5">
        {state.tabs.map((tab, index) => {
          const active = tab.id === state.activeId;
          return (
            <div
              key={tab.id}
              role="presentation"
              data-testid="project-tab"
              className={cn(
                "group relative -mb-px flex h-7 max-w-48 min-w-0 items-center rounded-t-md border border-b-0 pr-1",
                active
                  ? "border-border bg-surface-1 text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-surface-1/60 hover:text-foreground",
              )}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {active && (
                <span
                  aria-hidden
                  className="absolute inset-x-2 top-0 h-0.5 rounded-full bg-brand shadow-glow"
                />
              )}
              <FullNameTip name={tab.name}>
                <button
                  ref={(el) => {
                    if (el) tabRefs.current.set(tab.id, el);
                    else tabRefs.current.delete(tab.id);
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-keyshortcuts="Delete"
                  tabIndex={active ? 0 : -1}
                  onClick={() => onActivate(tab.id)}
                  className="flex h-full min-w-0 items-center gap-1.5 pr-1 pl-2.5 text-xs outline-none focus-visible:outline-2 focus-visible:-outline-offset-2"
                >
                  <Box className={cn("size-3.5 shrink-0", active && "text-brand")} aria-hidden />
                  <span className="truncate">{tab.name}</span>
                </button>
              </FullNameTip>
              <IconButton
                label={`Close ${tab.name}`}
                aria-hidden
                size="icon-sm"
                tabIndex={-1}
                className="size-6 opacity-60 group-hover:opacity-100 [&_svg]:size-3.5"
                onClick={() => onClose(tab.id)}
              >
                <X />
              </IconButton>
            </div>
          );
        })}
      </div>
      <IconButton
        label="New project"
        size="icon-sm"
        className="mb-0.5"
        disabled={!ready || state.tabs.length >= MAX_PROJECT_TABS}
        onClick={onNew}
      >
        <Plus />
      </IconButton>
    </div>
  );
}

/**
 * The full project name in a tooltip, shown only when the tab has cut the name short
 * ("Zener regulator (Day …"). A name that fits shows no tooltip.
 */
function FullNameTip({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLSpanElement>(null);
  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        const text = trigger.current?.querySelector<HTMLElement>(".truncate");
        setOpen(next && !!text && text.scrollWidth > text.clientWidth);
      }}
    >
      <TooltipTrigger asChild>
        <span ref={trigger} className="flex h-full min-w-0">
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{name}</TooltipContent>
    </Tooltip>
  );
}
