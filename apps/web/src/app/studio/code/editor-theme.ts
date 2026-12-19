/**
 * The Code panel's look (ADR 032 §1): drawn from the studio's design tokens, so it follows the
 * light and dark themes and looks like the rest of the studio. Syntax colours are `--code-*` in
 * `globals.css`, each at least 4.5:1 on the editor background (WCAG AA).
 */
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

const theme = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--foreground)",
    backgroundColor: "var(--surface-1)",
    fontSize: "12.5px",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-plex-mono), ui-monospace, 'Cascadia Mono', monospace",
    lineHeight: "1.6",
  },
  ".cm-content": { caretColor: "var(--brand)", padding: "6px 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--brand)", borderLeftWidth: "2px" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
    { backgroundColor: "var(--code-selection)" },
  ".cm-activeLine": { backgroundColor: "var(--code-active-line)" },
  ".cm-gutters": {
    backgroundColor: "var(--surface-1)",
    color: "var(--faint-foreground)",
    border: "none",
    borderRight: "1px solid var(--border)",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 14px", minWidth: "40px" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
  ".cm-foldGutter .cm-gutterElement": { padding: "0 4px", cursor: "pointer" },
  ".cm-foldPlaceholder": {
    backgroundColor: "var(--surface-3)",
    border: "1px solid var(--border-strong)",
    color: "var(--muted-foreground)",
    borderRadius: "4px",
    padding: "0 4px",
  },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "var(--brand-soft)",
    outline: "1px solid var(--brand)",
    borderRadius: "2px",
  },
  ".cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--danger)",
  },
  ".cm-searchMatch": {
    backgroundColor: "var(--highlight-soft)",
    outline: "1px solid var(--highlight)",
  },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--brand-soft)" },
  ".cm-selectionMatch": { backgroundColor: "var(--brand-soft)" },
  // Panels (search / go to line) and tooltips use the studio's popover look.
  ".cm-panels": {
    backgroundColor: "var(--surface-2)",
    color: "var(--foreground)",
    borderColor: "var(--border)",
  },
  ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--border)" },
  ".cm-panel input, .cm-panel button, .cm-textfield": {
    fontFamily: "inherit",
    fontSize: "12px",
    color: "var(--foreground)",
    backgroundColor: "var(--surface-1)",
    border: "1px solid var(--input)",
    borderRadius: "4px",
  },
  ".cm-button": {
    backgroundImage: "none",
    backgroundColor: "var(--surface-3)",
    border: "1px solid var(--border-strong)",
    borderRadius: "4px",
    color: "var(--foreground)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--popover)",
    color: "var(--popover-foreground)",
    border: "none",
    borderRadius: "6px",
    boxShadow: "var(--shadow-popover)",
    overflow: "hidden",
  },
  ".cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-plex-mono), ui-monospace, monospace",
    fontSize: "12px",
    maxHeight: "16em",
  },
  ".cm-tooltip-autocomplete > ul > li": { padding: "2px 8px" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--brand-soft)",
    color: "var(--foreground)",
  },
  ".cm-completionDetail": {
    color: "var(--muted-foreground)",
    fontStyle: "normal",
    marginLeft: "8px",
  },
  ".cm-completionMatchedText": { color: "var(--brand)", textDecoration: "none", fontWeight: "600" },
  ".cm-completionInfo": {
    padding: "6px 8px",
    fontSize: "12px",
    maxWidth: "280px",
    lineHeight: "1.45",
  },
  // Arduino words (arduino-language.ts).
  ".cm-arduino-function": { color: "var(--code-arduino)" },
  ".cm-arduino-constant": { color: "var(--code-constant)", fontWeight: "500" },
  ".cm-arduino-type": { color: "var(--code-type)" },
});

const highlight = HighlightStyle.define([
  {
    tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier],
    color: "var(--code-keyword)",
  },
  { tag: [t.typeName, t.standard(t.typeName)], color: "var(--code-type)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--code-function)" },
  { tag: [t.string, t.special(t.string), t.character], color: "var(--code-string)" },
  { tag: [t.number, t.bool, t.null], color: "var(--code-number)" },
  { tag: [t.processingInstruction, t.macroName], color: "var(--code-preprocessor)" },
  {
    tag: [t.comment, t.lineComment, t.blockComment],
    color: "var(--code-comment)",
    fontStyle: "italic",
  },
  { tag: t.invalid, color: "var(--danger)" },
]);

export const editorTheme: Extension = [theme, syntaxHighlighting(highlight)];
