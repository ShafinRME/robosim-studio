/**
 * The boards the studio offers (ADR 028 §1). Each file is checked when this module loads: a broken
 * board file fails every test run instead of reaching a user.
 */
import { parseBoard, type BoardDefinition } from "../board";
import arduinoUno from "./arduino-uno.json";

function load(data: unknown): BoardDefinition {
  const result = parseBoard(data);
  if (!result.ok) throw new Error(`invalid board file: ${result.errors.join("; ")}`);
  return result.board;
}

export const BOARDS: readonly BoardDefinition[] = [load(arduinoUno)];

export function boardById(id: string): BoardDefinition | undefined {
  return BOARDS.find((board) => board.id === id);
}
