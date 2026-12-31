/**
 * Blockly, set up with the studio's own blocks (ADR 043 §1): only its drawing and dragging are used. What
 * the blocks are, what a project keeps of them and what C++ they make is all in `@robosim/core`.
 * This file and the library are loaded only when the Blocks view opens.
 */
import {
  BLOCKS,
  ROOT_BLOCK,
  blockDefinition,
  pinChoices,
  type BlockArg,
  type BlockCategory,
  type BlockDefinition,
  type BlockNode,
  type BlockProgram,
  type BoardDefinition,
  type PinUse,
} from "@robosim/core";
import * as Blockly from "blockly/core";
import * as en from "blockly/msg/en";

/** Blockly's pictures, served by the studio (`public/blockly`), not by its makers' server. */
const MEDIA = "/blockly/";
const MAX_TEXT = 200;

/** One colour per category; white text on each has a contrast of at least 4.5 : 1. */
const CATEGORIES: Readonly<Record<BlockCategory, { name: string; colour: string }>> = {
  control: { name: "Control", colour: "#b45309" },
  pins: { name: "Pins", colour: "#1d4ed8" },
  motion: { name: "Servo & sound", colour: "#0e7490" },
  logic: { name: "Logic", colour: "#0f766e" },
  math: { name: "Numbers", colour: "#4d7c0f" },
  variables: { name: "Variables", colour: "#be185d" },
  serial: { name: "Serial", colour: "#6d28d9" },
};

/** The board each workspace writes a program for: its pins fill the pin menus. */
const boards = new WeakMap<Blockly.Workspace, BoardDefinition>();
export const setBoard = (workspace: Blockly.Workspace, board: BoardDefinition) =>
  void boards.set(workspace, board);

/** A menu of the board's pins. A pin this board does not have stays, and says so. */
class PinField extends Blockly.FieldDropdown {
  private readonly use: PinUse;
  constructor(use: PinUse, value: string) {
    super(Blockly.Field.SKIP_SETUP);
    this.use = use;
    this.menuGenerator_ = () => this.choices();
    this.setValue(value);
  }
  static override fromJson(options: Blockly.FieldDropdownFromJsonConfig): PinField {
    const { use, value } = options as unknown as { use: PinUse; value: string };
    return new PinField(use, value);
  }
  private choices(): Blockly.MenuOption[] {
    const workspace = this.getSourceBlock()?.workspace;
    const shown = workspace instanceof Blockly.WorkspaceSvg ? workspace.targetWorkspace : null;
    const board = workspace && (boards.get(shown ?? workspace) ?? boards.get(workspace));
    const options = board
      ? pinChoices(board, this.use).map((p) => [p.label, p.value] as const)
      : [];
    const value = this.getValue() ?? "";
    const known = options.some(([, pin]) => pin === value);
    const all = known || !value ? options : [...options, [board ? `${value} ?` : value, value]];
    return all.map(([label, pin]) => [label ?? "", pin ?? ""]);
  }
  // A program may come from another board: the value is checked by core, not by this menu.
  protected override doClassValidation_(value?: string): string | null {
    return typeof value === "string" && value !== "" ? value : null;
  }
}

function blocklyArg(arg: BlockArg) {
  return arg.type === "input_value" ? { ...arg, check: [...arg.check] } : { ...arg };
}

function blocklyJson(block: BlockDefinition) {
  const step = { previousStatement: null, nextStatement: null };
  const lines = [
    [block.message0, block.args0],
    [block.message1, block.args1],
    [block.message2, block.args2],
    [block.message3, block.args3],
  ] as const;
  return {
    ...Object.fromEntries(
      lines.flatMap(([message, args], i) =>
        message
          ? [
              [`message${i}`, message],
              [`args${i}`, (args ?? []).map(blocklyArg)],
            ]
          : [],
      ),
    ),
    ...(block.output ? { output: block.output } : block.type === ROOT_BLOCK ? {} : step),
    inputsInline: true,
    style: block.category,
    tooltip: block.tooltip,
  };
}

/** Texts end up in the project and in C++: no control characters, and not without end. */
const plainText = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, MAX_TEXT);

let ready = false;
function setUpOnce(): void {
  if (ready) return;
  ready = true;
  Blockly.setLocale(en as unknown as Record<string, string>);
  Blockly.fieldRegistry.register("field_pin", PinField);
  for (const block of BLOCKS) {
    Blockly.Blocks[block.type] = {
      init(this: Blockly.Block) {
        this.jsonInit(blocklyJson(block));
        if (block.type === ROOT_BLOCK) this.setDeletable(false);
        for (const input of this.inputList) {
          for (const field of input.fieldRow) {
            if (field instanceof Blockly.FieldTextInput && !(field instanceof Blockly.FieldNumber))
              field.setValidator(plainText);
          }
        }
      },
    };
  }
}

// ─── The toolbox ──────────────────────────────────────────────────────────────────────────────────

type Shadow = { type: string; fields?: Record<string, string | number> };
const number = (NUM: number): Shadow => ({ type: "number", fields: { NUM } });
const state = (STATE: "ON" | "OFF"): Shadow => ({ type: "state", fields: { STATE } });

/** A block of the toolbox, its places filled so that it does something at once. */
const item = (type: string, places: Record<string, Shadow> = {}) => ({
  kind: "block",
  type,
  inputs: Object.fromEntries(Object.entries(places).map(([name, shadow]) => [name, { shadow }])),
});

const ITEMS: Readonly<Record<Exclude<BlockCategory, "variables">, ReturnType<typeof item>[]>> = {
  control: [
    item("wait_seconds", { SECONDS: number(1) }),
    item("wait_ms", { MS: number(100) }),
    item("repeat", { TIMES: number(10) }),
    item("if"),
    item("if_else"),
    item("repeat_while"),
  ],
  pins: [
    item("board_led", { STATE: state("ON") }),
    item("pin_write", { STATE: state("ON") }),
    item("button"),
    item("pin_read"),
    item("analog_write", { VALUE: number(128) }),
    item("analog_read"),
  ],
  motion: [
    item("servo_write", { ANGLE: number(90) }),
    item("play_note", { SECONDS: number(0.25) }),
    item("play_tone", { HZ: number(440) }),
    item("stop_tone"),
  ],
  logic: [
    item("compare", { A: number(0), B: number(10) }),
    item("both"),
    item("not"),
    item("state"),
  ],
  math: [
    item("number"),
    item("arithmetic", { A: number(1), B: number(1) }),
    item("remainder", { A: number(7), B: number(3) }),
    item("map", {
      ...{ VALUE: number(512), FROM1: number(0), FROM2: number(1023) },
      ...{ TO1: number(0), TO2: number(255) },
    }),
    item("random", { FROM: number(1), TO: number(6) }),
    item("seconds"),
  ],
  serial: [
    item("serial_print", { VALUE: { type: "text", fields: { TEXT: "Hello" } } }),
    item("serial_value", { VALUE: number(0) }),
    item("text"),
  ],
};

const VARIABLES = "ROBOSIM_VARIABLES";
const NEW_VARIABLE = "ROBOSIM_NEW_VARIABLE";
const toolbox = {
  kind: "categoryToolbox",
  contents: Object.entries(CATEGORIES).map(([category, { name }]) => ({
    kind: "category",
    name,
    categorystyle: category,
    ...(category === "variables"
      ? { custom: VARIABLES }
      : { contents: ITEMS[category as keyof typeof ITEMS] }),
  })),
} as Blockly.utils.toolbox.ToolboxDefinition;

/** The Variables category: a button for a new one, then the blocks for those there are. */
function variableItems(workspace: Blockly.WorkspaceSvg): Blockly.utils.toolbox.FlyoutDefinition {
  const variables = workspace.getVariableMap().getAllVariables();
  const latest = variables.at(-1);
  const VAR = latest && { id: latest.getId(), name: latest.getName(), type: "" };
  const change = (type: string, input: string, value: number) => ({
    ...item(type, { [input]: number(value) }),
    fields: { VAR },
  });
  return [
    { kind: "button", text: "New variable…", callbackkey: NEW_VARIABLE },
    ...(latest
      ? [
          change("variable_set", "VALUE", 0),
          change("variable_change", "BY", 1),
          ...variables.map((v) => ({
            kind: "block",
            type: "variable_get",
            fields: { VAR: { id: v.getId(), name: v.getName(), type: "" } },
          })),
        ]
      : []),
  ];
}

// ─── The look ─────────────────────────────────────────────────────────────────────────────────────

/** The studio's colours now (light or dark), for Blockly's own parts. */
export function studioTheme(host: Element): Blockly.Theme {
  const style = getComputedStyle(host);
  const colour = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const byCategory = <T>(make: (colour: string) => T) =>
    Object.fromEntries(Object.entries(CATEGORIES).map(([key, { colour: c }]) => [key, make(c)]));
  const theme = new Blockly.Theme(
    "robosim",
    byCategory((colourPrimary) => ({ colourPrimary })),
    byCategory((c) => ({ colour: c })),
    {
      workspaceBackgroundColour: colour("canvas"),
      toolboxBackgroundColour: colour("surface-1"),
      toolboxForegroundColour: colour("foreground"),
      flyoutBackgroundColour: colour("surface-3"),
      flyoutForegroundColour: colour("muted-foreground"),
      flyoutOpacity: 0.97,
      scrollbarColour: colour("border-strong"),
      scrollbarOpacity: 0.9,
      insertionMarkerColour: colour("foreground"),
      insertionMarkerOpacity: 0.25,
      cursorColour: colour("brand"),
      selectedGlowColour: colour("brand"),
    },
  );
  theme.setFontStyle({ family: style.fontFamily, weight: "500", size: 11 });
  return theme;
}

export function createWorkspace(host: HTMLElement, board: BoardDefinition): Blockly.WorkspaceSvg {
  setUpOnce();
  const workspace = Blockly.inject(host, {
    toolbox,
    theme: studioTheme(host),
    media: MEDIA,
    renderer: "zelos",
    sounds: false,
    trashcan: true,
    collapse: false,
    comments: false,
    disable: false,
    maxBlocks: 300,
    grid: { spacing: 24, length: 1, colour: "transparent", snap: false },
    move: { scrollbars: true, drag: true, wheel: true },
    zoom: {
      controls: true,
      wheel: false,
      pinch: true,
      startScale: 0.75,
      minScale: 0.4,
      maxScale: 2,
    },
  });
  // Undo is the project's: one history for the circuit and the program.
  workspace.MAX_UNDO = 0;
  setBoard(workspace, board);
  workspace.registerToolboxCategoryCallback(VARIABLES, variableItems);
  workspace.registerButtonCallback(NEW_VARIABLE, (button) =>
    Blockly.Variables.createVariableButtonHandler(button.getTargetWorkspace()),
  );
  // A block that hangs on nothing does nothing, and looks it.
  workspace.addChangeListener(Blockly.Events.disableOrphans);
  return workspace;
}

// ─── To and from the project ──────────────────────────────────────────────────────────────────────

type State = Blockly.serialization.blocks.State;

/** A block as the project keeps it: what our blocks need of Blockly's form, and nothing else. */
function toNode(from: State, top: boolean): BlockNode {
  const definition = blockDefinition(from.type);
  const inputs = Object.entries(from.inputs ?? {}).map(([name, { shadow, block }]) => [
    name,
    {
      ...(shadow ? { shadow: toNode(shadow, false) } : {}),
      ...(block ? { block: toNode(block, false) } : {}),
    },
  ]);
  const fields = Object.entries(from.fields ?? {}).map(([name, value]) => [
    name,
    typeof value === "object" && value !== null
      ? { id: String((value as { id: string }).id) }
      : value,
  ]);
  return {
    type: definition?.type ?? from.type,
    id: from.id ?? "",
    ...(top ? { x: Math.round(from.x ?? 0), y: Math.round(from.y ?? 0) } : {}),
    ...(fields.length > 0 ? { fields: Object.fromEntries(fields) } : {}),
    ...(inputs.length > 0 ? { inputs: Object.fromEntries(inputs) } : {}),
    ...(from.next?.block ? { next: { block: toNode(from.next.block, false) } } : {}),
  } as BlockNode;
}

export function programOf(workspace: Blockly.Workspace): BlockProgram {
  const blocks = workspace.getTopBlocks(true).flatMap((block) => {
    if (block.isInsertionMarker()) return [];
    const state = Blockly.serialization.blocks.save(block, {
      addCoordinates: true,
      doFullSerialization: false,
    });
    return state ? [toNode(state, true)] : [];
  });
  const variables = workspace
    .getVariableMap()
    .getAllVariables()
    .map((v) => ({ id: v.getId(), name: v.getName() }));
  return { blocks, variables };
}

/** Shows `program` (checked by core) without counting it as an edit; the view stays where it is. */
export function showProgram(workspace: Blockly.WorkspaceSvg, program: BlockProgram): void {
  const { scrollX, scrollY } = workspace;
  const empty = workspace.getAllBlocks(false).length === 0;
  Blockly.Events.disable();
  try {
    Blockly.serialization.workspaces.load(
      { blocks: { languageVersion: 0, blocks: program.blocks }, variables: program.variables },
      workspace,
    );
  } finally {
    Blockly.Events.enable();
  }
  for (const block of workspace.getTopBlocks(false)) {
    if (block.type !== ROOT_BLOCK) block.setDisabledReason(true, "ORPHANED_BLOCK");
  }
  if (!empty) workspace.scroll(scrollX, scrollY);
  keepMargin(workspace);
}

/** Lines of about `width` characters: a bubble does not break its text by itself. */
const inLines = (text: string, width = 46) =>
  text.split(" ").reduce((lines, word) => {
    const last = lines.length - lines.lastIndexOf("\n") - 1;
    return lines === "" ? word : `${lines}${last + word.length > width ? "\n" : " "}${word}`;
  }, "");

/** Puts a sign on every block there is something to say about; a click on it shows the words. */
export function showNotes(
  workspace: Blockly.WorkspaceSvg,
  notes: readonly { readonly block: string; readonly text: string }[],
): void {
  const texts = new Map<string, string[]>();
  for (const { block, text } of notes) texts.set(block, [...(texts.get(block) ?? []), text]);
  for (const block of workspace.getAllBlocks(false)) {
    if (block.isShadow() || block.isInsertionMarker()) continue;
    block.setWarningText(
      texts
        .get(block.id)
        ?.map((text) => inLines(text))
        .join("\n\n") ?? null,
    );
  }
}

/** Chooses a block; the view moves only if the block's beginning, with its sign, is not in it. */
export function showBlock(workspace: Blockly.WorkspaceSvg, id: string): void {
  const block = workspace.getBlockById(id);
  if (!block) return;
  const at = block.getRelativeToSurfaceXY();
  const { viewWidth, viewHeight } = workspace.getMetrics();
  const { scrollX, scrollY, scale } = workspace;
  const scroll = (place: number, now: number, room: number) => {
    const seen = place + now;
    return seen >= MARGIN && seen <= room - 4 * MARGIN ? now : 4 * MARGIN - place;
  };
  workspace.scroll(
    scroll(at.x * scale, scrollX, viewWidth),
    scroll(at.y * scale, scrollY, viewHeight),
  );
  Blockly.common.setSelected(block);
}

/** Space (pixels) between the edge of the view and the program. */
const MARGIN = 18;
/**
 * When the panel changes its size, Blockly can leave the program touching the edge, or a little beyond it.
 * One somebody has scrolled away from on purpose stays where it is.
 */
export function keepMargin(workspace: Blockly.WorkspaceSvg): void {
  const root = workspace.getTopBlocks(false).find((block) => block.type === ROOT_BLOCK);
  if (!root || workspace.isDragging()) return;
  const at = root.getRelativeToSurfaceXY();
  const x = at.x * workspace.scale;
  const y = at.y * workspace.scale;
  const near = (edge: number) => edge < MARGIN && edge > -3 * MARGIN;
  const { scrollX, scrollY } = workspace;
  if (!near(x + scrollX) && !near(y + scrollY)) return;
  workspace.scroll(
    near(x + scrollX) ? MARGIN - x : scrollX,
    near(y + scrollY) ? MARGIN - y : scrollY,
  );
}

export { Blockly };
