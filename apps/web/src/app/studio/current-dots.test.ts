import { describe, expect, it } from "vitest";
import { dotPieces, dotSpeed } from "./current-dots";

const piece = (x1: number, y1: number, x2: number, y2: number, current: number) => ({
  x1,
  y1,
  x2,
  y2,
  current,
});

describe("current-flow dot pieces", () => {
  it("draws each piece from its smaller end and runs backwards when the current does", () => {
    const [p] = dotPieces([piece(300, 0, 0, 0, 0.005)]);
    expect(p).toMatchObject({ key: "0,0,300,0", x1: 0, x2: 300 });
    expect(p?.velocity).toBe(-dotSpeed(0.005));
  });

  it("leaves out pieces below 1 nA", () => {
    expect(dotPieces([piece(0, 0, 100, 0, 1e-10)])).toEqual([]);
  });

  it("shows two wires over the same stretch as one piece, with the larger current (Day 31)", () => {
    const pieces = dotPieces([
      piece(-1000, 0, -700, 0, 0.002),
      piece(-700, 0, -1000, 0, -0.009),
      piece(-1000, 400, -700, 400, 0.001),
    ]);
    expect(pieces.map((p) => p.key)).toEqual(["-1000,0,-700,0", "-1000,400,-700,400"]);
    // −9 mA from (−700, 0) to (−1000, 0) is +9 mA from the smaller end.
    expect(pieces[0]?.velocity).toBe(dotSpeed(0.009));
  });
});
