"use client";

/**
 * Inspector rows for a microcontroller board (ADR 029): its program file (load a compiled .hex,
 * checked at once) and the board's reset button while the circuit runs.
 */
import { BOARD_PARTS, MAX_HEX_TEXT, boardById, parseIntelHex, type Part } from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { InspectorRow, InspectorValue } from "@robosim/ui/components/inspector";
import { FileUp, RotateCcw } from "lucide-react";
import { useRef } from "react";
import { setBoardProgram, useBoardProgram } from "./board-programs";
import { useSimController, useSimSelect } from "./studio-simulation";
import { useStudioStatus } from "./studio-status";

const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;

export function BoardRows({ projectId, part }: { projectId: string; part: Part }) {
  const { post } = useStudioStatus();
  const controller = useSimController();
  const program = useBoardProgram(projectId, part.id);
  const input = useRef<HTMLInputElement>(null);
  const loaded = useSimSelect(
    (view) =>
      view.circuitProject === projectId &&
      !!view.snapshot?.circuit &&
      view.snapshot.state !== "stopped",
  );
  const board = boardById(BOARD_PARTS[part.type] ?? "");
  if (!board) return null;
  const flash = board.mcu.flashBytes;
  const fromFile = (part.props.program ?? "blink") === "file";

  const load = async (file: File) => {
    if (file.size > MAX_HEX_TEXT) {
      post("warning", `${part.name}: ${file.name} is too large for a program file (over 1 MB).`);
      return;
    }
    const hex = await file.text();
    const parsed = parseIntelHex(hex, flash);
    if (!parsed.ok) {
      post("warning", `${part.name}: ${file.name} cannot be loaded. ${parsed.message}`);
      return;
    }
    setBoardProgram(projectId, part.id, { name: file.name, hex, bytes: parsed.image.end });
    post(
      "success",
      `${part.name}: ${file.name} loaded (${kb(parsed.image.end)} of ${kb(flash)} flash).`,
    );
    controller.restart();
  };

  return (
    <>
      {fromFile ? (
        <>
          <InspectorRow
            label="Program file"
            hint="A compiled Arduino program (.hex). Not saved with the project yet: load it again after reopening."
          >
            <InspectorValue tone={program ? undefined : "muted"}>
              <span
                className="block truncate"
                title={program?.name}
                data-testid="board-program-file"
              >
                {program ? program.name : "None loaded"}
              </span>
            </InspectorValue>
          </InspectorRow>
          {program ? (
            <InspectorRow label="Flash used">
              <InspectorValue tone="muted">
                <span data-testid="board-program-size">
                  {kb(program.bytes)} of {kb(flash)}
                </span>
              </InspectorValue>
            </InspectorRow>
          ) : null}
          <InspectorRow label="Load a file">
            <span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => input.current?.click()}
                aria-label={`Load a program file for ${part.name}`}
              >
                <FileUp aria-hidden /> Load .hex…
              </Button>
              <input
                ref={input}
                type="file"
                accept=".hex,.ihx"
                hidden
                data-testid="board-program-input"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void load(file);
                }}
              />
            </span>
          </InspectorRow>
        </>
      ) : null}
      <InspectorRow
        label="Board"
        hint="Like the board's reset button: the program starts again, the circuit goes on."
      >
        <Button
          size="sm"
          variant="outline"
          disabled={!loaded}
          onClick={() => controller.resetBoard(part.id)}
        >
          <RotateCcw aria-hidden /> Reset board
        </Button>
      </InspectorRow>
    </>
  );
}
