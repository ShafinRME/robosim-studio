"use client";

/**
 * The Code panel (ADR 032): the Arduino sketch of a board part, or a Pico's Python files (ADR 041 §7;
 * a Pico may have both, with a switch between them, ADR 042 §5), edited with CodeMirror. File tabs
 * (the main .ino first), Verify and Upload, and a status line saying what the board runs.
 * Loaded on first use (its own chunk): the studio opens without the editor's code.
 */
import {
  BOARD_PARTS,
  MAX_SKETCH_FILES,
  NEW_BLOCK_PROGRAM,
  blockHints,
  generateSketch,
  ProjectEditError,
  boardById,
  PICO_SKETCH,
  isPythonName,
  isPythonSketch,
  picoProgram,
  runsPython,
  sketchOf,
  sketchSourceKey,
  type CompileDiagnostic,
  isBuildCurrent,
  projectEdits,
  sketchNameProblem,
  type Part,
  type BlockHint,
  type BoardDefinition,
  type ProjectStore,
  type Sketch,
  type SketchFile,
} from "@robosim/core";
import { Button, IconButton } from "@robosim/ui/components/button";
import { Segmented, SegmentedItem } from "@robosim/ui/components/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@robosim/ui/components/select";
import { cn } from "@robosim/ui/lib/utils";
import type { KeyBinding } from "@codemirror/view";
import {
  ChevronDown,
  ChevronRight,
  CircleX,
  CircuitBoard,
  Check,
  FileCode2,
  Library,
  LoaderCircle,
  Plus,
  Puzzle,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useStartedPython } from "../board-programs";
import { useActiveProject } from "../studio-project";
import { useSimSelect } from "../studio-simulation";
import { useStudioStatus } from "../studio-status";
import { CodeEditor } from "./code-editor";
import { compilePercent, expectedCompileMs, toolchainOf, type Toolchain } from "./compile-progress";
import {
  revealInCode,
  setLibrariesOpen,
  showBoard,
  showFile,
  showLanguage,
  showSide,
  shownLanguage,
  sketchKey,
  useCodeState,
  type Language,
  type SketchCheck,
  type SketchSide,
} from "./code-state";
import type { EditorMark } from "./code-editor";
import { useSketchActions } from "./sketch-actions";

/** Blockly is large: it comes when somebody opens the Blocks view (ADR 043 §1). */
const BlocksEditor = dynamic(() => import("./blocks/blocks-editor"), {
  ssr: false,
  loading: () => <p className="p-4 text-2xs text-faint-foreground">Loading the blocks…</p>,
});
/** The main file of a sketch that begins with blocks. */
const BLOCKS_STEM = "Blocks";

const isBoard = (part: Part) => Object.hasOwn(BOARD_PARTS, part.type);
/** Errors and warnings of the last compile, each with the compiler's notes that follow it. */
type Problem = CompileDiagnostic & {
  readonly severity: "error" | "warning";
  readonly notes: string[];
};

function problemsOf(check: SketchCheck | undefined): Problem[] {
  const out: Problem[] = [];
  for (const d of check?.diagnostics ?? []) {
    if (d.severity === "note") out.at(-1)?.notes.push(d.message);
    else out.push({ ...d, severity: d.severity, notes: [] });
  }
  return out;
}

/** The problems on lines of one file, as editor marks (notes added to the message). */
function marksFor(problems: readonly Problem[], file: string): EditorMark[] {
  return problems
    .filter((p) => p.file === file && p.line !== null && p.line > 0)
    .map((p) => ({
      line: p.line ?? 1,
      column: Math.max(1, p.column ?? 1),
      severity: p.severity,
      message: [p.message, ...p.notes].join("\n"),
    }));
}

/** "1 error" / "3 errors" in the last compile (at least one: the compile failed). */
function errorCount(diagnostics: readonly { severity: string }[]): string {
  const n = Math.max(1, diagnostics.filter((d) => d.severity === "error").length);
  return `${n} ${n === 1 ? "error" : "errors"}`;
}
const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;

function Empty({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <FileCode2 className="size-6 text-faint-foreground" aria-hidden />
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="max-w-72 text-2xs leading-relaxed text-faint-foreground">{text}</p>
      {children}
    </div>
  );
}

/** What the board does with its Python files. */
function pythonStatus(
  board: string,
  {
    chosen,
    playing,
    failed,
    started,
    files,
  }: {
    chosen: boolean;
    playing: boolean;
    failed: boolean;
    started: readonly SketchFile[] | undefined;
    files: readonly SketchFile[];
  },
): { tone: "muted" | "warning" | "success"; text: string } {
  if (!chosen) {
    return {
      tone: "warning",
      text: `${board} is set to another program. Upload switches it to these files.`,
    };
  }
  if (!playing || !started) {
    return { tone: "muted", text: `On the board: ${board} starts main.py with Run.` };
  }
  const same = sketchSourceKey(started) === sketchSourceKey(files);
  if (same && failed) {
    return {
      tone: "warning",
      text: `The program on ${board} stopped with an error. Correct it and Upload again.`,
    };
  }
  return same
    ? { tone: "success", text: `${board} runs these files.` }
    : {
        tone: "warning",
        text: `Edited since the start: ${board} still runs the older version. Upload to run this one.`,
      };
}

export function CodePanel() {
  const { store, state } = useActiveProject();
  const project = state?.project;
  const boards = useMemo(() => project?.parts.filter(isBoard) ?? [], [project?.parts]);
  const chosen = useCodeState((s) => (project ? s.board.get(project.id) : undefined));
  const board = boards.find((b) => b.id === chosen) ?? boards[0];
  const wanted = useCodeState((s) =>
    project && board ? s.language.get(sketchKey(project.id, board.id)) : undefined,
  );

  if (!store || !project) {
    return <Empty title="No project" text="Open or create a project to write a sketch." />;
  }
  if (!board) {
    return (
      <Empty
        title="No board in this circuit"
        text="Add an Arduino or a Raspberry Pi Pico from Parts (Microcontroller boards). Its program is written here."
      />
    );
  }
  const startBlocks = () => {
    store.getState().apply(projectEdits.setBlocks(board.id, BLOCKS_STEM, NEW_BLOCK_PROGRAM));
    showSide(project.id, board.id, "blocks");
  };
  const python = shownLanguage(project, board, wanted) === "python";
  const sketch = sketchOf(project, board.id, python);
  const both = runsPython(board.type);
  const boardName = board.name || board.id;
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1" data-testid="code-panel">
      <h2 className="sr-only">Code</h2>
      {sketch ? (
        <SketchView
          store={store}
          projectId={project.id}
          boards={boards}
          board={board}
          sketch={sketch}
          startBlocks={startBlocks}
        />
      ) : (
        <>
          <BoardBar
            projectId={project.id}
            boards={boards}
            board={board}
            shown={python ? "python" : "code"}
          />
          <Empty
            title={`${boardName} has no ${python ? "Python files" : "sketch"} yet`}
            text={
              python
                ? "main.py is the program MicroPython starts by itself. It is saved with the project; Upload puts it on the board."
                : "A sketch is the program of the board: typed in C++, or put together from blocks. It is saved with the project; Upload puts it on the board."
            }
          >
            <div className="mt-2 flex gap-2">
              {python ? null : (
                <Button
                  size="sm"
                  variant="primary"
                  data-testid="code-start-blocks"
                  onClick={startBlocks}
                >
                  <Puzzle aria-hidden /> Start with blocks
                </Button>
              )}
              <Button
                size="sm"
                variant={python ? "primary" : "outline"}
                data-testid="code-create-sketch"
                onClick={() =>
                  store.getState().apply(
                    python
                      ? // The built-in program the board runs is a good beginning.
                        projectEdits.addPython(
                          board.id,
                          picoProgram(String(board.props.program ?? "py-blink"))?.files[0]?.content,
                        )
                      : projectEdits.addSketch(
                          board.id,
                          both ? "Blink" : board.name || "sketch",
                          both ? PICO_SKETCH : undefined,
                        ),
                  )
                }
              >
                <Plus aria-hidden /> Create {python ? "main.py" : "sketch"}
              </Button>
            </div>
          </Empty>
        </>
      )}
    </div>
  );
}

/** The board whose sketch is shown: a choice when the circuit has several. */
function BoardBar({
  projectId,
  boards,
  board,
  shown,
  children,
}: {
  projectId: string;
  boards: readonly Part[];
  board: Part;
  /** What the panel shows of the board's programs. */
  shown: "python" | SketchSide;
  children?: React.ReactNode;
}) {
  const name = (part: Part) =>
    `${part.name || part.id} · ${boardById(BOARD_PARTS[part.type] ?? "")?.name ?? part.type}`;
  return (
    <div className="flex h-(--panel-header-h) shrink-0 items-center gap-1 border-b border-border px-1.5">
      <CircuitBoard className="ml-1 size-3.5 shrink-0 text-faint-foreground" aria-hidden />
      {boards.length > 1 ? (
        <Select value={board.id} onValueChange={(id) => showBoard(projectId, id)}>
          <SelectTrigger size="sm" aria-label="Board" className="w-auto max-w-56 border-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {boards.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {name(b)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="truncate px-1 text-xs text-muted-foreground" data-testid="code-board">
          {name(board)}
        </span>
      )}
      <Segmented
        value={shown}
        onValueChange={(next) => {
          const language: Language = next === "python" ? "python" : "sketch";
          if (language === "sketch") showSide(projectId, board.id, next as SketchSide);
          if (runsPython(board.type)) showLanguage(projectId, board.id, language);
        }}
        aria-label="Language"
        data-testid="code-language"
      >
        {runsPython(board.type) ? <SegmentedItem value="python">Python</SegmentedItem> : null}
        <SegmentedItem value="blocks">Blocks</SegmentedItem>
        <SegmentedItem value="code">C++</SegmentedItem>
      </Segmented>
      {children}
    </div>
  );
}

function SketchView({
  store,
  projectId,
  boards,
  board,
  sketch,
  startBlocks,
}: {
  store: ProjectStore;
  projectId: string;
  boards: readonly Part[];
  board: Part;
  sketch: Sketch;
  startBlocks: () => void;
}) {
  const { post } = useStudioStatus();
  const actions = useSketchActions(store);
  const key = sketchKey(projectId, board.id);
  const wanted = useCodeState((s) => s.file.get(key));
  const busy = useCodeState((s) => s.busy.get(key));
  const python = isPythonSketch(sketch);
  const wantedSide = useCodeState((s) => s.side.get(key));
  const { blocks } = sketch;
  const side: SketchSide = python ? "code" : (wantedSide ?? (blocks ? "blocks" : "code"));
  const last = useCodeState((s) => s.checks.get(key));
  // What was said about the board's program in the other language stays with that one.
  const check =
    last && Object.keys(last.texts).some((name) => isPythonName(name) !== python)
      ? undefined
      : last;
  const file = sketch.files.find((f) => f.name === wanted) ?? sketch.files[0]!;
  const boardName = board.name || board.id;
  const reveal = useCodeState((s) => s.reveal);
  const problems = useMemo(() => problemsOf(check), [check]);
  // Marks at their lines while the file is as it was compiled; after that the editor keeps the
  // marks it has, moved along with the typing (undefined: leave them). No check, no marks: a new run
  // has begun and nothing is wrong yet.
  const unchanged = check !== undefined && check.texts[file.name] === file.content;
  const marks = useMemo(
    () => (!check ? [] : unchanged ? marksFor(problems, file.name) : undefined),
    [check, unchanged, problems, file.name],
  );

  const definition = boardById(BOARD_PARTS[board.type] ?? "");
  /** The block each line of the C++ comes from (ADR 043 §7). */
  const blockLines = useMemo(() => (blocks ? generateSketch(blocks).lines : []), [blocks]);
  const hints = useMemo(
    () => (blocks && definition ? blockHints(blocks, definition) : []),
    [blocks, definition],
  );
  const notes = useMemo<BlockHint[]>(() => {
    // What the compiler said counts while the program is still the one it saw.
    const found = unchanged
      ? problems.flatMap((p) => {
          const block = p.severity === "error" && p.line ? blockLines[p.line - 1] : null;
          return block ? [{ block, text: `The compiler says: ${p.message}` }] : [];
        })
      : [];
    return [...found, ...hints];
  }, [hints, unchanged, problems, blockLines]);
  const [shownBlock, setShownBlock] = useState<{ block: string; n: number } | null>(null);

  const keys = useMemo<KeyBinding[]>(
    () => [
      { key: "Alt-r", run: () => (void actions.verify(board.id), true) },
      { key: "Alt-u", run: () => (void actions.upload(board.id), true) },
    ],
    [actions, board.id],
  );

  const apply = (edit: () => ReturnType<typeof projectEdits.addSketchFile>) => {
    try {
      return store.getState().apply(edit());
    } catch (error) {
      if (!(error instanceof ProjectEditError)) throw error;
      post("warning", `${boardName}: ${error.message.replace(/\.$/, "")}.`);
      return false;
    }
  };

  const started = useStartedPython(projectId, board.id);
  const playing = useSimSelect(
    (view) =>
      view.circuitProject === projectId &&
      view.snapshot !== null &&
      view.snapshot.state !== "stopped",
  );
  const program = board.props.program;
  const mcu = definition?.mcu;
  const flash = mcu?.flashBytes ?? 0;
  const toolchain = toolchainOf(mcu?.emulator ?? "");
  const status = python
    ? pythonStatus(boardName, {
        chosen: program === "python",
        playing,
        failed: check?.outcome === "errors",
        started,
        files: sketch.files,
      })
    : !sketch.build
      ? {
          tone: "muted",
          text: "Not uploaded yet. Upload compiles the sketch and puts it on the board.",
        }
      : program !== "sketch"
        ? {
            tone: "warning",
            text: `${boardName} is set to another program. Upload switches it back to this sketch.`,
          }
        : isBuildCurrent(sketch)
          ? {
              tone: "success",
              text: `Uploaded: ${boardName} runs this sketch (${kb(sketch.build.bytes)} of ${kb(flash)} flash).`,
            }
          : {
              tone: "warning",
              text: `Edited since the upload: ${boardName} still runs the uploaded version. Upload to update it.`,
            };

  return (
    <>
      <BoardBar
        projectId={projectId}
        boards={boards}
        board={board}
        shown={python ? "python" : side}
      >
        <div className="ml-auto flex items-center gap-1">
          {python ? null : (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setLibrariesOpen(true)}
                title="Arduino libraries: add one to the sketch, or open its example"
                data-testid="code-libraries"
              >
                <Library aria-hidden /> Libraries
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== undefined}
                onClick={() => void actions.verify(board.id)}
                title="Verify: compile and check the sketch (Alt+R)"
                data-testid="code-verify"
              >
                {busy ? (
                  <LoaderCircle aria-hidden className="animate-spin" />
                ) : (
                  <Check aria-hidden />
                )}
                Verify
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={busy !== undefined}
            onClick={() => void actions.upload(board.id)}
            title={
              python
                ? "Upload: put these files on the board; a running circuit starts again (Alt+U)"
                : "Upload: compile and put the program on the board (Alt+U)"
            }
            data-testid="code-upload"
          >
            <Upload aria-hidden /> Upload
          </Button>
        </div>
      </BoardBar>
      {side === "blocks" ? (
        blocks && definition ? (
          <BlocksSide
            key={key}
            sketch={sketch}
            blocks={blocks}
            board={definition}
            boardName={boardName}
            docKey={key}
            notes={notes}
            shownBlock={shownBlock}
            onChange={(next) => apply(() => projectEdits.setBlocks(board.id, BLOCKS_STEM, next))}
            onProblem={(problem) =>
              post(
                "warning",
                `${boardName}: the last change of the blocks was not saved: ${problem}.`,
              )
            }
          />
        ) : (
          <div className="min-h-0 flex-1">
            <Empty
              title={`${file.name} is written in C++`}
              text="Typed code cannot be turned into blocks. You can begin a new program with blocks: it takes the place of this sketch, and Undo (Ctrl+Z) brings the sketch back."
            >
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                data-testid="code-start-blocks"
                onClick={startBlocks}
              >
                <Puzzle aria-hidden /> Start with blocks
              </Button>
            </Empty>
          </div>
        )
      ) : (
        <>
          {blocks ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-border bg-surface-2 px-2.5 py-1 text-2xs text-muted-foreground">
              <span className="min-w-0">
                The blocks write this code. To type in it, make it an ordinary sketch: it cannot
                become blocks again (Undo brings them back).
              </span>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                data-testid="code-drop-blocks"
                onClick={() => {
                  if (apply(() => projectEdits.dropBlocks(board.id)))
                    post(
                      "info",
                      `${boardName}: ${file.name} is C++ now. Undo (Ctrl+Z) brings its blocks back.`,
                    );
                }}
              >
                Edit as C++
              </Button>
            </div>
          ) : null}
          <FileTabs
            locked={blocks !== undefined}
            sketch={sketch}
            active={file.name}
            onShow={(name) => showFile(projectId, board.id, name)}
            onAdd={(name) => {
              if (apply(() => projectEdits.addSketchFile(board.id, name))) {
                showFile(projectId, board.id, name);
                return true;
              }
              return false;
            }}
            onRename={(from, to) => {
              if (apply(() => projectEdits.renameSketchFile(board.id, from, to))) {
                if (from === file.name) showFile(projectId, board.id, to);
                return true;
              }
              return false;
            }}
            onDelete={(name) => {
              if (apply(() => projectEdits.removeSketchFile(board.id, name))) {
                post("info", `${boardName}: ${name} deleted. Undo (Ctrl+Z) brings it back.`);
              }
            }}
          />
          <div className="min-h-0 flex-1">
            <CodeEditor
              docKey={`${key}\u0000${file.name}`}
              text={file.content}
              label={`${file.name}, ${python ? "Python of" : "sketch of"} ${boardName}`}
              readOnly={blocks !== undefined}
              keys={keys}
              marks={marks}
              reveal={reveal?.key === key && reveal.file === file.name ? reveal : null}
              onCommit={(docKey, text) => {
                const [, part, name] = docKey.split("\u0000");
                if (part === undefined || name === undefined) return;
                try {
                  store.getState().apply(projectEdits.setSketchText(part, name, text));
                } catch (error) {
                  if (!(error instanceof ProjectEditError)) throw error;
                  post("warning", `${name}: ${error.message}. The last change was not saved.`);
                }
              }}
            />
          </div>
        </>
      )}
      {side === "blocks" && hints.length > 0 ? (
        <ul
          aria-label="Hints"
          data-testid="blocks-hints"
          className="max-h-20 shrink-0 overflow-y-auto border-t border-border bg-surface-2 py-0.5"
        >
          {hints.map(({ block, text }, i) => (
            <li key={i}>
              <button
                type="button"
                title="Show the block"
                onClick={() => setShownBlock((last) => ({ block, n: (last?.n ?? 0) + 1 }))}
                className="flex w-full items-start gap-2 px-3 py-0.5 text-left text-2xs leading-5 text-foreground hover:bg-surface-3 focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <TriangleAlert aria-label="hint" className="mt-px size-3.5 shrink-0 text-warning" />
                {text}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!busy && problems.length > 0 ? (
        <ProblemsList
          problems={problems}
          python={python}
          files={sketch.files.map((f) => f.name)}
          stale={check !== undefined && check.source !== sketchSourceKey(sketch.files)}
          onOpen={(p) => {
            const from = side === "blocks" && p.line ? blockLines[p.line - 1] : null;
            if (from) setShownBlock((last) => ({ block: from, n: (last?.n ?? 0) + 1 }));
            else revealInCode(projectId, board.id, p.file ?? "", p.line ?? 1, p.column ?? 1);
          }}
        />
      ) : null}
      <p
        role="status"
        data-testid="code-status"
        className={cn(
          "flex h-6 shrink-0 items-center gap-3 border-t border-border px-2.5 text-2xs",
          status.tone === "success" && "text-success",
          status.tone === "warning" && "text-warning",
          status.tone === "muted" && "text-faint-foreground",
        )}
      >
        <span className="min-w-0 truncate" title={busy ? undefined : status.text}>
          {busy ? (busy.upload ? "Compiling and uploading…" : "Compiling…") : status.text}
        </span>
        {busy ? <CompileProgress since={busy.since} toolchain={toolchain} /> : null}
        {!busy && check?.outcome === "errors" ? (
          <span className="ml-auto shrink-0 text-danger">{errorCount(check.diagnostics)}</span>
        ) : null}
      </p>
    </>
  );
}

/** The blocks, and beside them the C++ they make (where there is room for both). */
function BlocksSide({
  sketch,
  blocks,
  board,
  boardName,
  docKey,
  notes,
  shownBlock,
  onChange,
  onProblem,
}: {
  sketch: Sketch;
  blocks: NonNullable<Sketch["blocks"]>;
  board: BoardDefinition;
  boardName: string;
  docKey: string;
  notes: readonly BlockHint[];
  shownBlock: { block: string; n: number } | null;
  onChange: (blocks: NonNullable<Sketch["blocks"]>) => void;
  onProblem: (problem: string) => void;
}) {
  const file = sketch.files[0]!;
  return (
    <div className="@container flex min-h-0 flex-1">
      <div className="relative min-w-0 flex-1">
        <BlocksEditor
          program={blocks}
          board={board}
          notes={notes}
          shownBlock={shownBlock}
          label={`Blocks of ${boardName}`}
          onChange={onChange}
          onProblem={onProblem}
        />
      </div>
      <div
        className="hidden w-72 shrink-0 border-l border-border @[44rem]:block @[70rem]:w-96"
        data-testid="blocks-code"
      >
        <CodeEditor
          docKey={`${docKey}\u0000${file.name}\u0000blocks`}
          text={file.content}
          label={`${file.name}, made by the blocks of ${boardName}`}
          readOnly
          onCommit={() => {}}
        />
      </div>
    </div>
  );
}

/** How far a compile is, estimated from the last one. */
function CompileProgress({ since, toolchain }: { since: number; toolchain: Toolchain }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const percent = compilePercent(now - since, expectedCompileMs(toolchain));
  return (
    <span
      role="progressbar"
      aria-label="Compiling"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      title="Estimated from how long the last compile took"
      className="ml-auto flex shrink-0 items-center gap-2 text-muted-foreground"
    >
      <span className="h-1.5 w-32 overflow-hidden rounded-full bg-surface-3">
        <span
          className="block h-full rounded-full bg-brand transition-[width] duration-200"
          style={{ width: `${percent}%` }}
        />
      </span>
      {/* A screen reader gets the bar, not a new sentence five times a second. */}
      <span aria-hidden className="w-12 text-right font-mono">
        ≈ {percent} %
      </span>
    </span>
  );
}

/** The last compile's errors and warnings; a click opens the file at the line and column. */
function ProblemsList({
  problems,
  python,
  files,
  stale,
  onOpen,
}: {
  problems: readonly Problem[];
  python: boolean;
  files: readonly string[];
  stale: boolean;
  onOpen: (problem: Problem) => void;
}) {
  const [open, setOpen] = useState(true);
  const errors = problems.filter((p) => p.severity === "error").length;
  const warnings = problems.length - errors;
  const count = [
    errors ? `${errors} ${errors === 1 ? "error" : "errors"}` : "",
    warnings ? `${warnings} ${warnings === 1 ? "warning" : "warnings"}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <section
      aria-label="Problems"
      data-testid="code-problems"
      className="flex max-h-36 shrink-0 flex-col border-t border-border bg-surface-1"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-6 shrink-0 items-center gap-1.5 px-2 text-2xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        {open ? (
          <ChevronDown className="size-3" aria-hidden />
        ) : (
          <ChevronRight className="size-3" aria-hidden />
        )}
        Problems
        <span className={errors ? "text-danger" : "text-warning"}>{count}</span>
        {stale ? (
          <span className="truncate font-normal text-faint-foreground">
            {python
              ? "· from the last run; the files have changed since"
              : "· from the last compile; the sketch has changed since"}
          </span>
        ) : null}
      </button>
      {open ? (
        <ul className="min-h-0 overflow-y-auto pb-1">
          {problems.map((p, i) => {
            const here = p.file !== null && files.includes(p.file) && p.line !== null;
            const where = p.file
              ? `${p.file}${p.line ? `:${p.line}${p.column ? `:${p.column}` : ""}` : ""}`
              : "";
            const Icon = p.severity === "error" ? CircleX : TriangleAlert;
            const row = (
              <>
                <Icon
                  aria-label={p.severity}
                  className={cn(
                    "mt-px size-3.5 shrink-0",
                    p.severity === "error" ? "text-danger" : "text-warning",
                  )}
                />
                <span className="shrink-0 font-mono text-faint-foreground">{where}</span>
                <span className="min-w-0 text-foreground">
                  {p.message}
                  {p.notes.length ? (
                    <span className="text-muted-foreground"> ({p.notes.join("; ")})</span>
                  ) : null}
                </span>
              </>
            );
            return (
              <li key={i}>
                {here ? (
                  <button
                    type="button"
                    data-testid="code-problem"
                    title="Show this line in the editor"
                    onClick={() => onOpen(p)}
                    className="flex w-full items-start gap-2 px-3 py-0.5 text-left text-2xs leading-5 hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
                  >
                    {row}
                  </button>
                ) : (
                  <div className="flex items-start gap-2 px-3 py-0.5 text-2xs leading-5">{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

/** The sketch's files as tabs: click to show, double-click to rename, × to delete, + to add. */
function FileTabs({
  sketch,
  locked,
  active,
  onShow,
  onAdd,
  onRename,
  onDelete,
}: {
  sketch: Sketch;
  /** Made of blocks: one file, and no more. */
  locked: boolean;
  active: string;
  onShow: (name: string) => void;
  onAdd: (name: string) => boolean;
  onRename: (from: string, to: string) => boolean;
  onDelete: (name: string) => void;
}) {
  /** null: no field; "" : naming a new file; a name: renaming that file. */
  const [naming, setNaming] = useState<string | null>(null);
  /** What is wrong with the name being typed (shown under the tabs). */
  const [problem, setProblem] = useState<string | null>(null);
  const stopNaming = () => {
    setNaming(null);
    setProblem(null);
  };
  const tabs = useRef<HTMLDivElement>(null);
  const names = sketch.files.map((f) => f.name);
  const full = sketch.files.length >= MAX_SKETCH_FILES;
  const python = isPythonSketch(sketch);

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = names.indexOf(active);
    const next =
      event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : null;
    if (next === null) return;
    const name = names[(next + names.length) % names.length];
    if (name === undefined) return;
    event.preventDefault();
    onShow(name);
    requestAnimationFrame(() =>
      tabs.current?.querySelector<HTMLElement>(`[data-file="${CSS.escape(name)}"]`)?.focus(),
    );
  };

  return (
    <>
      <div className="flex h-8 shrink-0 items-stretch border-b border-border bg-surface-1">
        <div
          ref={tabs}
          role="tablist"
          aria-label={python ? "Python files" : "Sketch files"}
          className="flex min-w-0 items-stretch overflow-x-auto"
          onKeyDown={onKeyDown}
        >
          {sketch.files.map((f, index) =>
            naming === f.name ? (
              <NameField
                key={f.name}
                initial={f.name}
                others={names.filter((n) => n !== f.name)}
                mainFile={index === 0}
                python={python}
                onProblem={setProblem}
                onDone={(to) => {
                  if (to === null || to === f.name || onRename(f.name, to)) stopNaming();
                }}
              />
            ) : (
              <div
                key={f.name}
                className={cn(
                  "group relative flex items-center border-r border-border",
                  f.name === active
                    ? "bg-surface-2 text-foreground after:absolute after:inset-x-0 after:top-0 after:h-0.5 after:bg-brand"
                    : "text-muted-foreground hover:bg-surface-2/60 hover:text-foreground",
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={f.name === active}
                  tabIndex={f.name === active ? 0 : -1}
                  data-file={f.name}
                  data-testid="code-file-tab"
                  title={
                    index === 0
                      ? python
                        ? "The file MicroPython starts by itself."
                        : "Main file (names the sketch). Double-click to rename."
                      : "Double-click to rename."
                  }
                  className="h-full px-3 font-mono text-2xs whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2"
                  onClick={() => onShow(f.name)}
                  onDoubleClick={() => (python && index === 0 ? undefined : setNaming(f.name))}
                  onKeyDown={(event) => {
                    if (event.key === "F2" && !(python && index === 0)) {
                      event.preventDefault();
                      setNaming(f.name);
                    }
                    if (event.key === "Delete" && index > 0) {
                      event.preventDefault();
                      onDelete(f.name);
                    }
                  }}
                >
                  {f.name}
                </button>
                {index > 0 ? (
                  <IconButton
                    label={`Delete ${f.name}`}
                    size="icon-sm"
                    tabIndex={-1}
                    className="mr-1 size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [&_svg]:size-3"
                    onClick={() => onDelete(f.name)}
                  >
                    <X aria-hidden />
                  </IconButton>
                ) : null}
              </div>
            ),
          )}
          {naming === "" ? (
            <NameField
              initial=""
              others={names}
              mainFile={false}
              python={python}
              onProblem={setProblem}
              onDone={(name) => {
                if (name === null || onAdd(name)) stopNaming();
              }}
            />
          ) : null}
        </div>
        {locked ? null : (
          <IconButton
            label={
              full
                ? `A board has at most ${MAX_SKETCH_FILES} files`
                : python
                  ? "New Python file (.py)"
                  : "New file (.h, .cpp, .c or .ino)"
            }
            size="icon-sm"
            className="my-auto ml-1"
            disabled={full || naming !== null}
            onClick={() => setNaming("")}
            data-testid="code-new-file"
          >
            <Plus aria-hidden />
          </IconButton>
        )}
      </div>
      {problem ? (
        <p
          role="alert"
          id="code-name-problem"
          data-testid="code-name-problem"
          className="shrink-0 border-b border-border bg-surface-2 px-2.5 py-1 text-2xs leading-snug text-danger"
        >
          {problem}
        </p>
      ) : null}
    </>
  );
}

/** Field for a new or renamed file: Enter takes it, Esc cancels; the problem is shown at once. */
function NameField({
  initial,
  others,
  mainFile,
  python,
  onProblem,
  onDone,
}: {
  initial: string;
  others: readonly string[];
  mainFile: boolean;
  python: boolean;
  onProblem: (problem: string | null) => void;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  // A name without an extension becomes a header (motor → motor.h), like the IDE's new tab, or a module.
  const extension = python ? "py" : "h";
  const name = value.includes(".") ? value.trim() : `${value.trim()}.${extension}`;
  const problem =
    value.trim() === ""
      ? null
      : (sketchNameProblem(name, others, python) ??
        (mainFile && !name.toLowerCase().endsWith(".ino")
          ? "The main file names the sketch and stays a .ino file."
          : null));
  useEffect(() => onProblem(problem), [onProblem, problem]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim() === "") return onDone(null);
    if (!problem) onDone(name);
  };
  return (
    <form onSubmit={submit} className="flex items-center border-r border-border px-1">
      <input
        autoFocus
        value={value}
        aria-label={initial ? `New name for ${initial}` : "New file name"}
        aria-invalid={problem !== null}
        aria-errormessage={problem ? "code-name-problem" : undefined}
        placeholder={`name.${extension}`}
        spellCheck={false}
        maxLength={80}
        data-testid="code-file-name"
        className={cn(
          "h-6 w-40 rounded-sm border bg-surface-2 px-1.5 font-mono text-2xs text-foreground outline-none",
          problem ? "border-danger" : "border-brand",
        )}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => onDone(problem || value.trim() === "" || value === initial ? null : name)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onDone(null);
          }
        }}
      />
    </form>
  );
}
