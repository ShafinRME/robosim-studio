/**
 * The boards the studio offers (ADR 028 §1). Each file is checked when this module loads: a broken
 * board file fails every test run instead of reaching a user.
 */
import { parseBoard, type BoardDefinition } from "../board";
import arduinoMega2560 from "./arduino-mega-2560.json";
import arduinoNano from "./arduino-nano.json";
import arduinoUno from "./arduino-uno.json";
import esp32Devkit from "./esp32-devkit.json";
import raspberryPiPico from "./raspberry-pi-pico.json";

function load(data: unknown): BoardDefinition {
  const result = parseBoard(data);
  if (!result.ok) throw new Error(`invalid board file: ${result.errors.join("; ")}`);
  return result.board;
}

export const BOARDS: readonly BoardDefinition[] = [
  arduinoUno,
  arduinoNano,
  arduinoMega2560,
  raspberryPiPico,
  esp32Devkit,
].map(load);

export function boardById(id: string): BoardDefinition | undefined {
  return BOARDS.find((board) => board.id === id);
}
