"use client";

/**
 * "Export schematic image" window (ADR 025 §6): a live preview of the exact file, and the choices
 * that change it: format, theme, background, symbols and PNG resolution. The last choices are kept
 * in this browser.
 */
import {
  exportFileName,
  schematicSvg,
  type MessageLevel,
  type Project,
  type SymbolStyle,
} from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@robosim/ui/components/dialog";
import { Segmented, SegmentedItem } from "@robosim/ui/components/segmented";
import { cn } from "@robosim/ui/lib/utils";
import { Download } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  loadExportPrefs,
  saveExportPrefs,
  type ExportDpi,
  type ExportFormat,
  type ExportPrefs,
} from "../../lib/export-prefs";
import { useSchematicPrefs } from "../../lib/schematic-prefs";
import { MAX_PNG_SIDE, exportSchematicPng, exportSchematicSvg, pngSize } from "./export-files";

const STYLE_NAME: Record<SymbolStyle, string> = { iec: "IEC", ansi: "ANSI" };
const MM_PER_MIL = 0.0254;

/** Size line under the preview: real size for SVG, pixels for PNG. */
export function exportSizeText(width: number, height: number, prefs: ExportPrefs): string {
  if (prefs.format === "svg") {
    const mm = (mils: number) => (mils * MM_PER_MIL).toFixed(1);
    return `${mm(width)} × ${mm(height)} mm`;
  }
  const size = pngSize(width, height, prefs.dpi);
  const reduced =
    size.dpi < prefs.dpi ? ` (reduced to ${size.dpi} dpi, max ${MAX_PNG_SIDE} px)` : "";
  return `${size.width} × ${size.height} px · ${prefs.dpi} dpi${reduced}`;
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="font-mono text-2xs tracking-wider text-faint-foreground uppercase">
        {label}
      </span>
      {children(id)}
    </div>
  );
}

export function ExportImageDialog({
  open,
  onOpenChange,
  project,
  format,
  post,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The project as it was when the window opened. */
  project: Project | null;
  /** Format chosen by the command that opened the window. */
  format: ExportFormat | null;
  post: (level: MessageLevel, text: string) => void;
}) {
  const exportButton = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(52rem,calc(100vw-2rem))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          exportButton.current?.focus();
        }}
      >
        {project && (
          <ExportImageForm
            project={project}
            format={format}
            post={post}
            close={() => onOpenChange(false)}
            exportButton={exportButton}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The window's contents; mounted each time it opens, so it starts from the last saved choices. */
function ExportImageForm({
  project,
  format,
  post,
  close,
  exportButton,
}: {
  project: Project;
  format: ExportFormat | null;
  post: (level: MessageLevel, text: string) => void;
  close: () => void;
  exportButton: RefObject<HTMLButtonElement | null>;
}) {
  const canvasStyle = useSchematicPrefs().symbolStyle;
  const [prefs, setPrefs] = useState<ExportPrefs>(() => {
    const last = loadExportPrefs();
    return format ? { ...last, format } : last;
  });
  const change = (patch: Partial<ExportPrefs>) => setPrefs((p) => ({ ...p, ...patch }));
  const style = prefs.symbols === "canvas" ? canvasStyle : prefs.symbols;
  const { theme, background } = prefs;

  const out = useMemo(
    () => schematicSvg(project, { theme, background, style }),
    [project, theme, background, style],
  );
  // A data: URL needs no cleanup; the drawing is small text.
  const previewUrl = out ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(out.svg)}` : null;

  const run = () => {
    saveExportPrefs(prefs);
    close();
    const options = { theme, background, style };
    if (prefs.format === "svg") exportSchematicSvg(project, post, options);
    else void exportSchematicPng(project, post, { ...options, dpi: prefs.dpi });
  };

  const fileName = exportFileName(project.name, prefs.format);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Export schematic image</DialogTitle>
        <DialogDescription>
          A clean drawing of the schematic: no grid, selection or live values.
        </DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 grid-cols-[1fr_15rem] gap-4 overflow-y-auto p-4">
        <figure className="flex min-w-0 flex-col gap-2">
          <div
            data-testid="export-preview-frame"
            className={cn(
              "flex h-72 items-center justify-center overflow-hidden rounded-md border p-3",
              // Transparent: a checkerboard in the theme's own tones, so the drawing stays readable.
              prefs.background
                ? "bg-surface-3"
                : prefs.theme === "dark"
                  ? "bg-[repeating-conic-gradient(#273241_0%_25%,#141b24_0%_50%)] bg-size-[16px_16px]"
                  : "bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-size-[16px_16px]",
            )}
          >
            {previewUrl && (
              // A blob: URL of the generated SVG; next/image cannot show those.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt={`Preview of ${fileName}`}
                className="size-full object-contain drop-shadow-sm"
              />
            )}
          </div>
          <figcaption className="flex justify-between gap-2 font-mono text-2xs text-muted-foreground">
            <span className="truncate" title={fileName}>
              {fileName}
            </span>
            <span data-testid="export-size" className="shrink-0">
              {out ? exportSizeText(out.width, out.height, prefs) : ""}
            </span>
          </figcaption>
        </figure>

        <div className="flex flex-col gap-4">
          <Field label="Format">
            {(id) => (
              <Segmented
                aria-labelledby={id}
                value={prefs.format}
                onValueChange={(v) => change({ format: v as ExportFormat })}
              >
                <SegmentedItem value="svg">SVG</SegmentedItem>
                <SegmentedItem value="png">PNG</SegmentedItem>
              </Segmented>
            )}
          </Field>
          <Field label="Theme">
            {(id) => (
              <Segmented
                aria-labelledby={id}
                value={prefs.theme}
                onValueChange={(v) => change({ theme: v === "dark" ? "dark" : "light" })}
              >
                <SegmentedItem value="light">Light</SegmentedItem>
                <SegmentedItem value="dark">Dark</SegmentedItem>
              </Segmented>
            )}
          </Field>
          <Field label="Background">
            {(id) => (
              <Segmented
                aria-labelledby={id}
                value={prefs.background ? "solid" : "none"}
                onValueChange={(v) => change({ background: v === "solid" })}
              >
                <SegmentedItem value="solid">Solid</SegmentedItem>
                <SegmentedItem value="none">Transparent</SegmentedItem>
              </Segmented>
            )}
          </Field>
          <Field label="Symbols">
            {(id) => (
              <Segmented
                aria-labelledby={id}
                value={prefs.symbols}
                onValueChange={(v) =>
                  change({ symbols: v === "iec" || v === "ansi" ? v : "canvas" })
                }
              >
                <SegmentedItem value="canvas">As canvas ({STYLE_NAME[canvasStyle]})</SegmentedItem>
                <SegmentedItem value="iec">IEC</SegmentedItem>
                <SegmentedItem value="ansi">ANSI</SegmentedItem>
              </Segmented>
            )}
          </Field>
          <Field label="PNG resolution">
            {(id) => (
              <Segmented
                aria-labelledby={id}
                value={String(prefs.dpi)}
                disabled={prefs.format !== "png"}
                onValueChange={(v) => change({ dpi: Number(v) as ExportDpi })}
              >
                <SegmentedItem value="150">150 dpi</SegmentedItem>
                <SegmentedItem value="300">300 dpi</SegmentedItem>
                <SegmentedItem value="600">600 dpi</SegmentedItem>
              </Segmented>
            )}
          </Field>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button ref={exportButton} onClick={run} disabled={!out}>
          <Download /> Export {prefs.format.toUpperCase()}
        </Button>
      </div>
    </>
  );
}
