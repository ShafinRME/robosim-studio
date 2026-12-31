"use client";

/**
 * One CodeMirror view for the Code panel (ADR 032). Each file keeps its own editor state (text,
 * cursor, the editor's undo history) while you switch tabs. Typing is committed to the project
 * after a short pause, and at once on blur, when the page is hidden, and before Verify / Upload
 * (`flushCodeEdits` in code-state.ts), so the project and the compile always see what is on screen.
 */
import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from "@codemirror/language";
import { lintGutter, lintKeymap, setDiagnostics } from "@codemirror/lint";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  Annotation,
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
} from "@codemirror/state";
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type KeyBinding,
} from "@codemirror/view";
import { useEffect, useRef } from "react";
import { arduinoLanguage } from "./arduino-language";
import { onFlushCode } from "./code-state";
import { editorTheme } from "./editor-theme";
import { pythonLanguage } from "./python-language";
import { diagnosticsOf, offsetOf, type EditorMark } from "./marks";

export type { EditorMark };

/** Typing is written to the project after this pause. */
const COMMIT_DELAY_MS = 400;
/** Editor states kept for switching back to a file (the oldest is forgotten beyond this). */
const MAX_KEPT_STATES = 48;

/** Marks changes that came from the project (Undo in the studio, another tab), not from typing. */
const external = Annotation.define<boolean>();

const states = new Map<string, EditorState>();
/** The last reveal applied: showing the panel again does not jump back to an old error. */
let lastRevealed = 0;

function keep(key: string, state: EditorState) {
  states.delete(key);
  states.set(key, state);
  while (states.size > MAX_KEPT_STATES) {
    const oldest = states.keys().next().value;
    if (oldest === undefined) break;
    states.delete(oldest);
  }
}

/** The smallest change from `a` to `b` (common start and end kept), so the cursor stays put. */
function diff(a: string, b: string) {
  let start = 0;
  const max = Math.min(a.length, b.length);
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  let end = 0;
  while (
    end < max - start &&
    a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)
  ) {
    end++;
  }
  return { from: start, to: a.length - end, insert: b.slice(start, b.length - end) };
}

export type CodeEditorProps = {
  /** Identifies the file ("project\0part\0file"): each has its own editor state. */
  docKey: string;
  /** The file's text in the project. */
  text: string;
  /** Called with the new text when typing is committed. */
  onCommit: (docKey: string, text: string) => void;
  /** No typing (the sketch is edited while the circuit runs, like the IDE: only for viewers). */
  readOnly?: boolean;
  /** Accessible name of the text area ("Blink.ino, sketch of A1"). */
  label: string;
  /** Extra key bindings (Verify / Upload). */
  keys?: readonly KeyBinding[];
  /** Extra extensions (diagnostics, Day 37 Step 5). */
  extensions?: Extension;
  /** Receives the view (for tests and for "go to line"). */
  onView?: (view: EditorView | null) => void;
  /**
   * The last compile's marks for this file. A new list replaces the marks; undefined leaves the
   * marks the editor has (moved along with the typing since that compile).
   */
  marks?: readonly EditorMark[];
  /** A place to move the cursor to, once per `n` (a click on an error). */
  reveal?: { readonly line: number; readonly column: number; readonly n: number } | null;
};

export function CodeEditor({
  docKey,
  text,
  onCommit,
  readOnly = false,
  label,
  keys = [],
  extensions = [],
  onView,
  marks,
  reveal,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const shownKey = useRef(docKey);
  /** Text last committed (or received): a project update with it is our own echo. */
  const committed = useRef(text);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ onCommit, keys, label, readOnly, extensions });
  useEffect(() => {
    latest.current = { onCommit, keys, label, readOnly, extensions };
  });
  const dynamic = useRef({
    keys: new Compartment(),
    label: new Compartment(),
    readOnly: new Compartment(),
    extra: new Compartment(),
  });

  const commit = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const v = view.current;
    if (!v) return;
    const now = v.state.doc.toString();
    if (now === committed.current) return;
    committed.current = now;
    latest.current.onCommit(shownKey.current, now);
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  const createState = (initial: string, key: string) => {
    const c = dynamic.current;
    return EditorState.create({
      doc: initial,
      extensions: [
        lineNumbers(),
        lintGutter(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        // The language first: Python brings its own indentation (four spaces).
        key.endsWith(".py") ? pythonLanguage() : arduinoLanguage(),
        indentUnit.of("  "),
        EditorState.tabSize.of(2),
        c.keys.of(keymap.of([...latest.current.keys])),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          ...lintKeymap,
          indentWithTab,
        ]),
        editorTheme,
        c.label.of(
          EditorView.contentAttributes.of({
            "aria-label": latest.current.label,
            spellcheck: "false",
            autocapitalize: "off",
            autocorrect: "off",
          }),
        ),
        c.readOnly.of(EditorState.readOnly.of(latest.current.readOnly)),
        c.extra.of(latest.current.extensions),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          if (update.transactions.some((tr) => tr.annotation(external))) return;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => commitRef.current(), COMMIT_DELAY_MS);
        }),
        EditorView.domEventHandlers({
          blur: () => {
            commitRef.current();
          },
        }),
      ],
    });
  };

  // Mount once.
  useEffect(() => {
    if (!host.current) return;
    const kept = states.get(docKey);
    const state = kept && kept.doc.toString() === text ? kept : createState(text, docKey);
    const v = new EditorView({ state, parent: host.current });
    view.current = v;
    shownKey.current = docKey;
    committed.current = text;
    onView?.(v);
    const stopFlush = onFlushCode(() => commitRef.current());
    const onHide = () => commitRef.current();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      commitRef.current();
      keep(shownKey.current, v.state);
      stopFlush();
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      onView?.(null);
      v.destroy();
      view.current = null;
    };
    // Created once; later props are handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Another file: commit the one shown, keep its state, show the other one's.
  useEffect(() => {
    const v = view.current;
    if (!v || shownKey.current === docKey) return;
    commitRef.current();
    keep(shownKey.current, v.state);
    const kept = states.get(docKey);
    v.setState(kept && kept.doc.toString() === text ? kept : createState(text, docKey));
    shownKey.current = docKey;
    committed.current = text;
    // Only when the file changes; `text` of the new file is read as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // The project changed the text (studio Undo, a rename elsewhere): show it, keep the cursor.
  useEffect(() => {
    const v = view.current;
    if (!v || shownKey.current !== docKey || text === committed.current) return;
    if (timer.current !== undefined) return; // typing waits to be committed: it wins
    const now = v.state.doc.toString();
    committed.current = text;
    if (now === text) return;
    const change = diff(now, text);
    const head = Math.min(v.state.selection.main.head, text.length);
    v.dispatch({
      changes: change,
      selection: EditorSelection.cursor(
        head <= change.from
          ? head
          : Math.min(text.length, head + change.insert.length - (change.to - change.from)),
      ),
      annotations: external.of(true),
    });
  }, [docKey, text]);

  // The compiler's marks for this file (after the file's state is shown, by effect order).
  useEffect(() => {
    const v = view.current;
    if (!v || marks === undefined) return;
    v.dispatch(setDiagnostics(v.state, diagnosticsOf(v.state.doc, marks)));
  }, [docKey, marks]);

  // A click on an error: cursor there, scrolled into the middle, focused.
  useEffect(() => {
    const v = view.current;
    if (!v || !reveal || reveal.n <= lastRevealed) return;
    lastRevealed = reveal.n;
    const at = offsetOf(v.state.doc, reveal.line, reveal.column);
    v.dispatch({ selection: EditorSelection.cursor(at) });
    // The panel may only now become visible (a click in the Console opened it): scroll and focus
    // once it is laid out, or the browser ignores both.
    const frame = requestAnimationFrame(() => {
      v.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) });
      v.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [docKey, reveal]);

  // Label, read-only, keys and extra extensions follow their props.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const c = dynamic.current;
    v.dispatch({
      effects: [
        c.keys.reconfigure(keymap.of([...keys])),
        c.label.reconfigure(
          EditorView.contentAttributes.of({
            "aria-label": label,
            spellcheck: "false",
            autocapitalize: "off",
            autocorrect: "off",
          }),
        ),
        c.readOnly.reconfigure(EditorState.readOnly.of(readOnly)),
        c.extra.reconfigure(extensions),
      ],
    });
  }, [keys, label, readOnly, extensions, docKey]);

  return <div ref={host} className="h-full min-h-0 overflow-hidden" data-testid="code-editor" />;
}
