"use client";

/**
 * The Blocks view of the Code panel (ADR 043 §5): Blockly's workspace for one board's sketch. Each change
 * goes to the project as one step to undo; what changes in the project (Undo, another tab) comes back.
 */
import {
  MAX_BLOCK_NAME,
  blockProgramProblem,
  type BlockProgram,
  type BoardDefinition,
} from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@robosim/ui/components/dialog";
import { Input } from "@robosim/ui/components/input";
import { useResolvedTheme } from "@robosim/ui/components/theme-provider";
import { useEffect, useRef, useState } from "react";
import { onFlushCode } from "../code-state";
import {
  Blockly,
  createWorkspace,
  keepMargin,
  programOf,
  setBoard,
  showBlock,
  showNotes,
  showProgram,
  studioTheme,
} from "./blockly-setup";

/** What Blockly wants to know: a name for a variable, or a yes. */
type Question = {
  readonly text: string;
  /** The name to begin with; null: a yes-or-no question. */
  readonly value: string | null;
  readonly answer: (value: string | null) => void;
};

/** Something to say on a block: a hint, or what the compiler found. */
export type BlockNote = { readonly block: string; readonly text: string };

export default function BlocksEditor({
  program,
  board,
  notes,
  shownBlock,
  label,
  onChange,
  onProblem,
}: {
  program: BlockProgram;
  board: BoardDefinition;
  notes: readonly BlockNote[];
  /** A block to bring into view and choose, once per `n` (a click in the Problems list). */
  shownBlock: { readonly block: string; readonly n: number } | null;
  label: string;
  onChange: (program: BlockProgram) => void;
  onProblem: (problem: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<Blockly.WorkspaceSvg | null>(null);
  /** The program on the screen, as text: what the project has too. */
  const shown = useRef("");
  const latest = useRef({ program, board, onChange, onProblem });
  useEffect(() => {
    latest.current = { program, board, onChange, onProblem };
  });
  const [question, setQuestion] = useState<Question | null>(null);
  const theme = useResolvedTheme();

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const made = createWorkspace(element, latest.current.board);
    workspace.current = made;
    shown.current = JSON.stringify(latest.current.program);
    showProgram(made, latest.current.program);

    const commit = () => {
      waiting = undefined;
      if (made.isDragging()) return;
      const next = programOf(made);
      const text = JSON.stringify(next);
      if (text === shown.current) return;
      const problem = blockProgramProblem(next);
      if (problem) {
        latest.current.onProblem(problem);
        return;
      }
      shown.current = text;
      latest.current.onChange(next);
    };
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const onEvent = (event: Blockly.Events.Abstract) => {
      if (event.isUiEvent) return;
      // One action gives several events: they are one change.
      clearTimeout(waiting);
      waiting = setTimeout(commit, 60);
    };
    made.addChangeListener(onEvent);
    const stopFlush = onFlushCode(() => {
      clearTimeout(waiting);
      commit();
    });

    const ask = (text: string, value: string | null, answer: Question["answer"]) =>
      setQuestion({ text, value, answer });
    Blockly.dialog.setPrompt((text, value, answer) => ask(text, value, answer));
    Blockly.dialog.setConfirm((text, answer) => ask(text, null, (yes) => answer(yes !== null)));
    Blockly.dialog.setAlert((text, done) => ask(text, null, () => done?.()));

    const size = new ResizeObserver(() => {
      Blockly.svgResize(made);
      keepMargin(made);
    });
    size.observe(element);
    return () => {
      clearTimeout(waiting);
      commit();
      stopFlush();
      size.disconnect();
      Blockly.dialog.setPrompt();
      Blockly.dialog.setConfirm();
      Blockly.dialog.setAlert();
      made.dispose();
      workspace.current = null;
    };
  }, []);

  useEffect(() => {
    const now = workspace.current;
    const text = JSON.stringify(program);
    if (!now || text === shown.current) return;
    shown.current = text;
    Blockly.hideChaff();
    showProgram(now, program);
  }, [program]);

  // After the blocks themselves: a program from elsewhere has just made them anew.
  useEffect(() => {
    if (workspace.current) showNotes(workspace.current, notes);
  }, [notes, program]);

  useEffect(() => {
    if (workspace.current && shownBlock) showBlock(workspace.current, shownBlock.block);
  }, [shownBlock]);

  useEffect(() => {
    if (workspace.current) setBoard(workspace.current, board);
  }, [board]);

  useEffect(() => {
    // After the page has its new colours.
    const frame = requestAnimationFrame(() => {
      if (workspace.current && host.current) workspace.current.setTheme(studioTheme(host.current));
    });
    return () => cancelAnimationFrame(frame);
  }, [theme]);

  const answer = (value: string | null) => {
    setQuestion(null);
    question?.answer(value);
  };
  return (
    <>
      <div
        ref={host}
        role="application"
        aria-label={label}
        data-testid="blocks-editor"
        className="blocks-editor absolute inset-0"
      />
      {question ? <Ask question={question} onAnswer={answer} /> : null}
    </>
  );
}

function Ask({
  question,
  onAnswer,
}: {
  question: Question;
  onAnswer: (value: string | null) => void;
}) {
  const [name, setName] = useState(question.value ?? "");
  const named = question.value !== null;
  const clean = name.trim();
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onAnswer(null))}>
      <DialogContent className="w-[min(24rem,calc(100vw-2rem))] max-w-none">
        <DialogHeader>
          <DialogTitle>{named ? "Name of the variable" : "Please confirm"}</DialogTitle>
          <DialogDescription>{question.text}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!named || clean) onAnswer(clean);
          }}
        >
          {named ? (
            <Input
              autoFocus
              aria-label="Name"
              data-testid="blocks-name"
              value={name}
              maxLength={MAX_BLOCK_NAME}
              onChange={(event) => setName(event.target.value)}
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => onAnswer(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={named && !clean}>
              OK
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
